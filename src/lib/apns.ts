/**
 * APNs client — Cloudflare Workers compatible.
 * Uses Web Crypto API (ES256 JWT) and fetch (HTTP/2 via CF network).
 * No Node.js dependencies (no jsonwebtoken, no http2 module).
 */

// ── Helpers ───────────────────────────────────────────────────────────────────

function b64url(buf: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < buf.length; i++) binary += String.fromCharCode(buf[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

function b64urlStr(str: string): string {
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

async function importAPNsKey(apnsKeySecret: string): Promise<CryptoKey> {
  // APNS_KEY may be stored as:
  //   (a) base64-encoded PEM file content (most common in CF Secrets)
  //   (b) raw PEM string with headers
  let b64Der: string;
  try {
    const decoded = atob(apnsKeySecret.replace(/\s/g, ''));
    if (decoded.includes('-----BEGIN PRIVATE KEY-----')) {
      b64Der = decoded
        .replace(/-----BEGIN PRIVATE KEY-----/g, '')
        .replace(/-----END PRIVATE KEY-----/g, '')
        .replace(/[\n\r\s]/g, '');
    } else {
      b64Der = apnsKeySecret.replace(/\s/g, '');
    }
  } catch {
    b64Der = apnsKeySecret
      .replace(/-----BEGIN PRIVATE KEY-----/g, '')
      .replace(/-----END PRIVATE KEY-----/g, '')
      .replace(/[\n\r\s]/g, '');
  }

  const der = Uint8Array.from(atob(b64Der), (c) => c.charCodeAt(0));
  return crypto.subtle.importKey(
    'pkcs8',
    der.buffer,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
}

async function makeAPNsJWT(keyId: string, teamId: string, apnsKey: string): Promise<string> {
  const iat = Math.floor(Date.now() / 1000);
  const header  = b64urlStr(JSON.stringify({ alg: 'ES256', kid: keyId }));
  const payload = b64urlStr(JSON.stringify({ iss: teamId, iat }));
  const input   = `${header}.${payload}`;

  const key = await importAPNsKey(apnsKey);
  // Web Crypto returns P1363 format (64 bytes: R‖S) — exactly what APNs JWT expects
  const sig = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    new TextEncoder().encode(input),
  );
  return `${input}.${b64url(new Uint8Array(sig))}`;
}

// ── Distance helper ───────────────────────────────────────────────────────────

export function distanceMiles(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 3_958.8;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// ── Public API ────────────────────────────────────────────────────────────────

export interface APNsEnv {
  APNS_KEY?: string;
  APNS_KEY_ID?: string;
  APNS_TEAM_ID?: string;
  APNS_BUNDLE_ID?: string;
  PREVIEW_MODE?: string;
}

export interface NotificationPayload {
  earthquakeId: string;
  magnitude: number;
  place: string;
  time: number;
  latitude: number;
  longitude: number;
  depth: number;
}

/** Xcode builds get sandbox tokens; TestFlight and App Store builds get production ones. */
export type APNsEnvironment = 'production' | 'sandbox';

export interface APNsAlert {
  title: string;
  body: string;
  /** Replaces an earlier notification with the same id. At most 64 bytes. */
  collapseId: string;
  timeSensitive?: boolean;
  /** Sent whole, so the app can open it without a network. */
  quake?: NotificationPayload;
}

/**
 * sent: Apple accepted it. gone: the token will never work again.
 * retry: worth another attempt. failed: our request or credentials are wrong.
 */
export interface APNsResult {
  outcome: 'sent' | 'gone' | 'retry' | 'failed';
  status: number;
  reason: string;
}

const EXPIRATION_SECONDS = 6 * 60 * 60;
const TOKEN_LIFETIME_MS = 40 * 60 * 1000;

// Apple rejects provider tokens older than an hour, and throttles senders that
// make a new one more than every 20 minutes, so one is shared per isolate.
let cachedToken: { key: string; value: Promise<string>; createdAt: number } | null = null;

function providerToken(keyId: string, teamId: string, apnsKey: string): Promise<string> {
  const key = `${keyId}:${teamId}`;
  if (!cachedToken || cachedToken.key !== key || Date.now() - cachedToken.createdAt > TOKEN_LIFETIME_MS) {
    const value = makeAPNsJWT(keyId, teamId, apnsKey);
    cachedToken = { key, value, createdAt: Date.now() };
    value.catch(() => { cachedToken = null; });
  }
  return cachedToken.value;
}

export function isAPNsConfigured(env: APNsEnv): boolean {
  return env.PREVIEW_MODE !== '1' && Boolean(env.APNS_KEY && env.APNS_KEY_ID && env.APNS_TEAM_ID);
}

function quakeData({ earthquakeId, magnitude, place, time, latitude, longitude, depth }: NotificationPayload) {
  return { id: earthquakeId, magnitude, place, time, latitude, longitude, depth };
}

export async function sendAPNs(
  env: APNsEnv,
  device: { token: string; environment: APNsEnvironment },
  alert: APNsAlert,
): Promise<APNsResult> {
  if (!isAPNsConfigured(env)) return { outcome: 'failed', status: 0, reason: 'APNs is off or not configured' };

  const host = device.environment === 'sandbox' ? 'api.sandbox.push.apple.com' : 'api.push.apple.com';
  try {
    const jwt = await providerToken(env.APNS_KEY_ID!, env.APNS_TEAM_ID!, env.APNS_KEY!);
    const res = await fetch(`https://${host}/3/device/${device.token}`, {
      method: 'POST',
      headers: {
        authorization:      `bearer ${jwt}`,
        'apns-topic':       env.APNS_BUNDLE_ID ?? 'com.baytremor.app',
        'apns-push-type':   'alert',
        'apns-priority':    '10',
        'apns-expiration':  String(Math.floor(Date.now() / 1000) + EXPIRATION_SECONDS),
        'apns-collapse-id': alert.collapseId.slice(0, 64),
        'content-type':     'application/json',
      },
      body: JSON.stringify({
        aps: {
          alert: { title: alert.title, body: alert.body },
          sound: 'default',
          'thread-id': 'earthquakes',
          // "critical" needs an entitlement Apple grants case by case.
          'interruption-level': alert.timeSensitive ? 'time-sensitive' : 'active',
        },
        ...(alert.quake ? { quake: quakeData(alert.quake) } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const text = await res.text().catch(() => '');
    if (res.status === 200) return { outcome: 'sent', status: 200, reason: '' };

    let reason = text.slice(0, 100);
    try { reason = (JSON.parse(text) as { reason?: string }).reason ?? reason; } catch { /* keep the text */ }
    // An expired token is replaced on the next attempt.
    if (reason === 'ExpiredProviderToken') cachedToken = null;
    const outcome =
      res.status === 410 || reason === 'BadDeviceToken' ? 'gone'
      : res.status === 429 || res.status >= 500 || reason === 'ExpiredProviderToken' ? 'retry'
      : 'failed';
    return { outcome, status: res.status, reason };
  } catch (err) {
    return { outcome: 'retry', status: 0, reason: err instanceof Error ? err.message : 'network error' };
  }
}
