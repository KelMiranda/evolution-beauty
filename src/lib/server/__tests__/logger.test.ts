import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { fetchMock, consoleErrorMock, consoleWarnMock } = vi.hoisted(() => ({
  fetchMock: vi.fn(),
  consoleErrorMock: vi.fn(),
  consoleWarnMock: vi.fn(),
}));

globalThis.fetch = fetchMock as unknown as typeof fetch;
console.error = consoleErrorMock;
console.warn = consoleWarnMock;

import {
  __buildErrorPayloadForTests,
  __setErrorReportingConfigForTests,
  getErrorReportingConfig,
  logError,
  logWarning,
} from '../logger';

describe('logger — payloads', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    consoleErrorMock.mockReset();
    consoleWarnMock.mockReset();
    __setErrorReportingConfigForTests(null);
    delete process.env.ERROR_WEBHOOK_URL;
    delete process.env.ERROR_WEBHOOK_TIMEOUT_MS;
    delete process.env.ERROR_WEBHOOK_INCLUDE_STACK;
  });

  afterEach(() => {
    __setErrorReportingConfigForTests(null);
  });

  it('emits a structured JSON error line and includes the timestamp', () => {
    logError({ event: 'test.event', userId: 1 });

    expect(consoleErrorMock).toHaveBeenCalledTimes(1);
    const line = consoleErrorMock.mock.calls[0]?.[0] as string;
    const payload = JSON.parse(line) as Record<string, unknown>;
    expect(payload.level).toBe('error');
    expect(payload.event).toBe('test.event');
    expect(payload.userId).toBe(1);
    expect(typeof payload.timestamp).toBe('string');
  });

  it('redacts common secret/PII fields from the persisted payload', () => {
    logError({
      event: 'pii.attempt',
      password: 'hunter2',
      token: 'tok_abc',
      email: 'someone@example.com',
      nested: { cookie: 'acoes_session=abc' },
    });

    const line = consoleErrorMock.mock.calls[0]?.[0] as string;
    expect(line).not.toContain('hunter2');
    expect(line).not.toContain('tok_abc');
    expect(line).not.toContain('someone@example.com');
    expect(line).not.toContain('acoes_session=abc');
    expect(line).toContain('[REDACTED]');
  });

  it('serializes an Error instance with name, message, and optional cause', () => {
    const cause = new Error('downstream');
    logError({ event: 'oops', error: new Error('boom', { cause }) });

    const line = consoleErrorMock.mock.calls[0]?.[0] as string;
    const payload = JSON.parse(line) as { error: { name: string; message: string; cause?: { message: string } } };
    expect(payload.error.name).toBe('Error');
    expect(payload.error.message).toBe('boom');
    expect(payload.error.cause?.message).toBe('downstream');
  });

  it('does not include the stack by default (avoid leaking source code)', () => {
    logError({ event: 'no-stack', error: new Error('boom') });
    const line = consoleErrorMock.mock.calls[0]?.[0] as string;
    expect(line).not.toContain('at ');
  });

  it('omits error keys when no error is provided', () => {
    logError({ event: 'no-error' });
    const line = consoleErrorMock.mock.calls[0]?.[0] as string;
    const payload = JSON.parse(line) as { error?: unknown };
    expect(payload.error).toBeUndefined();
  });

  it('logs warning with structured shape and redacts secrets', () => {
    logWarning('queue.warning', { queue: 'pending', password: 'hunter2' });

    const line = consoleWarnMock.mock.calls[0]?.[0] as string;
    expect(line).not.toContain('hunter2');
    const payload = JSON.parse(line) as Record<string, unknown>;
    expect(payload.level).toBe('warn');
    expect(payload.event).toBe('queue.warning');
    expect(payload.queue).toBe('pending');
  });
});

describe('logger — error reporting hook', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockResolvedValue(new Response('ok', { status: 200 }));
    consoleErrorMock.mockReset();
    consoleWarnMock.mockReset();
    __setErrorReportingConfigForTests(null);
  });

  afterEach(() => {
    __setErrorReportingConfigForTests(null);
  });

  it('does not call fetch when no webhook is configured', () => {
    logError({ event: 'no-hook' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends a JSON POST to the configured webhook', async () => {
    __setErrorReportingConfigForTests({ webhookUrl: 'https://alert.example.com/hook', timeoutMs: 1_000 });
    logError({ event: 'database.bootstrap_failed', error: new Error('boom') });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://alert.example.com/hook');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toMatchObject({ level: 'error', event: 'database.bootstrap_failed' });
  });

  it('does not crash the request when the webhook fetch fails', async () => {
    fetchMock.mockRejectedValue(new Error('ECONNRESET'));
    __setErrorReportingConfigForTests({ webhookUrl: 'https://alert.example.com/hook', timeoutMs: 1_000 });

    expect(() => logError({ event: 'crash' })).not.toThrow();
    // Allow the fire-and-forget fetch to resolve.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(consoleWarnMock).toHaveBeenCalled();
  });

  it('does not include the stack by default in the webhook payload', async () => {
    __setErrorReportingConfigForTests({ webhookUrl: 'https://alert.example.com/hook', timeoutMs: 1_000 });
    logError({ event: 'no-stack-hook', error: new Error('boom') });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as { error: { stack?: string } };
    expect(body.error.stack).toBeUndefined();
  });

  it('includes the stack when ERROR_WEBHOOK_INCLUDE_STACK is true', async () => {
    __setErrorReportingConfigForTests({ webhookUrl: 'https://alert.example.com/hook', timeoutMs: 1_000, includeStack: true });
    logError({ event: 'with-stack', error: new Error('boom') });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as { error: { stack?: string } };
    expect(body.error.stack).toBeDefined();
  });

  it('falls back to the default timeout when an invalid value is provided', () => {
    process.env.ERROR_WEBHOOK_URL = 'https://alert.example.com/hook';
    process.env.ERROR_WEBHOOK_TIMEOUT_MS = 'not-a-number';
    __setErrorReportingConfigForTests(null);
    const config = getErrorReportingConfig();
    expect(config.timeoutMs).toBe(2_000);
    delete process.env.ERROR_WEBHOOK_URL;
    delete process.env.ERROR_WEBHOOK_TIMEOUT_MS;
  });

  it('returns an empty config when the webhook URL is unset', () => {
    __setErrorReportingConfigForTests(null);
    const config = getErrorReportingConfig();
    expect(config.webhookUrl).toBeUndefined();
  });
});

describe('logger — internal test helper', () => {
  beforeEach(() => {
    __setErrorReportingConfigForTests(null);
  });

  it('exposes a payload builder for tests that asserts redaction', () => {
    const payload = __buildErrorPayloadForTests({
      event: 'private.event',
      password: 'value',
      nested: { api_key: 'k' },
    }) as Record<string, unknown>;
    expect(payload.password).toBe('[REDACTED]');
    expect((payload.nested as { api_key: string }).api_key).toBe('[REDACTED]');
  });
});
