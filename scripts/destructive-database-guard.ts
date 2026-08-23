const LOCAL_DATABASE_HOSTS = new Set(['localhost', '127.0.0.1', '::1', 'db']);
const LOCAL_DATABASE_NAMES = new Set(['acoes_local', 'acoes_test']);

export function assertDestructiveDatabaseTarget(optInVariable: string): URL {
  if (process.env[optInVariable] !== '1') {
    throw new Error(`${optInVariable}=1 is required for this destructive operation`);
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is required');

  let target: URL;
  try {
    target = new URL(databaseUrl);
  } catch {
    throw new Error('DATABASE_URL must be a valid PostgreSQL URL');
  }

  const databaseName = decodeURIComponent(target.pathname.replace(/^\//, ''));
  if (!LOCAL_DATABASE_HOSTS.has(target.hostname) || !LOCAL_DATABASE_NAMES.has(databaseName)) {
    throw new Error(`Refusing destructive operation against ${target.hostname}/${databaseName}`);
  }

  return target;
}
