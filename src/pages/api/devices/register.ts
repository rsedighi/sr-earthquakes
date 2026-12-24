import type { APIRoute } from 'astro';
import { BAY_AREA_LANDMARKS } from '@/lib/regions';
import { ALERT_MAGNITUDE_OPTIONS, ALERT_RADIUS_OPTIONS, DEFAULT_ALERT_PREFS } from '@/lib/push';
import { registerDevice, sendDeviceWelcome, type DeviceInput } from '@/lib/device-alerts';

// Apple says token length can change, so allow more than today's 64 hex digits.
const DEVICE_TOKEN = /^(?:[0-9a-f]{2}){32,100}$/i;

// POST /api/devices/register — create or update an iPhone's alerts. City only, never a precise location.
export const POST: APIRoute = async ({ request, locals }) => {
  const { env, ctx } = locals.runtime;

  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  if (env.DEVICE_LIMITER && !(await env.DEVICE_LIMITER.limit({ key: ip })).success) {
    return Response.json({ error: 'Too many requests. Please try again in a minute.' }, { status: 429 });
  }

  let body: Record<string, unknown> | null;
  try { body = await request.json(); } catch {
    return Response.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  if (typeof body?.token !== 'string' || !DEVICE_TOKEN.test(body.token)) {
    return Response.json({ error: 'A valid device token is required.' }, { status: 400 });
  }
  const environment = body.environment ?? 'production';
  if (environment !== 'production' && environment !== 'sandbox') {
    return Response.json({ error: 'Unsupported environment.' }, { status: 400 });
  }
  const { city: cityName } = body;
  const city = BAY_AREA_LANDMARKS.find((l) => l.type === 'city' && l.name === cityName);
  if (!city) return Response.json({ error: 'Please choose a Bay Area city.' }, { status: 400 });

  const radiusMiles = Number(body.radiusMiles ?? DEFAULT_ALERT_PREFS.radiusMiles);
  const minMagnitude = Number(body.minMagnitude ?? DEFAULT_ALERT_PREFS.minMagnitude);
  if (!(ALERT_RADIUS_OPTIONS as readonly number[]).includes(radiusMiles) || !(ALERT_MAGNITUDE_OPTIONS as readonly number[]).includes(minMagnitude)) {
    return Response.json({ error: 'Unsupported alert preferences.' }, { status: 400 });
  }

  const device: DeviceInput = {
    token: body.token.toLowerCase(), environment, city: city.name, lat: city.lat, lon: city.lon, radiusMiles, minMagnitude,
  };
  try {
    const { isNew } = await registerDevice(env.DB, device);
    if (isNew) {
      ctx.waitUntil(sendDeviceWelcome(env, device).catch((err) => console.error('[api/devices/register] welcome failed:', err)));
    }
    return Response.json({ success: true, isNew });
  } catch (err) {
    console.error('[api/devices/register POST]', err);
    return Response.json({ error: 'Could not save your alerts. Please try again.' }, { status: 500 });
  }
};
