import { query } from './db';

export interface DashboardSummary {
  totalParticipants: number;
  recentWeekParticipants: number;
  facilitatorParticipants: number;
  activeCourses: number;
  genderCounts: { name: string; value: number }[];
  departmentCounts: { name: string; value: number }[];
  monthlyRegistrations: { mes: string; cantidad: number }[];
}

interface DashboardSummaryRow {
  total_participants: string;
  recent_week_participants: string;
  facilitator_participants: string;
  active_courses: string;
  gender_counts: { name: string; value: number }[] | null;
  department_counts: { name: string; value: number }[] | null;
  monthly_registrations: { mes: string; cantidad: number }[] | null;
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
         WHERE estado IN ('published', 'enrolling', 'in_progress'))::text AS active_courses,
        (SELECT COALESCE(json_agg(json_build_object('name', gender, 'value', amount) ORDER BY gender), '[]'::json)
           FROM (SELECT gender, COUNT(*)::int AS amount FROM participants
                 WHERE deleted_at IS NULL AND gender IS NOT NULL GROUP BY gender) genders) AS gender_counts,
       (SELECT COALESCE(json_agg(json_build_object('name', department, 'value', amount) ORDER BY department), '[]'::json)
          FROM (SELECT department, COUNT(*)::int AS amount FROM participants
                WHERE deleted_at IS NULL AND department IS NOT NULL AND TRIM(department) <> ''
                GROUP BY department) departments) AS department_counts,
       (SELECT json_agg(json_build_object('mes', month_name, 'cantidad', amount) ORDER BY month_number)
          FROM (SELECT month_number, TO_CHAR(TO_DATE(month_number::text, 'MM'), 'Mon') AS month_name,
                       COUNT(p.created_at)::int AS amount
                FROM generate_series(1, 12) AS months(month_number)
                LEFT JOIN participants p ON p.deleted_at IS NULL AND EXTRACT(MONTH FROM p.created_at) = month_number
                GROUP BY month_number) months) AS monthly_registrations`,
  );

  const row = result.rows[0] ?? {
    total_participants: '0',
    recent_week_participants: '0',
    facilitator_participants: '0',
    active_courses: '0',
    gender_counts: [],
    department_counts: [],
    monthly_registrations: [],
  };

  return {
    totalParticipants: Number(row.total_participants),
    recentWeekParticipants: Number(row.recent_week_participants),
    facilitatorParticipants: Number(row.facilitator_participants),
    activeCourses: Number(row.active_courses),
    genderCounts: row.gender_counts ?? [],
    departmentCounts: row.department_counts ?? [],
    monthlyRegistrations: row.monthly_registrations ?? [],
  };
}
