import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';

import { ensureDatabase } from './bootstrap';
import { query } from './db';
import { normalizeRole, RoleCoercionError, type CanonicalRole } from './permissions';

const COOKIE_NAME = 'acoes_session';
const SESSION_DAYS = 7;

type CookieStore = {
  get(name: string): { value: string } | undefined;
  set(name: string, value: string, options?: Record<string, unknown>): void;
  delete(name: string, options?: Record<string, unknown>): void;
};

export type AuthUser = {
  id: number;
  email: string;
  full_name: string;
  role: CanonicalRole;
  active: boolean;
};

const COOKIE_SECURE_TRUTHY = new Set(['1', 'true', 'yes', 'on']);
const COOKIE_SECURE_FALSY = new Set(['0', 'false', 'no', 'off']);

/**
 * Resolve the runtime `Secure` flag for the session cookie.
 *
 * The Astro backend is shipped as a Node standalone server that fronts
 * HTTPS on every production-grade host. The session cookie MUST always
 * be marked `Secure` so browsers refuse to send it back over plaintext
 * HTTP. We only relax this when the operator explicitly opts in via
 * `COOKIE_SECURE=false` (e.g. local Docker over `http://localhost`).
 *
 * Consent precedence:
 *   1. Explicit `COOKIE_SECURE` value (true/false) — always wins.
 *   2. `NODE_ENV=development` — only when the operator has not opted
 *      out, default to insecure so `npm run dev` keeps working.
 *   3. Everywhere else — secure by default.
 *
 * The function is exported so the test suite can pin the resolution
 * against a fresh `process.env` snapshot.
 */
export function resolveCookieSecure(env: NodeJS.ProcessEnv = process.env): boolean {
  const raw = env.COOKIE_SECURE;
  if (typeof raw === 'string' && raw.trim().length > 0) {
    const normalized = raw.trim().toLowerCase();
    if (COOKIE_SECURE_TRUTHY.has(normalized)) return true;
    if (COOKIE_SECURE_FALSY.has(normalized)) return false;
  }

  const nodeEnv = env.NODE_ENV?.toLowerCase();
  if (nodeEnv === 'development' || nodeEnv === 'test') return false;

  return true;
}

function canonicalRoleOrNull(role: string): CanonicalRole | null {
  try {
    return normalizeRole(role);
  } catch (error) {
    if (error instanceof RoleCoercionError) {
      console.warn(`[role-drift] User role '${error.originalRole}' is not canonical.`);
      return null;
    }
    throw error;
  }
}

function hashToken(token: string) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function cookieOptions() {
  return {
    httpOnly: true,
    secure: resolveCookieSecure(),
    sameSite: 'lax' as const,
    path: '/',
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  };
}

export async function loginUser(email: string, password: string) {
  await ensureDatabase();

  const result = await query<AuthUser & { password_hash: string }>(
    `SELECT id, email, full_name, role, active, password_hash
     FROM users
     WHERE lower(email) = lower($1)
     LIMIT 1`,
    [email],
  );

  const user = result.rows[0];

  if (!user || !user.active) return null;

  const valid = await bcrypt.compare(password, user.password_hash);
  if (!valid) return null;

  const role = canonicalRoleOrNull(user.role);
  if (!role) return null;

  return {
    id: user.id,
    email: user.email,
    full_name: user.full_name,
    role,
    active: user.active,
  } satisfies AuthUser;
}

export async function createSession(userId: number, cookies: CookieStore) {
  await ensureDatabase();

  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);

  await query(
    `INSERT INTO sessions (user_id, token_hash, expires_at)
     VALUES ($1, $2, $3)`,
    [userId, tokenHash, expiresAt.toISOString()],
  );

  cookies.set(COOKIE_NAME, token, cookieOptions());
}

export async function getCurrentUser(cookies: CookieStore): Promise<AuthUser | null> {
  await ensureDatabase();

  const session = cookies.get(COOKIE_NAME);
  if (!session?.value) return null;

  const tokenHash = hashToken(session.value);
  const result = await query<AuthUser>(
    `SELECT u.id, u.email, u.full_name, u.role, u.active
     FROM sessions s
     INNER JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1
       AND s.revoked_at IS NULL
       AND s.expires_at > NOW()
       AND u.active = TRUE
     LIMIT 1`,
    [tokenHash],
  );

  const row = result.rows[0];
  if (!row) return null;

  const role = canonicalRoleOrNull(row.role);
  if (!role) return null;

  return {
    ...row,
    role,
  } satisfies AuthUser;
}

export async function logoutUser(cookies: CookieStore) {
  await ensureDatabase();

  const session = cookies.get(COOKIE_NAME);
  if (session?.value) {
    await query(
      `UPDATE sessions SET revoked_at = NOW() WHERE token_hash = $1`,
      [hashToken(session.value)],
    );
  }

  cookies.delete(COOKIE_NAME, { path: '/' });
}

export function requireRole(user: AuthUser | null, allowed: CanonicalRole[]) {
  return Boolean(user && allowed.includes(user.role));
}
