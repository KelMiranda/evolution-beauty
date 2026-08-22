import 'dotenv/config';

import { ensureDatabase } from '../src/lib/server/bootstrap.ts';
import { seed } from './seed.ts';

async function bootstrapReset() {
  console.log('🏗️  Creating schema...');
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
