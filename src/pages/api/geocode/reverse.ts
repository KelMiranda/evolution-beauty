import type { APIRoute } from 'astro';
import { getCurrentUser } from '../../../lib/server/auth';
import { logError, logWarning } from '../../../lib/server/logger';

const CACHE_TTL_MS = 60 * 60 * 1000;
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX = 20;
const cache = new Map<string, { expiresAt: number; body: string }>();
const requestsByUser = new Map<number, number[]>();

function jsonError(error: string, status: number, headers: HeadersInit = {}) {
  return new Response(JSON.stringify({ error }), { status, headers: { 'Content-Type': 'application/json', ...headers } });
}

export const GET: APIRoute = async ({ url, cookies }) => {
  const user = await getCurrentUser(cookies);
  if (!user) return jsonError('Unauthorized', 401);

  const now = Date.now();
  const recentRequests = (requestsByUser.get(user.id) ?? []).filter(timestamp => now - timestamp < RATE_LIMIT_WINDOW_MS);
  if (recentRequests.length >= RATE_LIMIT_MAX) {
    logWarning('geocode.rate_limit_exceeded', { userId: user.id, requestCount: recentRequests.length });
    return jsonError('Too many requests', 429, { 'Retry-After': '60' });
  }
  recentRequests.push(now);
  requestsByUser.set(user.id, recentRequests);

  const lat = Number(url.searchParams.get('lat'));
  const lng = Number(url.searchParams.get('lng'));

  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) return jsonError('Invalid coordinates', 400);

  const cacheKey = `${lat.toFixed(5)},${lng.toFixed(5)}`;
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > now) return new Response(cached.body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, max-age=3600' } });

  let response: Response;
  try {
    response = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(String(lat))}&lon=${encodeURIComponent(String(lng))}&addressdetails=1&accept-language=es`,
      {
        headers: { 'Accept-Language': 'es', 'User-Agent': 'ACOES-Evolution-Beauty/1.0' },
        signal: AbortSignal.timeout(5_000),
      },
    );
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
    logError({ event: timedOut ? 'geocode.upstream_timeout' : 'geocode.upstream_request_failed', error, userId: user.id });
    return jsonError(timedOut ? 'Geocode lookup timed out' : 'Geocode lookup failed', timedOut ? 504 : 502);
  }

  if (!response.ok) {
    logError({ event: 'geocode.upstream_failed', userId: user.id, upstreamStatus: response.status });
    return jsonError('Geocode lookup failed', 502);
  }

  let data: {
    address?: {
      state?: string;
      county?: string;
      city?: string;
      town?: string;
      village?: string;
      municipality?: string;
    };
    display_name?: string;
  };

  try {
    data = await response.json() as typeof data;
  } catch (error) {
    logError({ event: 'geocode.upstream_invalid_response', error, userId: user.id, upstreamStatus: response.status });
    return jsonError('Geocode lookup failed', 502);
  }

  const departamento = data.address?.state ?? data.address?.county ?? '';
  const municipio = data.address?.city ?? data.address?.town ?? data.address?.village ?? data.address?.municipality ?? '';
  const ubicacion = data.display_name ?? `${municipio}, ${departamento}`;

  const body = JSON.stringify({ data: { departamento, municipio, ubicacion } });
  cache.set(cacheKey, { expiresAt: now + CACHE_TTL_MS, body });
  return new Response(body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, max-age=3600' } });
};
