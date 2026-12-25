import { detectSwarmEpisodes, detectSwarms } from './analysis';
import { getRegionById, kmBetween } from './regions';
import type { Earthquake } from './types';

// detectSwarms accepts 5 quakes within 10 km and 72 hours; a link needs more than a busy few days.
const MIN_QUAKES = 10;
const RADIUS_KM = 10;
const STILL_ACTIVE = 48 * 3_600_000;

const placeName = (region: string) => getRegionById(region)?.name.split(' / ')[0] ?? 'the Bay Area';

/** The region a swarm link asks for. Browser only. */
export function linkedRegion(): string {
  const region = new URLSearchParams(window.location.search).get('region');
  return region && getRegionById(region) ? region : 'san-ramon';
}

/** Opens the swarm this quake belongs to on the History page. */
const swarmHref = (quake: Pick<Earthquake, 'id' | 'region'>) => `/history?region=${quake.region}&quake=${encodeURIComponent(quake.id)}#swarms`;

/** The largest swarm still going, from the live week of quakes. */
export function findActiveSwarm(quakes: Earthquake[], now = Date.now()) {
  const swarm = detectSwarms(quakes)
    .filter((s) => s.totalCount >= MIN_QUAKES && now - s.endTime.getTime() < STILL_ACTIVE)
    .sort((a, b) => b.totalCount - a.totalCount)[0];
  if (!swarm) return null;
  const peak = swarm.earthquakes.reduce((max, q) => (q.magnitude > max.magnitude ? q : max));
  if (peak.region === 'unknown') return null;
  // detectSwarms stops at 72 hours; a longer swarm keeps counting.
  const count = quakes.filter((q) => q.timestamp >= swarm.startTime.getTime()
    && kmBetween(peak.latitude, peak.longitude, q.latitude, q.longitude) <= RADIUS_KM).length;
  return { count, since: swarm.startTime, peak: peak.magnitude, place: placeName(peak.region), href: swarmHref(peak) };
}

/** The swarm a quake was part of, counted the way the History page counts it. Pass its region's quakes. */
export function findSwarmOf(quake: Pick<Earthquake, 'id' | 'region'>, regionQuakes: Earthquake[]) {
  const has = (s: { earthquakes: Earthquake[] }) => s.earthquakes.some((q) => q.id === quake.id);
  if (!detectSwarms(regionQuakes).some((s) => s.totalCount >= MIN_QUAKES && has(s))) return null;
  const episode = detectSwarmEpisodes(regionQuakes).find(has);
  if (!episode) return null;
  return { count: episode.totalCount, start: episode.startTime, end: episode.endTime, place: placeName(quake.region), href: swarmHref(quake) };
}
