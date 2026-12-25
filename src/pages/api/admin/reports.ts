import type { APIRoute } from 'astro';
import { getReportedPosts, setPostHidden } from '@/lib/moderation';

// Admin only. Auth: `Authorization: Bearer <ADMIN_TOKEN>`, as for /api/leads.
function denied(request: Request, env: Env): Response | null {
  if (!env.ADMIN_TOKEN) return Response.json({ error: 'Server misconfigured: ADMIN_TOKEN not set' }, { status: 500 });
  if (request.headers.get('Authorization') !== `Bearer ${env.ADMIN_TOKEN}`) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  return null;
}

// GET /api/admin/reports — posts people reported, latest report first.
export const GET: APIRoute = async ({ request, locals }) => {
  const { env } = locals.runtime;
  return denied(request, env)
    ?? Response.json({ posts: await getReportedPosts(env.DB) }, { headers: { 'Cache-Control': 'no-store' } });
};

// POST /api/admin/reports { id, hidden } — take a post down, or put it back.
export const POST: APIRoute = async ({ request, locals }) => {
  const { env } = locals.runtime;
  const refusal = denied(request, env);
  if (refusal) return refusal;
  const body = (await request.json().catch(() => null)) as { id?: unknown; hidden?: unknown } | null;
  if (typeof body?.id !== 'string' || typeof body.hidden !== 'boolean') {
    return Response.json({ error: 'id and hidden are required' }, { status: 400 });
  }
  await setPostHidden(env.DB, body.id, body.hidden);
  return Response.json({ success: true });
};
