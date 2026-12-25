/**
 * Data behind /community: which quake people are talking about, what they
 * reported, and what else has been felt lately. Served by GET /api/community
 * and rendered server-side on the page.
 */
import { findLandmark } from './landmarks';
import { NOT_BLOCKED, rowToComment, type Comment } from './d1';
import { fetchEarthquakeDetail } from './usgs-detail';
import { kmBetween } from './regions';
import { getLastKnownEarthquakeFeed } from './kv';
import type { USGSResponse } from './types';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export interface CommunityQuake {
  id: string;
  /** Every id for the same event: USGS networks sometimes publish duplicates. */
  ids: string[];
  magnitude: number;
  place: string;
  landmark?: string | null;
  timestamp: number;
  latitude: number;
  longitude: number;
  depth: number;
  reports: number;
  /** Said here that they felt it (`reports` also counts plain comments). */
  feltHere: number;
  /** Told USGS they felt it. */
  usgsFelt: number;
  lastReportAt: number | null;
}

export interface CommunityFeedItem {
  report: Comment;
  quake: Pick<CommunityQuake, 'id' | 'magnitude' | 'place' | 'landmark' | 'timestamp'>;
}

export interface CommunityOverview {
  generatedAt: number;
  /** The quake to lead with right now, regardless of which one was requested. */
  featured: CommunityQuake | null;
  selected: CommunityQuake | null;
  reports: Comment[];
  /** Other quakes around the selected one, when it is part of a cluster. */
  cluster: { count: number; maxMagnitude: number; radiusKm: number; days: number } | null;
  /** Everything noticeable in the last two days, newest first, for picking the one you felt. */
  recent: CommunityQuake[];
  /** Recently reported quakes, newest first. */
  quakes: CommunityQuake[];
  /** Most reported in the last 30 days. */
  mostReported: CommunityQuake[];
  feed: CommunityFeedItem[];
  week: { quakes: number; reports: number };
}

interface QuakeRow {
  id: string;
  magnitude: number;
  place: string | null;
  time_ms: number;
  latitude: number;
  longitude: number;
  depth: number | null;
  reports: number;
  felt_here: number;
  last_report_at: number | null;
}

const QUAKE_COLUMNS = 'e.id, e.magnitude, e.place, e.time_ms, e.latitude, e.longitude, e.depth';
// "I didn't feel it" is a one-tap tally: shown on its quake, but it never makes a quake look talked about.
const NOT_TALLY = '(c.intensity IS NULL OR c.intensity > 1)';
const FELT = '(c.felt_it = 1 AND (c.intensity IS NULL OR c.intensity > 1))';
const REPORT_COLUMNS = `(SELECT COUNT(*) FROM comments c WHERE c.earthquake_id = e.id AND c.parent_id IS NULL AND c.hidden = 0 AND ${NOT_TALLY}) AS reports,
  (SELECT COUNT(*) FROM comments c WHERE c.earthquake_id = e.id AND c.parent_id IS NULL AND c.hidden = 0 AND ${FELT}) AS felt_here,
  (SELECT MAX(created_at) FROM comments c WHERE c.earthquake_id = e.id AND c.parent_id IS NULL AND c.hidden = 0 AND ${NOT_TALLY}) AS last_report_at`;

function toQuake(r: QuakeRow): CommunityQuake {
  return {
    id: r.id,
    ids: [r.id],
    magnitude: r.magnitude,
    place: r.place ?? 'Unknown location',
    landmark: findLandmark(r.latitude, r.longitude),
    timestamp: r.time_ms,
    latitude: r.latitude,
    longitude: r.longitude,
    depth: r.depth ?? 0,
    reports: r.reports,
    feltHere: r.felt_here,
    usgsFelt: 0,
    lastReportAt: r.last_report_at,
  };
}

const isSameEvent = (a: CommunityQuake, b: CommunityQuake) =>
  Math.abs(a.timestamp - b.timestamp) <= 15_000 &&
  kmBetween(a.latitude, a.longitude, b.latitude, b.longitude) <= 20;

