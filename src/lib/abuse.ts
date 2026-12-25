// Spam damping for public posting endpoints.

export async function hashText(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function clientIp(request: Request): string {
  return request.headers.get('cf-connecting-ip') ?? 'unknown';
}

const RANDOM_ID = /^[a-z0-9-]{16,64}$/i;

/** What to store for the random id a phone or browser sends with its posts, so its owner can be blocked. */
export async function posterHash(id: unknown): Promise<string | undefined> {
  return typeof id === 'string' && RANDOM_ID.test(id) ? hashText(`poster:${id.toLowerCase()}`) : undefined;
}

/**
 * Comment ids whose authors this reader blocked. The reader's phone keeps the list and sends
 * it along, so the server never records who blocked whom.
 */
export function blockedComments(request: Request): string[] {
  return (request.headers.get('x-blocked-comments') ?? '').split(',').map((id) => id.trim()).filter(Boolean).slice(0, 200);
}

/** Returns a 429 response when this visitor is posting too fast, otherwise null. */
export async function rateLimited(env: Env, request: Request): Promise<Response | null> {
  try {
    const { success } = await env.POST_LIMITER.limit({ key: clientIp(request) });
    if (success) return null;
  } catch (err) {
    // Losing the limiter must not block reports right after an earthquake.
    console.error('[abuse] rate limiter unavailable:', err);
    return null;
  }
  return Response.json(
    { error: "You're posting very quickly. Please wait a minute and try again." },
    { status: 429, headers: { 'Retry-After': '60' } },
  );
}
