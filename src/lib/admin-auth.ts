import { decode, verify } from '@tsndr/cloudflare-worker-jwt';

/**
 * Admin sign-in is Cloudflare Access (a code sent by email). Access guards
 * /admin and /api/admin on the custom domain, but not *.workers.dev, so every
 * admin API must also check the signed login that Access attaches.
 */
type AccessKey = JsonWebKey & { kid: string };

const KEYS_TTL_MS = 60 * 60 * 1000;
// Access rotates keys; an unknown key id may refetch, but not on every request.
const KEYS_RETRY_MS = 60 * 1000;
let keyCache: { issuer: string; keys: AccessKey[]; fetchedAt: number } | null = null;

async function findKey(issuer: string, kid: string): Promise<AccessKey | undefined> {
  const age = keyCache?.issuer === issuer ? Date.now() - keyCache.fetchedAt : Infinity;
  const known = keyCache?.issuer === issuer ? keyCache.keys.find((k) => k.kid === kid) : undefined;
  if (age < (known ? KEYS_TTL_MS : KEYS_RETRY_MS)) return known;

  const res = await fetch(`${issuer}/cdn-cgi/access/certs`);
  if (!res.ok) throw new Error(`Access certs returned ${res.status}`);
  const { keys } = (await res.json()) as { keys: AccessKey[] };
  keyCache = { issuer, keys, fetchedAt: Date.now() };
  return keys.find((k) => k.kid === kid);
}

async function hasValidLogin(token: string, issuer: string, audience: string): Promise<boolean> {
  const kid = decode<object, { kid?: string }>(token).header?.kid;
  const key = kid ? await findKey(issuer, kid) : undefined;
  if (!key) return false;
  const payload = (await verify(token, key, { algorithm: 'RS256' }))?.payload;
  return !!payload?.exp && payload.iss === issuer && [payload.aud].flat().includes(audience);
}

/** Returns the refusal to send, or null when the request carries a valid admin login. */
export async function denyUnlessAdmin(request: Request, env: Env): Promise<Response | null> {
  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  const { ACCESS_ISSUER: issuer, ACCESS_AUD: audience } = env;
  if (token && issuer && audience) {
    try {
      if (await hasValidLogin(token, issuer, audience)) return null;
    } catch (err) {
      console.error('[admin-auth]', err instanceof Error ? err.message : 'verification failed');
    }
  }
  return Response.json({ error: 'Unauthorized' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
}
