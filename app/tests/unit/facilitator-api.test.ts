import { describe, expect, it } from 'vitest';
import { normalizeLegacyFacilitator } from '@/services/api';

describe('legacy facilitator API boundary', () => {
  it('normalizes participant ids before promotion payloads use them', () => {
    const facilitator = normalizeLegacyFacilitator({
      id: '1' as unknown as number,
      full_name: 'Kelvin Miranda',
      email: 'kelvin@example.test',
    });

    expect(facilitator.id).toBe(1);
    expect(Number.isInteger(facilitator.id)).toBe(true);
  });
});
