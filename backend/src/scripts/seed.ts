import { connectDatabase, disconnectDatabase, syncAllIndexes } from '../config/database.js';
import { getEnv } from '../config/env.js';
import { getLogger } from '../config/logger.js';
import { runAllSeeds } from '../modules/assistants/demo.seed.js';

async function main() {
  const env = getEnv();
  await connectDatabase(env.MONGODB_URI);
  await syncAllIndexes();
  await runAllSeeds();
  getLogger().info('Idempotent seed completed');
  await disconnectDatabase();
}

main().catch((err) => {
  getLogger().fatal({ err }, 'Seed failed');
  process.exit(1);
});
