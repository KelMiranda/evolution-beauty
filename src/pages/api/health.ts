import type { APIRoute } from 'astro';
import { ensureDatabase } from '../../lib/server/bootstrap';

let checked = false;

export const GET: APIRoute = async () => {
  let ready = false;
  try {
    if (!checked) {
      await ensureDatabase();
      checked = true;
    }
    ready = true;
  } catch {
    ready = false;
  }
  const status = ready ? 200 : 503;
  return new Response(JSON.stringify({ ok: true, ready }), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
};
