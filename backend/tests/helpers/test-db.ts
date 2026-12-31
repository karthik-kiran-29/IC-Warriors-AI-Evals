import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { setEnvForTests, type AppEnv } from '../../src/config/env.js';
import { vaultService } from '../../src/modules/vault/vault.service.js';

let mongod: MongoMemoryServer | null = null;

export function makeTestEnv(mongoUri: string, overrides: Partial<AppEnv> = {}): AppEnv {
  return {
    NODE_ENV: 'test',
    PORT: 4000,
    MONGODB_URI: mongoUri,
    SESSION_SECRET: 'test-session-secret-at-least-16-chars',
    SESSION_TTL_MS: 24 * 60 * 60 * 1000,
    ANON_CSRF_TTL_MS: 30 * 60 * 1000,
    corsOrigins: ['http://localhost:5173', 'http://localhost:3000'],
    TARGET_PROVIDER: 'gemini',
    TARGET_MODEL: 'gemini-test-model',
    EVALUATOR_PROVIDER: 'groq',
    EVALUATOR_MODEL: 'groq-test-model',
    OPENROUTER_ENABLED: false,
    REQUEST_TIMEOUT_MS: 5000,
    MAX_RETRIES: 2,
    BASE_BACKOFF_MS: 10,
    JITTER_CAP_MS: 10,
    LEASE_DURATION_MS: 5000,
    HEARTBEAT_INTERVAL_MS: 1000,
    WORKER_POLL_MS: 50,
    CANCEL_WAIT_TIMEOUT_MS: 2000,
    PROVIDER_CONCURRENCY: 1,
    TPM_BUDGET: 100000,
    TPM_WINDOW_MS: 60000,
    EVALUATOR_MAX_INPUT_TOKENS: 2000,
    MAX_RESPONSE_BYTES: 512 * 1024,
    BODY_SIZE_LIMIT: '256kb',
    RATE_LIMIT_WINDOW_MS: 60000,
    RATE_LIMIT_MAX: 1000,
    DEMO_RATE_LIMIT_MAX: 100,
    LOG_LEVEL: 'silent',
    ...overrides,
  };
}

export async function startTestDatabase(): Promise<string> {
  if (!mongod) {
    mongod = await MongoMemoryServer.create();
  }
  const uri = mongod.getUri();
  setEnvForTests(makeTestEnv(uri));
  mongoose.set('strictQuery', true);
  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(uri);
  }
  await Promise.all(
    Object.values(mongoose.connection.models).map((m) => m.syncIndexes())
  );
  return uri;
}

export async function clearTestDatabase(): Promise<void> {
  vaultService.clearAll();
  const collections = mongoose.connection.collections;
  for (const key of Object.keys(collections)) {
    const col = collections[key];
    if (col) await col.deleteMany({});
  }
}

export async function stopTestDatabase(): Promise<void> {
  vaultService.clearAll();
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  if (mongod) {
    await mongod.stop();
    mongod = null;
  }
}
