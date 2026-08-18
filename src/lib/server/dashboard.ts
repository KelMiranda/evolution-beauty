import { query } from './db';

export interface DashboardSummary {
  totalParticipants: number;
  recentWeekParticipants: number;
  facilitatorParticipants: number;
  activeCourses: number;
}

interface DashboardSummaryRow {
  total_participants: string;
  recent_week_participants: string;
  facilitator_participants: string;
  active_courses: string;
}

export async function getDashboardSummary(): Promise<DashboardSummary> {
  const result = await query<DashboardSummaryRow>(
    `SELECT
      (SELECT COUNT(*) FROM participants WHERE deleted_at IS NULL)::text AS total_participants,
      (SELECT COUNT(*) FROM participants
        WHERE deleted_at IS NULL
          AND created_at >= CURRENT_TIMESTAMP - INTERVAL '7 days'
          AND created_at <= CURRENT_TIMESTAMP)::text AS recent_week_participants,
      (SELECT COUNT(*) FROM participants
        WHERE deleted_at IS NULL
          AND LOWER(role_function) = LOWER('Facilitador'))::text AS facilitator_participants,
      (SELECT COUNT(*) FROM courses
        WHERE estado IN ('published', 'enrolling', 'in_progress'))::text AS active_courses`,
  );

  const row = result.rows[0] ?? {
    total_participants: '0',
    recent_week_participants: '0',
    facilitator_participants: '0',
    active_courses: '0',
  };

  return {
    totalParticipants: Number(row.total_participants),
    recentWeekParticipants: Number(row.recent_week_participants),
    facilitatorParticipants: Number(row.facilitator_participants),
    activeCourses: Number(row.active_courses),
  };
}
