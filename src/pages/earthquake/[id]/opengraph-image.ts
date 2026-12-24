import type { APIRoute } from 'astro';
import { cachedImage, renderPng } from '@/lib/og';
import { drawCardMap } from '@/lib/card-map';
import { EarthquakeCard, EPICENTER, OG_SIZE, SQUARE_SIZE } from '@/lib/og-cards';
import { getFeltHere } from '@/lib/d1';
import { combineFelt } from '@/lib/felt';
import { fetchEarthquakeDetail } from '@/lib/usgs-detail';

/**
 * Share card for an earthquake. `?size=square` returns 1080x1080 (Instagram etc);
 * `?units=metric` shows km (default is miles, matching the site default).
 * The cache key embeds the fields drawn on the card, so USGS revisions
 * (e.g. M2.1 -> M2.5) produce a fresh image instead of a stale one.
 */
export const GET: APIRoute = async ({ params, url, locals }) => {
  const [detail, feltHere] = await Promise.all([
    fetchEarthquakeDetail(params.id!, 3000),
    getFeltHere(locals.runtime?.env?.DB),
  ]);
  if (!detail) return new Response('Earthquake not found', { status: 404 });
  const quake = combineFelt({ ...detail, feltHere: feltHere[detail.id] });

  const square = url.searchParams.get('size') === 'square';
  const units = url.searchParams.get('units') === 'metric' ? 'metric' : 'imperial';
  const env = locals.runtime?.env;
  const version = env?.CF_VERSION_METADATA?.id ?? 'dev';
  const signature = [quake.magnitude, quake.depth, quake.felt ?? 0, quake.place, quake.landmark].join('|');
  const key = `${url.origin}/__og/earthquake/${encodeURIComponent(quake.id)}?s=${square ? 'sq' : 'og'}&u=${units}&v=${version}&d=${encodeURIComponent(signature)}`;

  return cachedImage(key, locals.runtime?.ctx, async () => {
    const size = square ? SQUARE_SIZE : OG_SIZE;
    const map = await drawCardMap(env?.MEDIA_R2, quake.latitude, quake.longitude, size, EPICENTER[square ? 'square' : 'wide']);
    return renderPng(EarthquakeCard({ quake, map, square, units }), size, { origin: url.origin, assets: env?.ASSETS });
  });
};
