// Custom Cloudflare worker entrypoint.
// Wraps @astrojs/cloudflare's default handler to:
//   • Export Durable Object classes (required by wrangler deploy)
//   • Export `scheduled` cron handler and `queue` consumer on the default object
//   • Serve basemap vector tiles before Astro (no middleware, no page_view noise)
import { createExports as _createExports } from '@astrojs/cloudflare/entrypoints/server.js';
import { EarthquakeRoom } from './durable-objects/EarthquakeRoom';
import { CommentRoom } from './durable-objects/CommentRoom';
import { handleScheduled } from './lib/cron';
import { BASEMAP_TILE_PATH, handleBasemapTile } from './lib/basemap';
import { runMonitors } from './lib/monitor';
import { dispatchWebPushAlerts } from './lib/push';
import { dispatchDeviceAlerts } from './lib/device-alerts';
import type { NotificationPayload } from './lib/apns';
import { isPreviewMode } from './lib/preview';

export { EarthquakeRoom, CommentRoom };

// ── Scheduled cron handler ────────────────────────────────────────────────────

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function scheduled(_event: unknown, env: any, ctx: ExecutionContext): Promise<void> {
  if (isPreviewMode(env)) {
    console.log('[cron] skipped in preview mode');
    return;
  }
  ctx.waitUntil(handleScheduled(env));
  ctx.waitUntil(runMonitors(env).catch((err) => console.error('[monitor] run failed:', err)));
}

// ── Queue consumer (APNs + browser push dispatch) ─────────────────────────────

const MAX_PUSH_ATTEMPTS = 3;
const RETRY_DELAY_SECONDS = 30;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function queue(batch: { messages: Array<{ body: unknown; attempts: number; ack(): void; retry(options?: { delaySeconds?: number }): void }> }, env: any): Promise<void> {
  if (isPreviewMode(env) || !env.NOTIFICATION_QUEUE) {
    for (const msg of batch.messages) msg.ack();
    return;
  }
  if (!env.DB) return;

  for (const msg of batch.messages) {
    const data = msg.body as NotificationPayload;
    try {
      // Both are de-duplicated per subscriber in D1, so retries never repeat an alert.
      const [web, devices] = await Promise.all([
        dispatchWebPushAlerts(env, data),
        dispatchDeviceAlerts(env, data),
      ]);
      if (web.failed + devices.failed > 0 && msg.attempts < MAX_PUSH_ATTEMPTS) msg.retry({ delaySeconds: RETRY_DELAY_SECONDS });
      else msg.ack();
    } catch (err) {
      console.error('[queue] notification dispatch error:', err);
      msg.retry();
    }
  }
}

// ── createExports ─────────────────────────────────────────────────────────────

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function createExports(manifest: any) {
  const base = _createExports(manifest);
  return {
    ...base,
    default: {
      ...base.default,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      fetch(request: Request, env: any, ctx: ExecutionContext) {
        if (new URL(request.url).pathname.startsWith(BASEMAP_TILE_PATH)) {
          return handleBasemapTile(request, env, ctx);
        }
        return base.default.fetch(request, env, ctx);
      },
      scheduled,
      queue,
    },
    EarthquakeRoom,
    CommentRoom,
  };
}
