import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ txQuery: vi.fn() }));

vi.mock('../db', () => ({
  query: vi.fn(),
  withTransaction: vi.fn(async (callback) => callback({ query: mocks.txQuery })),
}));
vi.mock('../audit', () => ({ recordAuditEvent: vi.fn() }));
vi.mock('../notifications', () => ({ createNotification: vi.fn(), notificationKinds: { facilitatorPending: 'facilitator_pending' } }));
vi.mock('../courses', () => ({ getCourseById: vi.fn() }));

import { ParticipantPromotionEligibilityError, updateParticipant } from '../participants';

describe('participant facilitator eligibility', () => {
  beforeEach(() => vi.clearAllMocks());

  it('rejects promotion through ordinary editing when no certificate exists', async () => {
    mocks.txQuery
      .mockResolvedValueOnce({ rows: [{ id: 7, role_function: 'Participante' }] })
      .mockResolvedValueOnce({ rows: [{ eligible: false }] });

    await expect(updateParticipant(7, { roleFunction: 'Facilitador' }, 1))
      .rejects.toBeInstanceOf(ParticipantPromotionEligibilityError);
    expect(mocks.txQuery).toHaveBeenCalledTimes(2);
  });
});
