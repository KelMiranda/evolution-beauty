import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { queryMock, ensureDatabaseMock } = vi.hoisted(() => ({
  queryMock: vi.fn(),
  ensureDatabaseMock: vi.fn(),
}));
vi.mock('bcryptjs', () => ({
  default: {
    compare: vi.fn(),
    hash: vi.fn(),
  },
}));

vi.mock('../db', () => ({
  query: queryMock,
}));

vi.mock('../bootstrap', () => ({
  ensureDatabase: ensureDatabaseMock,
}));

import { createSession, resolveCookieSecure } from '../auth';

type CookieStore = {
  get(name: string): { value: string } | undefined;
  set(name: string, value: string, options?: Record<string, unknown>): void;
  delete(name: string, options?: Record<string, unknown>): void;
};

function makeCookies() {
  const store = new Map<string, { value: string; options?: Record<string, unknown> }>();
  const cookies: CookieStore = {
    get: (name) => store.get(name),
    set: (name, value, options) => {
      store.set(name, { value, options });
    },
    delete: (name, options) => {
      store.delete(name);
      void options;
    },
  };
  return { cookies, store };
}

describe('resolveCookieSecure', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    delete process.env.COOKIE_SECURE;
    delete process.env.NODE_ENV;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('defaults to secure when COOKIE_SECURE is unset and NODE_ENV is production', () => {
    expect(resolveCookieSecure({ COOKIE_SECURE: undefined, NODE_ENV: 'production' })).toBe(true);
  });

  it('defaults to secure when neither cookie nor node env are set', () => {
    expect(resolveCookieSecure({})).toBe(true);
  });

  it('defaults to secure in NODE_ENV=production even when COOKIE_SECURE is empty', () => {
    expect(resolveCookieSecure({ COOKIE_SECURE: '', NODE_ENV: 'production' })).toBe(true);
  });

  it('defaults to insecure when NODE_ENV=development and no explicit cookie flag', () => {
    expect(resolveCookieSecure({ NODE_ENV: 'development' })).toBe(false);
  });

  it('defaults to insecure in NODE_ENV=test', () => {
    expect(resolveCookieSecure({ NODE_ENV: 'test' })).toBe(false);
  });

  it('honors explicit COOKIE_SECURE=true in development', () => {
    expect(resolveCookieSecure({ COOKIE_SECURE: 'true', NODE_ENV: 'development' })).toBe(true);
  });

  it('honors explicit COOKIE_SECURE=false in production', () => {
    expect(resolveCookieSecure({ COOKIE_SECURE: 'false', NODE_ENV: 'production' })).toBe(false);
  });

  it('treats COOKIE_SECURE values case-insensitively for truthy', () => {
    expect(resolveCookieSecure({ COOKIE_SECURE: 'TRUE' })).toBe(true);
    expect(resolveCookieSecure({ COOKIE_SECURE: 'Yes' })).toBe(true);
    expect(resolveCookieSecure({ COOKIE_SECURE: '1' })).toBe(true);
  });

  it('treats COOKIE_SECURE values case-insensitively for falsy', () => {
    expect(resolveCookieSecure({ COOKIE_SECURE: 'FALSE' })).toBe(false);
    expect(resolveCookieSecure({ COOKIE_SECURE: 'No' })).toBe(false);
    expect(resolveCookieSecure({ COOKIE_SECURE: '0' })).toBe(false);
  });

  it('falls back to defaults when an unknown COOKIE_SECURE value is provided', () => {
    expect(resolveCookieSecure({ COOKIE_SECURE: 'maybe', NODE_ENV: 'production' })).toBe(true);
    expect(resolveCookieSecure({ COOKIE_SECURE: 'maybe', NODE_ENV: 'development' })).toBe(false);
  });
});

describe('createSession cookie options', () => {
  beforeEach(() => {
    queryMock.mockReset();
    ensureDatabaseMock.mockClear();
  });

  it('emits a Secure cookie in production by default', async () => {
    const original = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    delete process.env.COOKIE_SECURE;
    const { cookies, store } = makeCookies();
    queryMock.mockResolvedValue({ rows: [] });

    await createSession(42, cookies);

    expect(store.get('acoes_session')?.options).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
    });
    expect(store.get('acoes_session')?.options?.maxAge).toBe(7 * 24 * 60 * 60);
    if (original) process.env.NODE_ENV = original;
  });

  it('emits an insecure cookie when the operator explicitly opts in via COOKIE_SECURE=false', async () => {
    process.env.NODE_ENV = 'production';
    process.env.COOKIE_SECURE = 'false';
    const { cookies, store } = makeCookies();
    queryMock.mockResolvedValue({ rows: [] });

    await createSession(42, cookies);

    expect(store.get('acoes_session')?.options?.secure).toBe(false);
  });

  it('emits a Secure cookie even in development when COOKIE_SECURE is explicitly true', async () => {
    process.env.NODE_ENV = 'development';
    process.env.COOKIE_SECURE = 'true';
    const { cookies, store } = makeCookies();
    queryMock.mockResolvedValue({ rows: [] });

    await createSession(7, cookies);

    expect(store.get('acoes_session')?.options?.secure).toBe(true);
  });

  it('emits an insecure cookie in development when no opt-in is provided', async () => {
    process.env.NODE_ENV = 'development';
    delete process.env.COOKIE_SECURE;
    const { cookies, store } = makeCookies();
    queryMock.mockResolvedValue({ rows: [] });

    await createSession(7, cookies);

    expect(store.get('acoes_session')?.options?.secure).toBe(false);
  });
});
