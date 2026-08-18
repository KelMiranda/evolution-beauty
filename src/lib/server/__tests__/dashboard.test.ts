import { beforeEach, describe, expect, it, vi } from 'vitest';

const { queryMock } = vi.hoisted(() => ({ queryMock: vi.fn() }));

vi.mock('../db', () => ({ query: queryMock }));

import { getDashboardSummary } from '../dashboard';

describe('getDashboardSummary', () => {
  beforeEach(() => queryMock.mockReset());

  it('returns database aggregate counts with the documented card definitions', async () => {
    queryMock.mockResolvedValue({
      rows: [{
        total_participants: '34',
        recent_week_participants: '5',
        facilitator_participants: '5',
        active_courses: '4',
      }],
    });

    await expect(getDashboardSummary()).resolves.toEqual({
      totalParticipants: 34,
      recentWeekParticipants: 5,
      facilitatorParticipants: 5,
      activeCourses: 4,
    });

    const sql = queryMock.mock.calls[0]?.[0] as string;
    expect(sql).toContain('deleted_at IS NULL');
    expect(sql).toContain("INTERVAL '7 days'");
    expect(sql).toContain('created_at <= CURRENT_TIMESTAMP');
    expect(sql).toContain("LOWER(role_function) = LOWER('Facilitador')");
    expect(sql).toContain("estado IN ('published', 'enrolling', 'in_progress')");
  });
});
