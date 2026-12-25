import { combineFelt } from './felt';
import type { Earthquake } from './types';

/** One quake as sent to the swarm view. The region and USGS link are implied, which keeps it small. */
export type QuakeRow = [
  id: string, magnitude: number, place: string, timestamp: number, latitude: number, longitude: number,
  depth: number, felt: number | null, significance: number, landmark: string | null,
];

export interface RegionHistory {
  archive: QuakeRow[];
  recent: QuakeRow[];
  feltHere: Record<string, number>;
}

export const toRow = (q: Earthquake): QuakeRow =>
  [q.id, q.magnitude, q.place, q.timestamp, q.latitude, q.longitude, q.depth, q.felt, q.significance, q.landmark ?? null];

export const fromRegionHistory = ({ archive, recent, feltHere }: RegionHistory, region: string): Earthquake[] =>
  [...recent, ...archive].map(([id, magnitude, place, timestamp, latitude, longitude, depth, felt, significance, landmark]) => combineFelt({
    id, magnitude, place, timestamp, time: new Date(timestamp), latitude, longitude, depth, felt,
    feltHere: feltHere[id], significance, landmark, region, url: `https://earthquake.usgs.gov/earthquakes/eventpage/${id}`,
  }));
