import type { Earthquake } from '@/lib/types';

const DAY_MS = 24 * 60 * 60 * 1000;
/** About 10,500 kWh a year for an average US home (EIA). */
const HOME_KWH_PER_DAY = 29;

function count(n: number, unit: string): string {
  const rounded = Math.max(1, Math.round(n));
  return `${rounded.toLocaleString('en-US')} ${unit}${rounded === 1 ? '' : 's'}`;
}

/** One line on what a quake this size usually does. */
export function magnitudeMeaning(magnitude: number | null | undefined): string {
  if (magnitude == null || isNaN(magnitude)) return 'Size still being measured.';
  if (magnitude >= 7) return 'Can cause serious damage over a large area.';
  if (magnitude >= 6) return 'Can cause heavy damage near the center.';
  if (magnitude >= 5) return 'Can damage weaker buildings.';
  if (magnitude >= 4) return 'Felt widely. Can rattle windows and shelves.';
  if (magnitude >= 3) return 'Often felt, rarely causes damage.';
  if (magnitude >= 2) return 'Felt by few people, if any.';
  return 'Usually too small to feel.';
}

/** Energy released (Gutenberg-Richter), as time spent powering an average US home. */
export function energyInHomePower(magnitude: number | null | undefined): string | null {
  if (magnitude == null || isNaN(magnitude)) return null;
  const days = Math.pow(10, 1.5 * magnitude + 4.8) / 3.6e6 / HOME_KWH_PER_DAY;
  const hours = days * 24;
  if (hours < 1) return `About ${count(hours * 60, 'minute')} of power for one home`;
  if (days < 1) return `About ${count(hours, 'hour')} of power for one home`;
  if (days < 45) return `About ${count(days, 'day')} of power for one home`;
  if (days < 365) return `About ${count(days / 30.4, 'month')} of power for one home`;
  const homes = days / 365;
  const rough = homes < 20 ? homes : Number(homes.toPrecision(2));
  return `Enough to power ${count(rough, 'home')} for a year`;
}

function ordinal(n: number): string {
  const suffix = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th';
  return `${n}${suffix}`;
}

/** How a quake compares with the rest of the past week. Null for older quakes or thin data. */
export function weekRank(quake: Earthquake, all: Earthquake[], now: number): string | null {
  const since = now - 7 * DAY_MS;
  if (quake.timestamp < since || quake.magnitude == null) return null;
  const others = all.filter((q) => q.id !== quake.id && q.timestamp >= since && q.magnitude != null);
  const total = others.length + 1;
  if (total < 10) return null;
  const rank = others.filter((q) => q.magnitude > quake.magnitude).length + 1;
  if (rank === 1) return `Largest of ${total} quakes this week`;
  if (rank <= 10) return `${ordinal(rank)} largest of ${total} quakes this week`;
  const smaller = others.filter((q) => q.magnitude < quake.magnitude).length;
  if (smaller / total >= 0.5) return `Bigger than ${Math.floor((smaller / total) * 100)}% of this week's quakes`;
  return `One of ${total} quakes this week`;
}

const DIRECTIONS: Record<string, string> = {
  N: 'north', S: 'south', E: 'east', W: 'west', NE: 'northeast', NW: 'northwest', SE: 'southeast', SW: 'southwest',
  NNE: 'north-northeast', ENE: 'east-northeast', ESE: 'east-southeast', SSE: 'south-southeast',
  SSW: 'south-southwest', WSW: 'west-southwest', WNW: 'west-northwest', NNW: 'north-northwest',
};

/** "1.9 mi NE of San Ramon (Contra Costa County)" -> "1.9 miles northeast of San Ramon". */
export function plainPlace(place: string): string {
  return place
    .replace(/\s*\([^)]*County\)$/, '')
    .replace(/^(\d+(?:\.\d+)?) mi\b/, (_, n: string) => `${n} ${n === '1' ? 'mile' : 'miles'}`)
    .replace(/\b([NESW]{1,3}) of\b/, (_, d: string) => `${DIRECTIONS[d] ?? d} of`);
}

/** 37.7970° N, 121.9517° W */
export function formatCoordinates(lat: number, lon: number): string {
  return `${Math.abs(lat).toFixed(4)}° ${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lon).toFixed(4)}° ${lon >= 0 ? 'E' : 'W'}`;
}
