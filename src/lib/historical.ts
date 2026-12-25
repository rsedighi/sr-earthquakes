/**
 * Historical earthquake data loader — reads 15+ years of USGS data
 * from the HISTORICAL_R2 bucket and aggregates summary stats.
 *
 * Bucket layout:
 *   historical/manifest.json       { files: ["historical/data1.json", ...] }
 *   historical/data1.json          USGS GeoJSON FeatureCollection
 *   historical/dataN.json          ...
 *
 * Upload with: npm run upload:historical
 */
import { findLandmark } from './landmarks';
import type { Earthquake, USGSFeature } from './types';
import { getRegionForCoordinates, REGIONS } from './regions';
import { detectSwarms } from './analysis';
import { HISTORICAL_CUTOFF_MS } from './earthquakes-db';
import { toRow } from './quake-rows';

const BAY_AREA_BOUNDS = {
  minLat: 36.9, maxLat: 38.35,
  minLon: -123.0, maxLon: -121.4,
};

const MANIFEST_KEY = 'historical/manifest.json';
const ARCHIVE_KEY = 'historical:archive:v1';

interface Manifest {
  files: string[];
}

function parseFeature(f: USGSFeature): Earthquake | null {
  if (!f.properties?.time || f.properties?.mag == null) return null;
  if (!f.geometry?.coordinates) return null;
  const [lon, lat, depth] = f.geometry.coordinates;
  if (
    lat < BAY_AREA_BOUNDS.minLat || lat > BAY_AREA_BOUNDS.maxLat ||
    lon < BAY_AREA_BOUNDS.minLon || lon > BAY_AREA_BOUNDS.maxLon
  ) return null;
  return {
    id: f.id,
    magnitude: f.properties.mag,
    place: f.properties.place,
    time: new Date(f.properties.time),
    timestamp: f.properties.time,
    latitude: lat,
    longitude: lon,
    depth,
    felt: f.properties.felt,
    significance: f.properties.sig,
    url: f.properties.url,
    region: getRegionForCoordinates(lat, lon),
    landmark: findLandmark(lat, lon),
  };
}

async function readManifest(bucket: R2Bucket): Promise<Manifest | null> {
  const obj = await bucket.get(MANIFEST_KEY);
  if (!obj) return null;
  try {
    return await obj.json<Manifest>();
  } catch {
    return null;
  }
}

/**
 * Load all historical Bay Area earthquakes from R2.
 * Returns empty array if HISTORICAL_R2 not configured or manifest missing.
 * A file that fails to load is skipped, unless `strict`, for callers that keep the result.
 */
export async function loadHistoricalEarthquakes(
  bucket: R2Bucket | undefined,
  { strict = false } = {},
): Promise<Earthquake[]> {
  if (!bucket) return [];

  const manifest = await readManifest(bucket);
  if (!manifest || !manifest.files?.length) {
    if (strict) throw new Error('historical manifest unreadable');
    return [];
  }

  const fileResults = await Promise.all(
    manifest.files.map(async (key) => {
      try {
        const obj = await bucket.get(key);
        if (!obj) throw new Error('missing file');
        const data = await obj.json<{ features?: USGSFeature[] }>();
        const quakes: Earthquake[] = [];
        for (const f of data.features ?? []) {
          const q = parseFeature(f);
          if (q) quakes.push(q);
        }
        return quakes;
      } catch (err) {
        if (strict) throw err;
        console.error(`[historical] failed to load ${key}:`, err);
        return [] as Earthquake[];
      }
    }),
  );

  const seen = new Set<string>();
  const merged: Earthquake[] = [];
  for (const quakes of fileResults) {
    for (const q of quakes) {
      if (!seen.has(q.id)) {
        seen.add(q.id);
        merged.push(q);
      }
    }
  }
  merged.sort((a, b) => b.timestamp - a.timestamp);
  return merged;
}

// ─── Prepared archive (KV-cached) ────────────────────────────────────────────

/** Totals for the archive alone. Add D1's `getRecentTotals` for everything since. */
export interface ArchiveSummary {
  startMs: number;
  maxMagnitude: number;
  swarmCount: number;
  byRegion: Record<string, number>;
}

/**
 * One prepared piece of the archive as JSON: 'summary' (`ArchiveSummary`) or a
 * region id (`QuakeRow[]`). Reading all the files takes seconds, and they only
 * change on `npm run upload:historical`, so every piece is built once per upload.
 * Bump ARCHIVE_KEY if region bounds, landmarks or the row format change.
 */
export async function getArchivePart(
  bucket: R2Bucket | undefined,
  kv: KVNamespace,
  part: string,
): Promise<string | null> {
  const manifest = await bucket?.head(MANIFEST_KEY);
  if (!bucket || !manifest) return null;
  const keyFor = (name: string) => `${ARCHIVE_KEY}:${manifest.uploaded.getTime()}:${name}`;

  // No long cacheTtl: KV would also remember a miss for that long.
  const cached = await kv.get(keyFor(part), 'text');
  if (cached) return cached;

  const parts = prepareArchive(await loadHistoricalEarthquakes(bucket, { strict: true }));
  // Two first visitors may write the same keys at once, which KV can refuse. Either copy will do.
  await Promise.allSettled(Object.entries(parts).map(([name, json]) => kv.put(keyFor(name), json)));
  return parts[part] ?? null;
}

function prepareArchive(all: Earthquake[]): Record<string, string> {
  const quakes = all.filter((q) => q.timestamp < HISTORICAL_CUTOFF_MS); // D1 has everything later
  const inRegion = Object.fromEntries(REGIONS.map((r) => [r.id, quakes.filter((q) => q.region === r.id)]));
  const summary: ArchiveSummary = {
    startMs: Math.min(...quakes.map((q) => q.timestamp)),
    maxMagnitude: Math.max(...quakes.map((q) => q.magnitude)),
    swarmCount: Math.min(50, detectSwarms(quakes).length),
    byRegion: { ...Object.fromEntries(REGIONS.map((r) => [r.id, inRegion[r.id].length])), unknown: quakes.filter((q) => q.region === 'unknown').length },
  };
  return {
    summary: JSON.stringify(summary),
    ...Object.fromEntries(REGIONS.map((r) => [r.id, JSON.stringify(inRegion[r.id].map(toRow))])),
  };
}
