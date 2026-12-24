import type { UnitSystem } from '@/lib/unit-context';
import { famousName, quakeLineInText } from '@/lib/quake-place';

interface ShareableQuake {
  magnitude: number | null | undefined;
  place: string | null | undefined;
  landmark?: string | null;
  timestamp: number;
}

/**
 * Title/text used when sharing an earthquake. Uses an absolute Pacific time
 * (relative "6 hours ago" goes stale once posted) and the user's distance unit.
 */
export function earthquakeShareCopy(quake: ShareableQuake, unitSystem: UnitSystem = 'imperial') {
  const mag = typeof quake.magnitude === 'number' && !isNaN(quake.magnitude) ? `M${quake.magnitude.toFixed(1)} earthquake` : 'Earthquake';
  const title = famousName(quake.place) ? `${mag}: ${quakeLineInText(quake, unitSystem)}` : `${mag} ${quakeLineInText(quake, unitSystem)}`;
  const when = new Date(quake.timestamp).toLocaleString('en-US', {
    timeZone: 'America/Los_Angeles',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  });
  return { title, text: `${title} (${when}). Did you feel it?` };
}

/** Path to the shareable earthquake detail page. */
export function earthquakePagePath(id: string): string {
  return `/earthquake/${encodeURIComponent(id)}`;
}

export function shareCardUrl(id: string, opts: { square?: boolean; unitSystem?: UnitSystem } = {}) {
  const params = new URLSearchParams();
  if (opts.square) params.set('size', 'square');
  if (opts.unitSystem === 'metric') params.set('units', 'metric');
  const qs = params.toString();
  return `${earthquakePagePath(id)}/opengraph-image${qs ? `?${qs}` : ''}`;
}
