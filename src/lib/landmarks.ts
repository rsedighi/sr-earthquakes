/**
 * Server only: finds the landmark a quake is described by. The list is ~150 KB,
 * so browsers get the result as `landmark` on each quake instead of importing this.
 * Rebuild the list with scripts/build-landmarks.mjs.
 */
import data from '@/data/landmarks.json';

/** name, latitude, longitude, how far it reaches (km), how strongly it wins over closer places */
type Landmark = [string, number, number, number, number];

const CELL = 0.05; // degrees; wider than the longest reach (3 km), so neighbors are enough
const grid = new Map<string, Landmark[]>();
for (const l of data as Landmark[]) {
  const key = `${Math.floor(l[1] / CELL)},${Math.floor(l[2] / CELL)}`;
  const cell = grid.get(key);
  if (cell) cell.push(l);
  else grid.set(key, [l]);
}

/** "Crow Canyon Country Club", or null when nothing people know is close. */
export function findLandmark(lat: number, lon: number): string | null {
  const row = Math.floor(lat / CELL);
  const col = Math.floor(lon / CELL);
  const kmPerLon = 111.2 * Math.cos((lat * Math.PI) / 180);
  let best = null as Landmark | null;
  let bestScore = Infinity;
  for (let r = row - 1; r <= row + 1; r++) {
    for (let c = col - 1; c <= col + 1; c++) {
      for (const l of grid.get(`${r},${c}`) ?? []) {
        const km = Math.hypot((lat - l[1]) * 111.2, (lon - l[2]) * kmPerLon);
        // USGS locations are off by about 0.3 km, so anything closer than that is a tie.
        const score = Math.max(km, 0.3) / l[4];
        if (km <= l[3] && score < bestScore) {
          best = l;
          bestScore = score;
        }
      }
    }
  }
  return best?.[0] ?? null;
}
