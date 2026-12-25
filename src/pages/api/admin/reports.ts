import type { APIRoute } from 'astro';
import { denyUnlessAdmin } from '@/lib/admin-auth';
import { getReportedPosts, setPostHidden } from '@/lib/moderation';

// GET /api/admin/reports — posts people reported, latest report first.
export const GET: APIRoute = async ({ request, locals }) => {
  const { env } = locals.runtime;
  return (await denyUnlessAdmin(request, env))
    ?? Response.json({ posts: await getReportedPosts(env.DB) }, { headers: { 'Cache-Control': 'no-store' } });
};

// POST /api/admin/reports { id, hidden } — take a post down, or put it back.
export const POST: APIRoute = async ({ request, locals }) => {
  const { env } = locals.runtime;
  const refusal = await denyUnlessAdmin(request, env);
  if (refusal) return refusal;
  const body = (await request.json().catch(() => null)) as { id?: unknown; hidden?: unknown } | null;
  if (typeof body?.id !== 'string' || typeof body.hidden !== 'boolean') {
    return Response.json({ error: 'id and hidden are required' }, { status: 400 });
  }
  await setPostHidden(env.DB, body.id, body.hidden);
  return Response.json({ success: true });
};
