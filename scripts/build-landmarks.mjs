// Builds src/data/landmarks.json, the places quakes are described by ("Near Crow
// Canyon Country Club"), from the named places in our own basemap archive.
//   npx wrangler r2 object get earthquake-media/<BASEMAP_KEY> --file bay.pmtiles --remote
//   node scripts/build-landmarks.mjs bay.pmtiles
import { open } from 'node:fs/promises';
import { writeFileSync } from 'node:fs';
import { PMTiles } from 'pmtiles';
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';

const BBOX = { west: -123.1, south: 36.8, east: -121.2, north: 38.5 };
const Z = 15;

// kind: [least prominent map zoom kept, reach in km, pull (higher wins over a closer rival), name filter]
const RULES = {
  aerodrome: [13, 2.5, 1.5, /airport|airfield|air force/i],
  theme_park: [14, 1.5, 1.4],
  zoo: [14, 1.5, 1.4],
  golf_course: [14, 1.6, 1.3],
  stadium: [15, 1.4, 1.3, /stadium|arena|raceway|speedway|coliseum|oracle park|chase center/i],
  mall: [14, 1.3, 1.3],
  retail: [13, 1.2, 1.1, /mall|center|plaza|village|marketplace|outlets|square|landing|commons|shopping|promenade/i],
  university: [15, 1.5, 1.2, /university|college|campus|uc /i],
  college: [15, 1.5, 1.2, /college|university/i],
  national_park: [13, 3, 1.3],
  protected_area: [12, 3, 1.1, /park|preserve|reserve|headlands|refuge|recreation/i],
  nature_reserve: [12, 3, 1.1, /park|preserve|reserve|seashore|refuge|recreation|open space/i],
  park: [14, 1.5, 1],
  beach: [13, 1.5, 1],
  water: [13, 1.6, 1, /\b(lake|reservoir|lagoon)\b/i],
  marina: [13, 1.2, 1],
  station: [16, 1, 1],
  hospital: [14, 1, 0.8, /hospital|medical center/i],
  school: [14, 1, 0.8, /high school$/i],
  museum: [14, 1, 0.9],
  peak: [14, 2.5, 0.6, /^(mount|mt\.?) |peak|mountain/i],
  supermarket: [15, 0.7, 0.7, /^(trader joe's|whole foods|costco|berkeley bowl)/i],
  wholesale: [16, 0.7, 0.7, /^costco/i],
  department_store: [15, 0.7, 0.7, /^(target|ikea|costco)/i],
  furniture: [15, 0.7, 0.7, /^ikea/i],
};
const SKIP = /easement|marine sanctuary|behavioral|psychiatric|state hospital|private|proposed|closed|former|parking|\bHOA\b|homeowners|mini park|tot lot|dog park|green ?belt|diamond \d/i;
const RENAME = [[/^(Whole Foods).*/i, 'Whole Foods'], [/^Costco.*/i, 'Costco'], [/^IKEA.*/i, 'IKEA'], [/ Mall Mall$/, ' Mall']];

const [, , file, out = 'src/data/landmarks.json'] = process.argv;
if (!file) throw new Error('Usage: node scripts/build-landmarks.mjs <basemap.pmtiles> [out.json]');
const handle = await open(file);
const archive = new PMTiles({
  getKey: () => file,
  async getBytes(offset, length) {
    const b = Buffer.alloc(length);
    await handle.read(b, 0, length, offset);
    return { data: b.buffer.slice(b.byteOffset, b.byteOffset + length) };
  },
});

const n = 2 ** Z;
const tileX = (lon) => Math.floor(((lon + 180) / 360) * n);
const tileY = (lat) => {
  const r = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n);
};

const found = [];
for (let x = tileX(BBOX.west); x <= tileX(BBOX.east); x++) {
  for (let y = tileY(BBOX.north); y <= tileY(BBOX.south); y++) {
    const tile = await archive.getZxy(Z, x, y);
    const layer = tile && new VectorTile(new PbfReader(new Uint8Array(tile.data))).layers.pois;
    for (let i = 0; layer && i < layer.length; i++) {
      const { properties: p, extent } = layer.feature(i);
      const rule = RULES[p.kind];
      if (!rule || !(p['name:en'] || p.name)) continue;
      const [maxZoom, reach, pull, pattern] = rule;
      let name = (p['name:en'] || p.name).trim();
      if (p.min_zoom > maxZoom || name.length > 48 || SKIP.test(name) || (pattern && !pattern.test(name))) continue;
      for (const [from, to] of RENAME) name = name.replace(from, to);
      if (p.kind === 'station' && !/station|terminal|center$/i.test(name)) name += ' station';
      const [[point]] = layer.feature(i).loadGeometry();
      if (point.x < 0 || point.y < 0 || point.x >= extent || point.y >= extent) continue; // the neighbor tile has it
      const lon = ((x + point.x / extent) / n) * 360 - 180;
      const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + point.y / extent)) / n))) * 180) / Math.PI;
      // Small neighborhood parks are less known than the ones a map shows early.
      const weight = p.kind === 'park' && p.min_zoom === 14 ? 0.75 : pull;
      found.push([name, +lat.toFixed(4), +lon.toFixed(4), p.kind === 'park' && p.min_zoom === 14 ? 1 : reach, weight]);
    }
  }
}

// The same place is often mapped several ways (park and reserve, platform and station).
const kept = [];
for (const l of found.sort((a, b) => b[4] - a[4] || a[0].localeCompare(b[0]))) {
  const twin = kept.some((k) => k[0].toLowerCase() === l[0].toLowerCase() && Math.hypot((k[1] - l[1]) * 111, (k[2] - l[2]) * 88) < 0.6);
  if (!twin) kept.push(l);
}
kept.sort((a, b) => a[1] - b[1] || a[2] - b[2]);
writeFileSync(out, `[\n${kept.map((l) => JSON.stringify(l)).join(',\n')}\n]\n`);
console.log(`${kept.length} landmarks written to ${out}`);
