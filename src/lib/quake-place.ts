/** Says where a quake was the way people do: by a landmark, else by the town. */
import type { UnitSystem } from './unit-context';
import { formatPlaceDistance } from './units';

interface Placed {
  /** USGS wording, e.g. "2 km ENE of San Ramon, CA". */
  place: string | null | undefined;
  landmark?: string | null;
}

const DIRECTIONS: Record<string, string> = {
  N: 'north', NNE: 'north', NE: 'northeast', ENE: 'east', E: 'east', ESE: 'east', SE: 'southeast', SSE: 'south',
  S: 'south', SSW: 'south', SW: 'southwest', WSW: 'west', W: 'west', WNW: 'west', NW: 'northwest', NNW: 'north',
};
const USGS_PLACE = /^(\d+(?:\.\d+)?) km ([NSEW]{1,3}) of (.+)$/;
const NEAR_TOWN_KM = 5;

/** "The 1989 Loma Prieta, California Earthquake" -> "1989 Loma Prieta earthquake", for quakes USGS names outright. */
export function famousName(place: string | null | undefined): string | null {
  const text = place?.trim() ?? '';
  return /earthquake$/i.test(text) ? text.replace(/^the /i, '').replace(/, California/i, '').replace(/earthquake$/i, 'earthquake') : null;
}

/** `name`: "Near Crow Canyon Country Club". `area`: "San Ramon area", when the name doesn't already say it. */
export function quakePlace({ place, landmark }: Placed, units: UnitSystem = 'imperial'): { name: string; area: string | null } {
  const famous = famousName(place);
  if (famous) return { name: `The ${famous}`, area: null };

  const text = (place ?? '').trim().replace(/, (CA|California)$/, '');
  const [, km, direction, town] = text.match(USGS_PLACE) ?? [];
  if (landmark) {
    return { name: `Near ${landmark}`, area: town && !landmark.toLowerCase().includes(town.toLowerCase()) ? `${town} area` : null };
  }
  if (!town) return { name: text || 'Bay Area', area: null };
  if (Number(km) <= NEAR_TOWN_KM) return { name: `Near ${town}`, area: null };
  const distance = formatPlaceDistance(`${km} km`, units).replace(/ mi$/, ' miles');
  return { name: `${distance} ${DIRECTIONS[direction] ?? direction} of ${town}`, area: null };
}

/** One line: "Near Crow Canyon Country Club, San Ramon area". */
export function quakeLine(quake: Placed, units: UnitSystem = 'imperial'): string {
  const { name, area } = quakePlace(quake, units);
  return area ? `${name}, ${area}` : name;
}

/** The same line for the middle of a sentence: "near Crow Canyon Country Club, San Ramon area". */
export function quakeLineInText(quake: Placed, units: UnitSystem = 'imperial'): string {
  const line = quakeLine(quake, units);
  if (/^(Near|The) /.test(line)) return line[0].toLowerCase() + line.slice(1);
  return /^\d/.test(line) ? line : `in ${line}`;
}
