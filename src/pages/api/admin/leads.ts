import type { APIRoute } from 'astro';
import { denyUnlessAdmin } from '@/lib/admin-auth';
import { getLeads, LEAD_CATEGORIES, type LeadCategory, type LeadStatus } from '@/lib/d1';

// GET /api/admin/leads — leads from the home-risk forms, newest first.
export const GET: APIRoute = async ({ request, locals }) => {
  const { env } = locals.runtime;

  const refusal = await denyUnlessAdmin(request, env);
  if (refusal) return refusal;

  const url = new URL(request.url);
  const status = url.searchParams.get('status') as LeadStatus | null;
  const category = url.searchParams.get('category') as LeadCategory | null;
  const limit = Math.min(parseInt(url.searchParams.get('limit') ?? '100', 10), 500);
  const skip = parseInt(url.searchParams.get('skip') ?? '0', 10);

  try {
    const { leads, total } = await getLeads(env.DB, {
      limit,
      skip,
      status: status ?? undefined,
      category: category && LEAD_CATEGORIES.includes(category) ? category : undefined,
    });
    return Response.json({ leads, total }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    console.error('[api/admin/leads GET]', err);
    return Response.json({ error: 'Internal server error' }, { status: 500 });
  }
};
