import { connectDatabase, disconnectDatabase, syncAllIndexes } from './config/database.js';
import { getEnv } from './config/env.js';
import { getLogger } from './config/logger.js';
import { createApp } from './app.js';
import { runStartupRecovery } from './modules/jobs/recovery.js';
import { defaultScanWorker } from './modules/jobs/worker.js';
import { runAllSeeds } from './modules/assistants/demo.seed.js';

async function main() {
  const env = getEnv();
  const logger = getLogger();

  await connectDatabase(env.MONGODB_URI);
  await syncAllIndexes();
  await runAllSeeds();
  await runStartupRecovery();
  defaultScanWorker.start();

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    logger.info(
      { port: env.PORT, env: env.NODE_ENV },
      'BreakPoint AI backend listening (single-instance mode)'
    );
  });

  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'Shutting down gracefully');
    await defaultScanWorker.stop();
    server.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  getLogger().fatal({ err }, 'Failed to start server');
  process.exit(1);
});
