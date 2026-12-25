import type { APIRoute } from 'astro';
import { blockedComments } from '@/lib/abuse';
import { getCommunityOverview } from '@/lib/community';

// GET /api/community            the quake people are reporting now, plus recent activity
// GET /api/community?quake=<id> the same, focused on one quake
export const GET: APIRoute = async ({ request, locals }) => {
  const quake = new URL(request.url).searchParams.get('quake');
  try {
    return Response.json(await getCommunityOverview(locals.runtime.env.DB, locals.runtime.env.EARTHQUAKE_KV, quake, blockedComments(request)), {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (err) {
    console.error('[api/community]', err);
    return Response.json({ error: 'Could not load community reports' }, { status: 500 });
  }
};
