import 'dotenv/config';

import { ensureDatabase, recreateDatabaseSchema } from '../src/lib/server/bootstrap.ts';
import { seed } from './seed.ts';
import { assertDestructiveDatabaseTarget } from './destructive-database-guard.ts';

async function bootstrapReset() {
  assertDestructiveDatabaseTarget('ALLOW_DATABASE_RESET');
  console.log('♻️  Resetting local database schema...');
  await recreateDatabaseSchema();

  console.log('🏗️  Recreating schema...');
  await ensureDatabase();

  console.log('🌱 Seeding application data...');
  await seed();

  console.log('✅ Bootstrap reset complete.');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  void bootstrapReset().catch((error) => {
    console.error('❌ Bootstrap reset failed:', error);
    process.exit(1);
  });
}
