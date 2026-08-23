import { defineMiddleware } from 'astro:middleware';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const ALLOWED_DEV_ORIGINS = new Set([
  'http://localhost:3000',
  'http://127.0.0.1:3000',
]);
// Resolves to `<repo>/dist/client/index.html` at runtime. The middleware is
// compiled into `dist/server/chunks/*.mjs`, so we need three `..` segments
// to climb back to the dist root before entering the client directory.
const SPA_INDEX = fileURLToPath(new URL('../../../client/index.html', import.meta.url));

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
// Browsers set one of these (possibly with parameters such as `boundary=`)
// for HTML form submissions. A legitimate JSON API request will always
// use `application/json` (or a fetch-initiated request with no body,
// which the same-origin check covers).
const FORM_CONTENT_TYPE_PREFIXES = [
  'application/x-www-form-urlencoded',
  'multipart/form-data',
  'text/plain',
] as const;

function isFormLikeContentType(contentType: string): boolean {
  for (const prefix of FORM_CONTENT_TYPE_PREFIXES) {
    if (contentType.startsWith(prefix)) return true;
  }
  return false;
}

function applyCorsHeaders(response: Response, request: Request): Response {
  const origin = request.headers.get('origin');

  if (origin && ALLOWED_DEV_ORIGINS.has(origin)) {
    response.headers.set('Access-Control-Allow-Origin', origin);
    response.headers.set('Access-Control-Allow-Credentials', 'true');
    response.headers.set('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, PUT, OPTIONS');
    response.headers.set('Access-Control-Allow-Headers', 'Content-Type');
  }

  return response;
}

function handleCorsPreflight(request: Request): Response {
  return applyCorsHeaders(new Response(null, { status: 204 }), request);
}

function isSameOriginRequest(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  try {
    const originUrl = new URL(origin);
    return originUrl.origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

/**
 * Strict CSRF guard for unsafe methods.
 *
 * Replaces the over-aggressive Astro 7 default CSRF middleware (see
 * `astro.config.mjs`) with a permissive-but-safe equivalent:
 *
 *   - Same-origin requests (Origin header matches the request host) are
 *     always allowed. This covers the SPA frontend served from the same
 *     Astro origin and same-origin tooling.
 *   - Cross-origin requests with a Content-Type that is NOT a browser
 *     form submission (`application/json`, `text/xml`, etc.) are allowed.
 *     The SPA's `fetch` calls always send `application/json` and Node/Go
 *     clients rely on `Content-Type: application/json` as well.
 *   - Cross-origin requests with a form-like Content-Type
 *     (`application/x-www-form-urlencoded`, `multipart/form-data`,
 *     `text/plain`) are rejected with 403. These are the only payloads
 *     a browser can submit cross-origin without a CORS preflight, so
 *     rejecting them stops the classic CSRF attack vector.
 *
 * The primary CSRF defense for this app is the session cookie's
 * `SameSite=Lax` attribute, which keeps the browser from sending the
 * cookie on cross-origin submissions. This guard is defense-in-depth
 * for the case where a browser allows a form submission through despite
 * SameSite. Authorization (which actions a user can perform) is still
 * enforced by the per-route `getCurrentUser` and permission checks.
 */
function enforceCsrfGuard(request: Request): Response | null {
  if (SAFE_METHODS.has(request.method)) return null;

  const isSameOrigin = isSameOriginRequest(request);
  if (isSameOrigin) return null;

  const contentType = request.headers.get('content-type')?.toLowerCase() ?? '';
  if (!contentType) return null;
  if (!isFormLikeContentType(contentType)) return null;

  return new Response(
    `Cross-site ${request.method} form submissions are forbidden`,
    { status: 403 },
  );
}

export const onRequest = defineMiddleware(async (context, next) => {
  const request = context.request;
  const url = new URL(request.url);
  const isApiRequest = url.pathname.startsWith('/api');

  if (isApiRequest && request.method === 'OPTIONS') {
    return handleCorsPreflight(request);
  }

  if (isApiRequest) {
    const csrfResponse = enforceCsrfGuard(request);
    if (csrfResponse) return csrfResponse;
    return applyCorsHeaders(await next(), request);
  }

  if (request.method !== 'GET') {
    return new Response('Method Not Allowed', {
      status: 405,
      headers: { Allow: 'GET' },
    });
  }

  // The SPA uses HashRouter, so all client-side routes live after the '#'
  // fragment. For direct URL access (e.g. `/registro`), we need to redirect
  // to `/#/registro` so the SPA can read it. For the root path, we serve
  // the SPA directly (no redirect needed).
  if (url.pathname !== '/') {
    const target = new URL('/', request.url);
    target.hash = url.pathname + url.search;
    return Response.redirect(target.toString(), 302);
  }

  // Root path: serve the SPA's index.html.
  try {
    const html = await readFile(SPA_INDEX, 'utf-8');
    return new Response(html, {
      status: 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
  } catch {
    return new Response('SPA index.html not found', { status: 500 });
  }
});
