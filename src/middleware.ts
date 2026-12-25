import { defineMiddleware, sequence } from 'astro:middleware';
import { trackPageView } from '@/lib/analytics';
import { classifyTraffic } from '@/lib/telemetry-shared';
import { isPreviewMode, PREVIEW_HOST } from '@/lib/preview';

// ── Security headers (ported from next.config.js) ────────────────────────────
const SECURITY_HEADERS: Record<string, string> = {
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy':
    'camera=(), microphone=(), geolocation=(self), interest-cohort=()',
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains; preload',
  'Content-Security-Policy-Report-Only': [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://www.googletagmanager.com https://www.google-analytics.com https://pagead2.googlesyndication.com https://static.cloudflareinsights.com https://ep2.adtrafficquality.google https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://m.media-amazon.com https://images-na.ssl-images-amazon.com https://ws-na.amazon-adsystem.com https://www.google-analytics.com https://ep1.adtrafficquality.google",
    "font-src 'self'",
    "connect-src 'self' https://earthquake.usgs.gov wss: https://www.google-analytics.com https://cloudflareinsights.com",
    "frame-src 'self' https://googleads.g.doubleclick.net https://ep2.adtrafficquality.google https://www.google.com/recaptcha/",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; '),
};

const CANONICAL_HOST = 'baytremor.com';

const canonicalHostMiddleware = defineMiddleware(async (context, next) => {
  const url = new URL(context.request.url);
  // Preview custom domain must never be redirected to production.
  if (url.hostname === PREVIEW_HOST) {
    return next();
  }
  if (url.hostname === `www.${CANONICAL_HOST}`) {
    url.hostname = CANONICAL_HOST;
    return new Response(null, { status: 301, headers: { Location: url.toString() } });
  }
  return next();
});

const geoMiddleware = defineMiddleware(async (context, next) => {
  // Cloudflare Workers expose the parsed CF properties via Astro.locals.runtime.cf
  const cf = context.locals.runtime?.cf as
    | import('@cloudflare/workers-types').IncomingRequestCfProperties
    | undefined;

  if (cf) {
    context.locals.cf = {
      city: cf.city,
      region: cf.region,
      country: cf.country,
      timezone: cf.timezone,
      colo: cf.colo,
      latitude: cf.latitude,
      longitude: cf.longitude,
    };
  }

  return next();
});

// A WebSocket upgrade response is immutable: setting a header on it throws and
// turns the upgrade into a 500.
const isWebSocketUpgrade = (response: Response) => response.status === 101;

const securityHeadersMiddleware = defineMiddleware(async (_context, next) => {
  const response = await next();
  if (isWebSocketUpgrade(response)) return response;

  for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
    if (!response.headers.has(key)) {
      response.headers.set(key, value);
    }
  }

  return response;
});

// ── Cache API: cache GET responses for public pages (10 min TTL) ─────────────
const CACHE_TTL = 600; // 10 minutes
// Browsers must always revalidate HTML so a cached page can never reference
// hashed assets from a previous deployment.
const BROWSER_HTML_CACHE_CONTROL = 'public, max-age=0, must-revalidate';
// Dynamic routes whose HTML embeds hashed asset paths AND/OR per-user data —
// must never be served from the edge HTML cache. Matches the exact path or
// any sub-path (e.g. '/community' and '/community/general/foo').
const CACHE_BYPASS_PATHS = ['/', '/admin', '/api', '/community', '/my-area', '/history'];

const PREVIEW_ROBOTS_TAG = 'noindex, nofollow, noarchive';
const PREVIEW_ROBOTS_TXT = 'User-agent: *\nDisallow: /\n';

const previewMiddleware = defineMiddleware(async (context, next) => {
  const url = new URL(context.request.url);
  const env = context.locals.runtime?.env;
  if (!isPreviewMode(env, url.hostname)) return next();

  if (url.pathname === '/robots.txt') {
    return new Response(PREVIEW_ROBOTS_TXT, {
      headers: {
        'Content-Type': 'text/plain',
        'X-Robots-Tag': PREVIEW_ROBOTS_TAG,
        'Cache-Control': 'no-store',
      },
    });
  }

  const response = await next();
  if (isWebSocketUpgrade(response)) return response;
  response.headers.set('X-Robots-Tag', PREVIEW_ROBOTS_TAG);
  return response;
});

