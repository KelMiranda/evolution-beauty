interface ErrorDetails {
  event: string;
  error?: unknown;
  [key: string]: unknown;
}

interface ErrorReportingConfig {
  webhookUrl?: string;
  timeoutMs?: number;
  headers?: Record<string, string>;
  // When true, the alerting payload includes the stack trace. Defaults to
  // false to avoid leaking source code or internal paths to third-party
  // alerting services.
  includeStack?: boolean;
  // Fields to redact from the resolved payload before sending. The
  // comparison is by key name (case-sensitive); nested values are walked
  // recursively. Defaults to a safe list that covers the common
  // session/db/secret identifiers we log.
  redactKeys?: string[];
}

const DEFAULT_TIMEOUT_MS = 2_000;
const DEFAULT_REDACT_KEYS = [
  'password',
  'password_hash',
  'token',
  'session',
  'cookie',
  'authorization',
  'secret',
  'api_key',
  'apikey',
  'database_url',
  'turnstile_token',
  'cf-connecting-ip',
  'x-forwarded-for',
  'ip',
  'email',
  'phone',
  'document_number',
  'full_name',
];

const REDACTED = '[REDACTED]';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function serializeError(error: unknown, includeStack: boolean) {
  if (error instanceof Error) {
    const base: Record<string, unknown> = {
      name: error.name,
      message: error.message,
    };
    if (includeStack) base.stack = error.stack;
    // `error.cause` is set via the constructor option in ES2022 and is
    // not always enumerable. Read it explicitly so we never silently
    // drop nested cause chains.
    const cause = (error as Error & { cause?: unknown }).cause;
    if (cause !== undefined) base.cause = serializeError(cause, includeStack);
    return base;
  }
  return { message: String(error) };
}

function redactValue(value: unknown, redactKeys: ReadonlySet<string>): unknown {
  if (!isPlainObject(value)) return value;
  const result: Record<string, unknown> = {};
  for (const [key, raw] of Object.entries(value)) {
    if (redactKeys.has(key)) {
      result[key] = REDACTED;
      continue;
    }
    if (isPlainObject(raw) || Array.isArray(raw)) {
      result[key] = redactValue(raw, redactKeys) as unknown;
    } else {
      result[key] = raw;
    }
  }
  return result;
}

function resolveErrorReportingConfig(env: NodeJS.ProcessEnv = process.env): ErrorReportingConfig {
  const webhookUrl = env.ERROR_WEBHOOK_URL?.trim();
  if (!webhookUrl) return {};

  const timeoutRaw = Number.parseInt(env.ERROR_WEBHOOK_TIMEOUT_MS ?? '', 10);
  const timeoutMs = Number.isFinite(timeoutRaw) && timeoutRaw > 0 ? timeoutRaw : DEFAULT_TIMEOUT_MS;

  return {
    webhookUrl,
    timeoutMs,
    includeStack: env.ERROR_WEBHOOK_INCLUDE_STACK === 'true',
  };
}

let cachedConfig: ErrorReportingConfig | null = null;

/**
 * Resolve the configured error-reporting hook once per process. The first
 * call reads `process.env` and caches the result; subsequent calls reuse
 * the cached config so behavior is consistent across the lifetime of a
 * session.
 */
export function getErrorReportingConfig(env: NodeJS.ProcessEnv = process.env): ErrorReportingConfig {
  if (cachedConfig) return cachedConfig;
  cachedConfig = resolveErrorReportingConfig(env);
  return cachedConfig;
}

/**
 * Override the cached error-reporting config. Used by the test suite
 * to inject a deterministic hook without mutating the global env.
 */
export function __setErrorReportingConfigForTests(config: ErrorReportingConfig | null): void {
  cachedConfig = config;
}

async function sendAlert(payload: Record<string, unknown>, config: Required<Pick<ErrorReportingConfig, 'webhookUrl' | 'timeoutMs'>> & ErrorReportingConfig): Promise<void> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.timeoutMs);
  try {
    await fetch(config.webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(config.headers ?? {}),
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch (error) {
    // The webhook MUST NOT crash the request. Surface the failure on
    // stdout so the operator can see it in the centralized log stream
    // but resume normal execution.
    console.warn(JSON.stringify({
      level: 'warn',
      event: 'error_reporting.webhook_failed',
      timestamp: new Date().toISOString(),
      error: error instanceof Error ? { name: error.name, message: error.message } : { message: String(error) },
    }));
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Emit a structured error log line. When an error-reporting webhook is
 * configured (via `ERROR_WEBHOOK_URL`), the same payload is also delivered
 * to the webhook in a fire-and-forget fashion with a hard timeout.
 */
export function logError({ event, error, ...details }: ErrorDetails): void {
  const reportingConfig = getErrorReportingConfig();
  const includeStack = reportingConfig.includeStack === true;
  const redactKeys = new Set(DEFAULT_REDACT_KEYS);

  const safeDetails = redactValue(details, redactKeys) as Record<string, unknown>;

  const payload = {
    level: 'error',
    event,
    timestamp: new Date().toISOString(),
    ...safeDetails,
    ...(error === undefined ? {} : { error: serializeError(error, includeStack) }),
  };

  console.error(JSON.stringify(payload));

  if (reportingConfig.webhookUrl) {
    void sendAlert(payload, {
      webhookUrl: reportingConfig.webhookUrl,
      timeoutMs: reportingConfig.timeoutMs ?? DEFAULT_TIMEOUT_MS,
      headers: reportingConfig.headers,
      includeStack: reportingConfig.includeStack,
    });
  }
}

export function logWarning(event: string, details: Record<string, unknown> = {}): void {
  const redactKeys = new Set(DEFAULT_REDACT_KEYS);
  const safeDetails = redactValue(details, redactKeys) as Record<string, unknown>;
  console.warn(JSON.stringify({
    level: 'warn',
    event,
    timestamp: new Date().toISOString(),
    ...safeDetails,
  }));
}

/**
 * Internal helper exported for the test suite. Builds the same payload
 * that `logError` writes to the console/webhook so we can assert
 * redaction and structure without standing up a fetch mock.
 */
export function __buildErrorPayloadForTests({ event, error, ...details }: ErrorDetails): Record<string, unknown> {
  const reportingConfig = getErrorReportingConfig();
  const includeStack = reportingConfig.includeStack === true;
  const redactKeys = new Set(DEFAULT_REDACT_KEYS);
  const safeDetails = redactValue(details, redactKeys) as Record<string, unknown>;
  return {
    level: 'error',
    event,
    timestamp: new Date().toISOString(),
    ...safeDetails,
    ...(error === undefined ? {} : { error: serializeError(error, includeStack) }),
  };
}
