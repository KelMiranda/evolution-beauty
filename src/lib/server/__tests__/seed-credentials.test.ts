import { describe, expect, it } from 'vitest';

import { getRequiredAdminCredentials } from '../../../../scripts/seed-credentials.ts';

describe('getRequiredAdminCredentials', () => {
  it('fails closed when either credential is missing', () => {
    expect(() => getRequiredAdminCredentials({ INITIAL_ADMIN_PASSWORD: 'secret' })).toThrow(
      'INITIAL_ADMIN_EMAIL is required'
    );
    expect(() => getRequiredAdminCredentials({ INITIAL_ADMIN_EMAIL: 'admin@example.com' })).toThrow(
      'INITIAL_ADMIN_PASSWORD is required'
    );
  });

  it('returns configured credentials without logging them', () => {
    const credentials = getRequiredAdminCredentials({
      INITIAL_ADMIN_EMAIL: ' admin@example.com ',
      INITIAL_ADMIN_PASSWORD: 'secret-password',
    });

    expect(credentials).toEqual({ email: 'admin@example.com', password: 'secret-password' });
  });
});