const cacheMiddleware = defineMiddleware(async (context, next) => {
  const url = new URL(context.request.url);
  const start = Date.now();
  const env = context.locals.runtime?.env;
  const ae = env?.ANALYTICS;
  const country = context.locals.cf?.country;
  const cf = context.locals.runtime?.cf as { verifiedBotCategory?: string } | undefined;
  const traffic = classifyTraffic({
    userAgent: context.request.headers.get('user-agent'),
    verifiedBotCategory: cf?.verifiedBotCategory,
  });
  // Every deployment gets a fresh edge-cache namespace automatically.
  const cacheVersion = env?.CF_VERSION_METADATA?.id ?? 'dev';

  if (context.request.method !== 'GET') return next();

  // Preview deployments must be visible immediately — never serve or store HTML
  // in the edge cache.
  if (isPreviewMode(env, url.hostname)) {
    const r = await next();
    trackPageView(ae, { route: url.pathname, country, status: r.status, cacheHit: false, durationMs: Date.now() - start, traffic });
    if (!isWebSocketUpgrade(r)) r.headers.set('Cache-Control', 'no-store');
    return r;
  }

  // Bypass for private/dynamic routes
  if (CACHE_BYPASS_PATHS.some((p) => url.pathname === p || url.pathname.startsWith(`${p}/`))) {
    const r = await next();
    trackPageView(ae, { route: url.pathname, country, status: r.status, cacheHit: false, durationMs: Date.now() - start, traffic });
    return r;
  }

  // Static asset prefixes are served directly by [assets] binding; skip here
  if (url.pathname.startsWith('/_astro/') || url.pathname.startsWith('/favicon')) {
    return next();
  }

  // Cache API is only available at runtime in CF Workers
  // @ts-expect-error caches.default exists on Cloudflare Workers runtime
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  if (!cache) return next();

  // Cache key: URL-only + deployment version. Including all request headers causes
  // fragmentation and unpredictable hits (Cache API ignores most headers anyway).
  const versionedUrl = new URL(url.toString());
  versionedUrl.searchParams.set('__cv', cacheVersion);
  const cacheKey = new Request(versionedUrl.toString(), { method: 'GET' });
  const cached = await cache.match(cacheKey);
  // Defensive: never serve cached redirects or non-2xx responses.
  if (cached && cached.ok && cached.status >= 200 && cached.status < 300) {
    trackPageView(ae, { route: url.pathname, country, status: cached.status, cacheHit: true, durationMs: Date.now() - start, traffic });
    const headers = new Headers(cached.headers);
    headers.set('X-Cache', 'HIT');
    headers.set('Cache-Control', BROWSER_HTML_CACHE_CONTROL);
    return new Response(cached.body, { status: cached.status, headers });
  }

  const response = await next();

  // Only cache successful HTML responses
  const contentType = response.headers.get('content-type') ?? '';
  if (response.ok && response.status === 200 && contentType.includes('text/html')) {
    const cacheableResponse = response.clone();
    cacheableResponse.headers.set('Cache-Control', `public, max-age=${CACHE_TTL}, s-maxage=${CACHE_TTL}`);
    context.locals.runtime?.ctx?.waitUntil?.(cache.put(cacheKey, cacheableResponse));
    response.headers.set('X-Cache', 'MISS');
    response.headers.set('Cache-Control', BROWSER_HTML_CACHE_CONTROL);
  }

  trackPageView(ae, { route: url.pathname, country, status: response.status, cacheHit: false, durationMs: Date.now() - start, traffic });
  return response;
});

export const onRequest = sequence(
  previewMiddleware,
  canonicalHostMiddleware,
  geoMiddleware,
  securityHeadersMiddleware,
  cacheMiddleware,
);
