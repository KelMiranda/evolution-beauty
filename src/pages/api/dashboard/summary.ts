import type { APIRoute } from 'astro';

import { getCurrentUser } from '../../../lib/server/auth';
import { ensureDatabase } from '../../../lib/server/bootstrap';
import { getDashboardSummary } from '../../../lib/server/dashboard';
import { canViewDashboard } from '../../../lib/server/permissions';
import { logError } from '../../../lib/server/logger';

export const GET: APIRoute = async ({ cookies }) => {
  await ensureDatabase();

  const user = await getCurrentUser(cookies);
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  if (!canViewDashboard(user)) return Response.json({ error: 'Forbidden' }, { status: 403 });

  try {
    return Response.json({ summary: await getDashboardSummary() });
  } catch (error) {
    logError({ event: 'dashboard.summary_failed', error, userId: user.id });
    return Response.json({ error: 'Dashboard summary unavailable' }, { status: 500 });
  }
};
