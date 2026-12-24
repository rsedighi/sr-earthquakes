/**
 * Preview / staging detection.
 *
 * PREVIEW_MODE is set on `[env.preview]` so every URL for that Worker
 * (custom domain and *.workers.dev) is treated as preview. Hostname is a
 * fallback when the var is missing.
 */

export const PREVIEW_HOST = 'preview.baytremor.com';
export const PREVIEW_WORKER_HOST_PREFIX = 'sr-earthquakes-preview.';

export function isPreviewMode(
  env?: { PREVIEW_MODE?: string } | null,
  hostname?: string | null,
): boolean {
  if (env?.PREVIEW_MODE === '1') return true;
  if (!hostname) return false;
  const host = hostname.toLowerCase();
  if (host === PREVIEW_HOST) return true;
  return host.endsWith('.workers.dev') && host.startsWith(PREVIEW_WORKER_HOST_PREFIX);
}
