import type { APIRoute } from 'astro';
import { getCurrentUser } from '../../../lib/server/auth';
import { logError } from '../../../lib/server/logger';

export const GET: APIRoute = async ({ url, cookies }) => {
  const user = await getCurrentUser(cookies);
  if (!user) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
  const query = url.searchParams.get('q')?.trim() ?? '';
  if (!query) return new Response(JSON.stringify({ error: 'Address is required' }), { status: 400 });

  let response: Response;
  try {
    response = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&addressdetails=1&accept-language=es&q=${encodeURIComponent(query)}`, {
      headers: { 'Accept-Language': 'es', 'User-Agent': 'ACOES-Evolution-Beauty/1.0' },
      signal: AbortSignal.timeout(5_000),
    });
  } catch (error) {
    logError({ event: 'geocode.forward_upstream_failed', error, userId: user.id });
    return new Response(JSON.stringify({ error: 'Geocode lookup failed' }), { status: 502 });
  }
  if (!response.ok) return new Response(JSON.stringify({ error: 'Geocode lookup failed' }), { status: 502 });
  const results = await response.json() as Array<{ lat?: string; lon?: string; display_name?: string; address?: { state?: string; county?: string; city?: string; town?: string; village?: string; municipality?: string } }>;
  const match = results[0];
  if (!match?.lat || !match.lon) return new Response(JSON.stringify({ data: null }), { headers: { 'Content-Type': 'application/json' } });
  const address = match.address ?? {};
  return new Response(JSON.stringify({ data: {
    departamento: address.state ?? address.county ?? '',
    municipio: address.city ?? address.town ?? address.village ?? address.municipality ?? '',
    ubicacion: match.display_name ?? query,
    lat: Number(match.lat), lng: Number(match.lon),
  } satisfies GeocodeResult }), { headers: { 'Content-Type': 'application/json' } });
};

type GeocodeResult = { departamento: string; municipio: string; ubicacion: string; lat: number; lng: number };