/** Fold duplicate events together, keeping the id people reported on most. */
export function mergeDuplicates(quakes: CommunityQuake[]): CommunityQuake[] {
  const merged: CommunityQuake[] = [];
  for (const quake of [...quakes].sort((a, b) => b.reports - a.reports)) {
    const match = merged.find((m) => m.ids.includes(quake.id) || isSameEvent(m, quake));
    if (!match) {
      merged.push({ ...quake });
    } else if (!match.ids.includes(quake.id)) {
      match.ids = [...match.ids, quake.id];
      match.reports += quake.reports;
      match.feltHere += quake.feltHere;
      match.lastReportAt = Math.max(match.lastReportAt ?? 0, quake.lastReportAt ?? 0) || null;
    }
  }
  return merged.sort((a, b) => b.timestamp - a.timestamp);
}

/**
 * The quake most likely to have brought someone here: one from the last few
 * hours that people could feel (stronger wins, but fades by the hour), else the
 * one people talked about most in the last two days.
 */
function pickFeatured(recent: CommunityQuake[], reported: CommunityQuake[], now: number): CommunityQuake | null {
  const hoursAgo = (q: CommunityQuake) => (now - q.timestamp) / HOUR;
  const best = (quakes: CommunityQuake[], score: (q: CommunityQuake) => number) =>
    quakes.reduce<CommunityQuake | null>((top, q) => (!top || score(q) > score(top) ? q : top), null);

  // Right after shaking anything noticeable counts; later, one stray report on a tiny quake doesn't.
  const fresh = recent.filter((q) =>
    (hoursAgo(q) < 1 && (q.reports > 0 || q.magnitude >= 2)) ||
    (hoursAgo(q) < 6 && (q.reports >= 3 || q.magnitude >= 2.5)));
  const discussed = recent.filter((q) => hoursAgo(q) < 48 && q.reports > 0);
  return best(fresh, (q) => q.magnitude - hoursAgo(q) * 0.5) ?? best(discussed, (q) => q.reports) ?? reported[0] ?? recent[0] ?? null;
}

/** USGS felt counts for this week's quakes, from the feed the site already caches. */
async function weekUsgsFelt(kv?: KVNamespace): Promise<Map<string, number>> {
  const feed = kv ? await getLastKnownEarthquakeFeed<USGSResponse>(kv, 'all_week').catch(() => null) : null;
  return new Map((feed?.features ?? []).map((f) => [f.id, f.properties?.felt ?? 0]));
}

export async function getCommunityOverview(db: D1Database, kv: KVNamespace | undefined, requestedId?: string | null, blocked: string[] = []): Promise<CommunityOverview> {
  const now = Date.now();
  const usgsFeltLoading = weekUsgsFelt(kv);
  const [recentRows, reportedRows, feedRows, weekQuakes, weekReports] = await db.batch<Record<string, unknown>>([
    db.prepare(`SELECT ${QUAKE_COLUMNS}, ${REPORT_COLUMNS} FROM earthquakes e
                WHERE e.time_ms >= ? ORDER BY e.time_ms DESC LIMIT 200`).bind(now - 7 * DAY),
    db.prepare(`SELECT ${QUAKE_COLUMNS}, COUNT(*) AS reports, SUM(${FELT}) AS felt_here, MAX(c.created_at) AS last_report_at
                FROM comments c JOIN earthquakes e ON e.id = c.earthquake_id
                WHERE c.created_at >= ? AND c.parent_id IS NULL AND c.hidden = 0 AND ${NOT_TALLY}
                GROUP BY e.id ORDER BY e.time_ms DESC LIMIT 100`).bind(now - 30 * DAY),
    db.prepare(`SELECT c.*, e.magnitude, e.place, e.time_ms, e.latitude AS quake_lat, e.longitude AS quake_lon
                FROM comments c JOIN earthquakes e ON e.id = c.earthquake_id
                WHERE c.parent_id IS NULL AND c.hidden = 0 AND ${NOT_TALLY} AND ${NOT_BLOCKED}
                ORDER BY c.created_at DESC LIMIT 60`).bind(JSON.stringify(blocked)),
    db.prepare('SELECT COUNT(*) AS n FROM earthquakes WHERE time_ms >= ?').bind(now - 7 * DAY),
    db.prepare(`SELECT COUNT(*) AS n FROM comments c WHERE c.created_at >= ? AND c.parent_id IS NULL AND c.hidden = 0 AND ${NOT_TALLY}`).bind(now - 7 * DAY),
  ]);

  const recent = mergeDuplicates((recentRows.results as unknown as QuakeRow[]).map(toQuake));
  const reported = mergeDuplicates((reportedRows.results as unknown as QuakeRow[]).map(toQuake));
  const usgsFelt = await usgsFeltLoading;
  // Duplicate ids describe the same people, so take the larger count.
  const withUsgs = (q: CommunityQuake) => { q.usgsFelt = Math.max(0, ...q.ids.map((id) => usgsFelt.get(id) ?? 0)); };
  recent.forEach(withUsgs);
  reported.forEach(withUsgs);
  const featured = pickFeatured(recent, reported, now);

  const known = (id: string) => [...recent, ...reported].find((q) => q.ids.includes(id));
  const selected = requestedId ? known(requestedId) ?? (await loadQuake(db, requestedId)) ?? featured : featured;

  // Older quakes have left the week feed, so ask USGS about the one being viewed.
  if (selected && !selected.usgsFelt && !selected.ids.some((id) => usgsFelt.has(id))) {
    selected.usgsFelt = (await fetchEarthquakeDetail(selected.id, 1500))?.felt ?? 0;
  }

  const [reports, cluster] = selected
    ? await Promise.all([loadReports(db, selected.ids, blocked), loadCluster(db, selected)])
    : [[], null];

  return {
    generatedAt: now,
    featured,
    selected: selected ?? null,
    reports,
    cluster,
    recent: recent
      .filter((q) => {
        // During a swarm, small quakes nobody noticed must not crowd out the ones people felt.
        const hours = (now - q.timestamp) / HOUR;
        return hours < 48 && (q.reports > 0 || q.magnitude >= 2.5 || (hours < 12 && q.magnitude >= 2) || hours < 1);
      })
      .slice(0, 12),
    quakes: reported.slice(0, 6),
    mostReported: [...reported].sort((a, b) => b.reports - a.reports).slice(0, 5),
    feed: (feedRows.results as Array<Record<string, unknown>>).map((r) => ({
      report: rowToComment(r),
      quake: {
        id: r.earthquake_id as string,
        magnitude: r.magnitude as number,
        place: (r.place as string | null) ?? 'Unknown location',
        landmark: findLandmark(r.quake_lat as number, r.quake_lon as number),
        timestamp: r.time_ms as number,
      },
    })),
    week: {
      quakes: (weekQuakes.results[0]?.n as number) ?? 0,
      reports: (weekReports.results[0]?.n as number) ?? 0,
    },
  };
}

