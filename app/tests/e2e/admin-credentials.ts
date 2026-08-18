interface AdminCredentials {
  email: string;
  password: string;
}

export function getAdminCredentials(): AdminCredentials {
  const email = process.env.E2E_ADMIN_EMAIL ?? process.env.INITIAL_ADMIN_EMAIL;
  const password = process.env.E2E_ADMIN_PASSWORD ?? process.env.INITIAL_ADMIN_PASSWORD;

  if (!email || !password) {
    throw new Error(
      'Admin E2E credentials are required. Set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD (or INITIAL_ADMIN_EMAIL and INITIAL_ADMIN_PASSWORD).',
    );
  }

  return { email, password };
}
