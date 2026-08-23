import type { APIRoute } from 'astro';
import { getCurrentUser } from '../../lib/server/auth';
import { ensureDatabase } from '../../lib/server/bootstrap';
import { canManageCourses } from '../../lib/server/permissions';
import { listUsers, listLegacyFacilitators, promoteParticipantToFacilitatorUser } from '../../lib/server/users';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

export const GET: APIRoute = async ({ cookies }) => {
  await ensureDatabase();
  const actor = await getCurrentUser(cookies);
  if (!actor) return json({ error: 'Unauthorized' }, 401);
  if (!canManageCourses(actor)) return json({ error: 'Forbidden' }, 403);
  return json({ data: (await listUsers()).filter(user => user.role === 'facilitador' && user.active), legacy: await listLegacyFacilitators() });
};

export const POST: APIRoute = async ({ request, cookies }) => {
  await ensureDatabase();
  const actor = await getCurrentUser(cookies);
  if (!actor) return json({ error: 'Unauthorized' }, 401);
  if (!canManageCourses(actor)) return json({ error: 'Forbidden' }, 403);
  let body: unknown;
  try { body = await request.json(); } catch { return json({ error: 'Invalid JSON body' }, 400); }
  const rawParticipantId = (body as { participantId?: unknown })?.participantId;
  const participantId = typeof rawParticipantId === 'number' ? rawParticipantId : Number(rawParticipantId);
  if (!Number.isInteger(participantId) || participantId <= 0) return json({ error: 'participantId must be a positive integer' }, 400);
  try { return json({ data: await promoteParticipantToFacilitatorUser(participantId, actor.id) }, 201); }
  catch (error) { return json({ error: error instanceof Error ? error.message : 'Unable to promote facilitator' }, 400); }
};
