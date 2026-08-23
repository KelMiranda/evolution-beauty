export interface SeedAdminCredentials {
  email: string;
  password: string;
}

export function getRequiredAdminCredentials(env: NodeJS.ProcessEnv): SeedAdminCredentials {
  const email = env.INITIAL_ADMIN_EMAIL?.trim();
  const password = env.INITIAL_ADMIN_PASSWORD;

  if (!email) {
    throw new Error('INITIAL_ADMIN_EMAIL is required to seed the admin user');
  }

  if (!password) {
    throw new Error('INITIAL_ADMIN_PASSWORD is required to seed the admin user');
  }

  return { email, password };
}
