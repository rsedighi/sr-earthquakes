/**
 * iPhone alerts. Devices are city-level (lat/lon = city centroid), and share
 * the push_deliveries table with browser push so a queue retry never notifies
 * a phone twice for the same quake.
 */
import { distanceMiles, isAPNsConfigured, sendAPNs, type APNsEnv, type APNsEnvironment, type NotificationPayload } from './apns';
import { findLandmark } from './landmarks';
import { quakeAlertText, subscriptionId, trackDelivery } from './push';

const SEND_CONCURRENCY = 25;
/** From here on, an alert may break through a Focus. */
const TIME_SENSITIVE_MAGNITUDE = 4;

type DeviceAlertEnv = APNsEnv & { DB: D1Database; ANALYTICS?: AnalyticsEngineDataset };

export interface DeviceInput {
  token: string;
  environment: APNsEnvironment;
  city: string;
  lat: number;
  lon: number;
  radiusMiles: number;
  minMagnitude: number;
}

interface DeviceRow {
  token: string;
  environment: APNsEnvironment;
  city: string | null;
  lat: number;
  lon: number;
  radius_miles: number;
}

/** Moving between an Xcode build and TestFlight counts as new, since the token can stay the same. */
export async function registerDevice(db: D1Database, input: DeviceInput): Promise<{ isNew: boolean }> {
  const now = Date.now();
  const existing = await db.prepare('SELECT environment FROM devices WHERE token = ?').bind(input.token).first<{ environment: string }>();
  await db.prepare(
    `INSERT INTO devices (token, environment, city, lat, lon, radius_miles, min_magnitude, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(token) DO UPDATE SET
       environment = excluded.environment, city = excluded.city, lat = excluded.lat, lon = excluded.lon,
       radius_miles = excluded.radius_miles, min_magnitude = excluded.min_magnitude,
       updated_at = excluded.updated_at`,
  ).bind(
    input.token, input.environment, input.city, input.lat, input.lon,
    input.radiusMiles, input.minMagnitude, now, now,
  ).run();
  return { isNew: existing?.environment !== input.environment };
}

export async function unregisterDevice(db: D1Database, token: string): Promise<void> {
  await db.prepare('DELETE FROM devices WHERE token = ?').bind(token).run();
}

/** Confirms a new registration on the phone, and drops tokens Apple doesn't know. */
export async function sendDeviceWelcome(env: DeviceAlertEnv, device: DeviceInput): Promise<void> {
  if (!isAPNsConfigured(env)) return;
  const result = await sendAPNs(env, device, {
    title: 'Earthquake alerts are on',
    body: `You’ll hear about M${device.minMagnitude.toFixed(1)}+ quakes within ${device.radiusMiles} mi of ${device.city}. This is not an early warning.`,
    collapseId: 'alerts-on',
  });
  if (result.outcome === 'gone') await unregisterDevice(env.DB, device.token);
  if (result.outcome !== 'sent') console.error(`[apns] welcome ${result.outcome}: ${result.status} ${result.reason}`);
}

/** `failed` counts only deliveries worth another attempt. */
export async function dispatchDeviceAlerts(
  env: DeviceAlertEnv,
  quake: NotificationPayload,
): Promise<{ sent: number; failed: number; removed: number }> {
  const stats = { sent: 0, failed: 0, removed: 0 };
  if (!isAPNsConfigured(env) || typeof quake.magnitude !== 'number') return stats;

  const { results } = await env.DB
    .prepare(
      `SELECT token, environment, city, lat, lon, radius_miles FROM devices
       WHERE min_magnitude <= ? AND lat IS NOT NULL AND lon IS NOT NULL`,
    )
    .bind(quake.magnitude)
    .all<DeviceRow>();

  const targets = await Promise.all(
    results
      .map((device) => ({ device, distance: distanceMiles(device.lat, device.lon, quake.latitude, quake.longitude) }))
      .filter(({ device, distance }) => distance <= device.radius_miles)
      .map(async (target) => ({ ...target, id: await subscriptionId(`apns:${target.device.token}`) })),
  );

  const landmark = findLandmark(quake.latitude, quake.longitude);

  for (let i = 0; i < targets.length; i += SEND_CONCURRENCY) {
    const group = targets.slice(i, i + SEND_CONCURRENCY);
    // Claim before sending: a crash in between loses one alert instead of repeating it.
    const claims = await env.DB.batch(group.map(({ id }) =>
      env.DB.prepare('INSERT OR IGNORE INTO push_deliveries (subscription_id, earthquake_id, created_at) VALUES (?, ?, ?)')
        .bind(id, quake.earthquakeId, Date.now())));
    const claimed = group.filter((_, index) => (claims[index].meta?.changes ?? 0) > 0);

    const sent = await Promise.all(claimed.map(async (target) => {
      const city = target.device.city ?? 'your area';
      const result = await sendAPNs(env, target.device, {
        ...quakeAlertText(quake, target.distance, city),
        collapseId: `quake-${quake.earthquakeId}`,
        timeSensitive: quake.magnitude >= TIME_SENSITIVE_MAGNITUDE,
        quake: { ...quake, landmark },
      });
      return { ...target, city, result };
    }));

    const updates: D1PreparedStatement[] = [];
    for (const { id, device, city, result } of sent) {
      if (result.outcome === 'sent') {
        stats.sent++;
        updates.push(env.DB.prepare('UPDATE devices SET last_notified_at = ? WHERE token = ?').bind(Date.now(), device.token));
      } else if (result.outcome === 'gone') {
        stats.removed++;
        updates.push(env.DB.prepare('DELETE FROM devices WHERE token = ?').bind(device.token));
      } else {
        console.error(`[apns] ${result.outcome}: ${result.status} ${result.reason}`);
        if (result.outcome === 'retry') {
          stats.failed++;
          // Only Apple being unreachable or busy releases the claim, so a retry can send it.
          updates.push(env.DB.prepare('DELETE FROM push_deliveries WHERE subscription_id = ? AND earthquake_id = ?').bind(id, quake.earthquakeId));
        }
      }
      trackDelivery(env.ANALYTICS, {
        status: result.outcome === 'sent' ? 'delivered' : result.outcome === 'gone' ? 'expired' : 'failed',
        city, endpoint: 'https://api.push.apple.com', magnitude: quake.magnitude, httpStatus: result.status,
      });
    }
    if (updates.length > 0) await env.DB.batch(updates);
  }

  if (stats.sent + stats.failed + stats.removed > 0) {
    console.log(`[apns] ${quake.earthquakeId} M${quake.magnitude}: sent=${stats.sent} failed=${stats.failed} removed=${stats.removed}`);
  }
  return stats;
}
