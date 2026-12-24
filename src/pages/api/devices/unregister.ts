import type { APIRoute } from 'astro';
import { unregisterDevice } from '@/lib/device-alerts';

// POST /api/devices/unregister — turn an iPhone's alerts off immediately.
export const POST: APIRoute = async ({ request, locals }) => {
  const { env } = locals.runtime;

  let body: Record<string, unknown> | null;
  try { body = await request.json(); } catch {
    return Response.json({ error: 'Invalid JSON' }, { status: 400 });
  }
  if (typeof body?.token !== 'string' || body.token.length > 200) {
    return Response.json({ error: 'token is required' }, { status: 400 });
  }

  try {
    await unregisterDevice(env.DB, body.token.toLowerCase());
    return Response.json({ success: true });
  } catch (err) {
    console.error('[api/devices/unregister POST]', err);
    return Response.json({ error: 'Could not turn off alerts. Please try again.' }, { status: 500 });
  }
};
