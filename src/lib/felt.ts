// Felt-report rules shared by the API, the server-rendered pages and the browser.
import { BAY_AREA_LANDMARKS, getNearestCity } from './regions';

export const NOT_FELT = 1;

export const FELT_INTENSITIES = [
  { level: 1, label: 'Not felt', description: "Didn't notice anything", color: '#737373' },
  { level: 2, label: 'Weak', description: 'Like a truck passing', color: '#38bdf8' },
  { level: 3, label: 'Light', description: 'Hanging things swung', color: '#34d399' },
  { level: 4, label: 'Moderate', description: 'Things rattled', color: '#fbbf24' },
  { level: 5, label: 'Strong', description: 'Things fell over', color: '#fb923c' },
  { level: 6, label: 'Very strong', description: 'Hard to stand', color: '#f87171' },
] as const;

export function intensityInfo(level: number | null | undefined) {
  return FELT_INTENSITIES.find((i) => i.level === level) ?? null;
}

/** Text stored with a report when the person doesn't write anything themselves. */
export function defaultReportText(intensity: number): string {
  const info = intensityInfo(intensity);
  if (!info || intensity === NOT_FELT) return "I didn't feel this earthquake.";
  return `I felt this earthquake - ${info.label.toLowerCase()} shaking.`;
}

/** True when the text was written by the form, so the UI can show the report without it. */
export function isDefaultReportText(content: string): boolean {
  return /^I felt this earthquake( - [a-z ]+ shaking\..*)?\.?$/i.test(content) || content === "I didn't feel this earthquake.";
}

export const AREA_NAMES = BAY_AREA_LANDMARKS.filter((l) => l.type === 'city').map((l) => l.name).sort();

const COORDINATES = /(-?\d{1,3}\.\d+)\s*°?\s*N?\s*,\s*(-?\d{1,3}\.\d+)\s*°?\s*W?/i;
const MAX_CITY_DISTANCE_KM = 40;

/**
 * Location text that is safe to publish. Older clients send coordinates, which
 * would pin a person to about a kilometer, so those become the nearest city name.
 */
export function publicArea(location: string | null | undefined): string | null {
  const text = location?.trim();
  if (!text) return null;
  const match = text.match(COORDINATES);
  if (!match) return text;
  return cityForCoordinates(Number(match[1]), -Math.abs(Number(match[2])));
}

export function cityForCoordinates(lat: number, lon: number): string | null {
  const city = getNearestCity(lat, lon);
  return city && city.distanceKm <= MAX_CITY_DISTANCE_KM ? city.name : null;
}

// Longest names first so "South San Francisco" wins over "San Francisco".
const CITY_PATTERNS = BAY_AREA_LANDMARKS.filter((l) => l.type === 'city')
  .sort((a, b) => b.name.length - a.name.length)
  .map((city) => ({ city, pattern: new RegExp(`\\b${city.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i') }));

/** Match free-form location text ("San Ramon / Bollinger Area") to a known city. */
export function findCity(location: string | null | undefined) {
  if (!location) return null;
  return CITY_PATTERNS.find(({ pattern }) => pattern.test(location))?.city ?? null;
}

export interface FeltReport {
  id: string;
  earthquakeId: string;
  parentId: string | null;
  author: string;
  content: string;
  createdAt: number;
  location: string | null;
  feltIt: boolean;
  intensity: number | null;
}

export interface AreaSummary {
  name: string;
  lat: number;
  lon: number;
  felt: number;
  notFelt: number;
  /** Average strength among people who rated it; null when nobody did. */
  intensity: number | null;
}

export interface ReportSummary {
  felt: number;
  notFelt: number;
  intensities: Record<number, number>;
  areas: AreaSummary[];
}

export function summarizeReports(reports: FeltReport[]): ReportSummary {
  const intensities: Record<number, number> = {};
  const areas = new Map<string, AreaSummary & { sum: number; rated: number }>();
  let felt = 0;
  let notFelt = 0;

  for (const r of reports) {
    if (r.parentId) continue;
    const didNotFeel = r.intensity === NOT_FELT;
    if (!r.feltIt && !didNotFeel) continue; // a plain comment, not a report
    if (didNotFeel) notFelt++;
    else felt++;
    if (r.intensity) intensities[r.intensity] = (intensities[r.intensity] ?? 0) + 1;

    const city = findCity(r.location);
    if (!city) continue;
    const area = areas.get(city.name) ?? { name: city.name, lat: city.lat, lon: city.lon, felt: 0, notFelt: 0, intensity: null, sum: 0, rated: 0 };
    if (didNotFeel) area.notFelt++;
    else {
      area.felt++;
      if (r.intensity) {
        area.sum += r.intensity;
        area.rated++;
      }
    }
    areas.set(city.name, area);
  }

  return {
    felt,
    notFelt,
    intensities,
    areas: [...areas.values()]
      .map(({ sum, rated, ...a }) => ({ ...a, intensity: rated ? sum / rated : null }))
      .sort((a, b) => b.felt - a.felt || b.notFelt - a.notFelt),
  };
}

/**
 * One number for "how many felt it". APIs keep `felt` as the raw USGS count (the
 * iPhone app adds the two itself), so call this once, where the data enters the UI.
 */
export function combineFelt<T extends { felt: number | null; feltHere?: number }>(quake: T): T {
  return { ...quake, felt: (quake.felt ?? 0) + (quake.feltHere ?? 0) || null };
}
