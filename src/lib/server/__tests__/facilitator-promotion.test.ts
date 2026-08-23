import { describe, expect, it, vi } from 'vitest';

const { query } = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock('../db', () => ({ query, withTransaction: vi.fn() }));

import { listLegacyFacilitators } from '../users';

describe('legacy facilitator discovery', () => {
  it('returns only facilitator participants without a matching user account', async () => {
    query.mockResolvedValueOnce({ rows: [{ id: 12, full_name: 'Kelvin', email: 'kelvin@example.test', role_function: 'Facilitador', promoted_user_id: null }] });

    const rows = await listLegacyFacilitators();

    expect(rows).toHaveLength(1);
    expect(rows[0].promoted_user_id).toBeNull();
    expect(query.mock.calls[0][0]).toContain("LOWER(p.role_function) = 'facilitador'");
    expect(query.mock.calls[0][0]).toContain('u.id IS NULL');
  });
});
