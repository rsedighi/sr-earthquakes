/** Streets, parks and water around a quake as SVG paths, from our own basemap, for share cards. */
import { VectorTile, type VectorTileFeature } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { readBasemapTile } from './basemap';

export interface CardMap {
  green: string;
  water: string;
  streets: string;
  roads: string;
  highways: string;
}

const TILE_PX = 512;
const STREET_ZOOM = 13; // a card shows about 9 km: streets around the epicenter
const WIDE_ZOOM = 11; // about 36 km: reaches the coast or a highway from open water and hills
const GREEN = new Set(['park', 'golf_course', 'nature_reserve', 'wood', 'forest', 'recreation_ground', 'cemetery', 'national_park', 'protected_area']);

type Size = { width: number; height: number };
type Point = { x: number; y: number };

/** Null when the map is unavailable or the quake is outside it; the card still works without. */
export async function drawCardMap(bucket: R2Bucket | undefined, lat: number, lon: number, size: Size, at: Point): Promise<CardMap | null> {
  if (!bucket) return null;
  const close = await drawAt(bucket, STREET_ZOOM, lat, lon, size, at);
  if (close && (close.highways || close.roads.length > 3000)) return close;
  return (await drawAt(bucket, WIDE_ZOOM, lat, lon, size, at)) ?? close;
}

async function drawAt(bucket: R2Bucket, zoom: number, lat: number, lon: number, size: Size, at: Point): Promise<CardMap | null> {
  const n = 2 ** zoom;
  const sin = Math.sin((lat * Math.PI) / 180);
  const left = ((lon + 180) / 360) * n * TILE_PX - at.x;
  const top = (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * n * TILE_PX - at.y;

  const tiles: Array<Promise<{ data: ArrayBuffer | null; dx: number; dy: number }>> = [];
  for (let x = Math.floor(left / TILE_PX); x * TILE_PX < left + size.width; x++) {
    for (let y = Math.floor(top / TILE_PX); y * TILE_PX < top + size.height; y++) {
      tiles.push(readBasemapTile(bucket, zoom, x, y).then((data) => ({ data, dx: x * TILE_PX - left, dy: y * TILE_PX - top })));
    }
  }

  const map: CardMap = { green: '', water: '', streets: '', roads: '', highways: '' };
  try {
    for (const { data, dx, dy } of await Promise.all(tiles)) {
      if (!data) continue;
      const { layers } = new VectorTile(new PbfReader(new Uint8Array(data)));
      const add = (layer: string, pick: (f: VectorTileFeature) => keyof CardMap | null) => {
        for (let i = 0; i < (layers[layer]?.length ?? 0); i++) {
          const feature = layers[layer].feature(i);
          const key = pick(feature);
          if (key) map[key] += toPath(feature, dx, dy);
        }
      };
      add('landuse', (f) => (f.type === 3 && GREEN.has(String(f.properties.kind)) ? 'green' : null));
      add('water', (f) => (f.type === 3 ? 'water' : null));
      add('roads', (f) => (({ highway: 'highways', major_road: 'roads', minor_road: 'streets' }) as Record<string, keyof CardMap>)[String(f.properties.kind)] ?? null);
    }
  } catch (err) {
    console.error('[card-map]', err);
    return null;
  }
  return map.roads || map.water || map.green ? map : null;
}

function toPath(feature: VectorTileFeature, dx: number, dy: number): string {
  const scale = TILE_PX / feature.extent;
  let path = '';
  for (const ring of feature.loadGeometry()) {
    path += ring.map((p, i) => `${i ? 'L' : 'M'}${(p.x * scale + dx).toFixed(1)} ${(p.y * scale + dy).toFixed(1)}`).join('');
    if (feature.type === 3) path += 'Z';
  }
  return path;
}
