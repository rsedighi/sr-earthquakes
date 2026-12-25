import type { APIRoute } from 'astro';
import { getArchivePart } from '@/lib/historical';
import { getRegionEarthquakes, HISTORICAL_CUTOFF_MS } from '@/lib/earthquakes-db';
import { getFeltHere } from '@/lib/d1';
import { getRegionById } from '@/lib/regions';
import { toRow } from '@/lib/quake-rows';

/** Every quake on record in one region, as a `RegionHistory`, for the swarm view on /history. */
export const GET: APIRoute = async ({ params, locals }) => {
  const { env } = locals.runtime;
  const region = params.region ?? '';
  if (!getRegionById(region)) return Response.json({ error: 'Unknown region' }, { status: 404 });

  try {
    const [archive, recent, feltHere] = await Promise.all([
      getArchivePart(env.HISTORICAL_R2, env.EARTHQUAKE_KV, region),
      getRegionEarthquakes(env.DB, region, HISTORICAL_CUTOFF_MS),
      getFeltHere(env.DB),
    ]);
    // The archive is already JSON; parsing it here would only cost time.
    return new Response(
      `{"archive":${archive ?? '[]'},"recent":${JSON.stringify(recent.map(toRow))},"feltHere":${JSON.stringify(feltHere)}}`,
      { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=60' } },
    );
  } catch (err) {
    console.error('[api/earthquakes/region]', err);
    return Response.json({ error: 'Failed to load this region' }, { status: 500 });
  }
};