/** An older or out-of-area quake opened by link. */
async function loadQuake(db: D1Database, id: string): Promise<CommunityQuake | null> {
  const { results } = await db
    .prepare(`SELECT ${QUAKE_COLUMNS}, ${REPORT_COLUMNS} FROM earthquakes e, earthquakes target
              WHERE target.id = ? AND e.time_ms BETWEEN target.time_ms - 15000 AND target.time_ms + 15000`)
    .bind(id)
    .all<QuakeRow>();
  const match = mergeDuplicates(results.map(toQuake)).find((q) => q.ids.includes(id));
  if (match) return match;

  const detail = await fetchEarthquakeDetail(id, 3000);
  if (!detail) return null;
  return toQuake({ ...detail, time_ms: detail.timestamp, reports: 0, felt_here: 0, last_report_at: null });
}

async function loadReports(db: D1Database, ids: string[], blocked: string[]): Promise<Comment[]> {
  const { results } = await db
    .prepare(`SELECT c.* FROM comments c WHERE c.earthquake_id IN (${ids.map(() => '?').join(',')}) AND c.hidden = 0 AND ${NOT_BLOCKED}
              ORDER BY c.created_at DESC LIMIT 500`)
    .bind(...ids, JSON.stringify(blocked))
    .all();
  return results.map(rowToComment);
}

async function loadCluster(db: D1Database, quake: CommunityQuake): Promise<CommunityOverview['cluster']> {
  const radiusKm = 10;
  const days = 3;
  const dLat = radiusKm / 110.6;
  const dLon = radiusKm / (111.3 * Math.cos((quake.latitude * Math.PI) / 180));
  const row = await db
    .prepare(`SELECT COUNT(*) AS n, MAX(magnitude) AS max_mag FROM earthquakes
              WHERE time_ms BETWEEN ? AND ? AND latitude BETWEEN ? AND ? AND longitude BETWEEN ? AND ?`)
    .bind(
      quake.timestamp - days * DAY, quake.timestamp + days * DAY,
      quake.latitude - dLat, quake.latitude + dLat, quake.longitude - dLon, quake.longitude + dLon,
    )
    .first<{ n: number; max_mag: number }>();
  return row && row.n >= 5 ? { count: row.n, maxMagnitude: row.max_mag, radiusKm, days } : null;
}
