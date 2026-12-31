import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import dotenv from 'dotenv';

const __envDir = path.dirname(fileURLToPath(import.meta.url));
const backendEnvPath = path.resolve(__envDir, '../../.env');
if (fs.existsSync(backendEnvPath)) {
  dotenv.config({ path: backendEnvPath });
} else {
  dotenv.config();
}

const providerEnum = z.enum(['gemini', 'groq', 'openrouter']);

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
  SESSION_SECRET: z.string().min(16, 'SESSION_SECRET must be at least 16 characters'),
  SESSION_TTL_MS: z.coerce.number().int().positive().default(24 * 60 * 60 * 1000),
  ANON_CSRF_TTL_MS: z.coerce.number().int().positive().default(30 * 60 * 1000),
  CORS_ORIGINS: z.string().optional().or(z.literal('')),
  DEMO_EMAIL: z.string().email().optional().or(z.literal('')),
  DEMO_PASSWORD: z.string().min(8).optional().or(z.literal('')),
  TARGET_PROVIDER: providerEnum,
  TARGET_MODEL: z.string().min(1, 'TARGET_MODEL is required'),
  EVALUATOR_PROVIDER: providerEnum,
  EVALUATOR_MODEL: z.string().min(1, 'EVALUATOR_MODEL is required'),
  OPENROUTER_ENABLED: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  GROQ_API_KEY: z.string().optional().or(z.literal('')),
  REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().default(20000),
  MAX_RETRIES: z.coerce.number().int().min(0).default(3),
  BASE_BACKOFF_MS: z.coerce.number().int().positive().default(500),
  JITTER_CAP_MS: z.coerce.number().int().min(0).default(500),
  LEASE_DURATION_MS: z.coerce.number().int().positive().default(60000),
  HEARTBEAT_INTERVAL_MS: z.coerce.number().int().positive().default(15000),
  WORKER_POLL_MS: z.coerce.number().int().positive().default(250),
  CANCEL_WAIT_TIMEOUT_MS: z.coerce.number().int().positive().default(10000),
  PROVIDER_CONCURRENCY: z.coerce.number().int().min(1).max(16).default(1),
  TPM_BUDGET: z.coerce.number().int().positive().default(60000),
  TPM_WINDOW_MS: z.coerce.number().int().positive().default(60000),
  EVALUATOR_MAX_INPUT_TOKENS: z.coerce.number().int().positive().default(4000),
  MAX_RESPONSE_BYTES: z.coerce.number().int().positive().default(1024 * 1024),
  BODY_SIZE_LIMIT: z.string().default('256kb'),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(120),
  DEMO_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(30),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
});

export type AppEnv = Omit<z.infer<typeof envSchema>, 'CORS_ORIGINS' | 'DEMO_EMAIL' | 'DEMO_PASSWORD' | 'GROQ_API_KEY'> & {
  corsOrigins: string[];
  DEMO_EMAIL?: string;
  DEMO_PASSWORD?: string;
  GROQ_API_KEY?: string;
};

export function parseEnv(raw: NodeJS.ProcessEnv = process.env): AppEnv {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `${i.path.join('.')}: ${i.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${issues}`);
  }

  const data = parsed.data;
  const rawCors = [
    ...(data.CORS_ORIGINS ? data.CORS_ORIGINS.split(',') : []),
    ...(raw.RENDER_EXTERNAL_URL ? [raw.RENDER_EXTERNAL_URL] : []),
  ]
    .map((s) => s.trim())
    .filter(Boolean);

  if (rawCors.length === 0 && data.NODE_ENV !== 'production') {
    throw new Error('Invalid environment configuration: CORS_ORIGINS must include at least one origin');
  }
  const corsOrigins = [...new Set(rawCors)];

  return {
    ...data,
    corsOrigins,
    DEMO_EMAIL: data.DEMO_EMAIL && data.DEMO_EMAIL.length > 0 ? data.DEMO_EMAIL : undefined,
    DEMO_PASSWORD:
      data.DEMO_PASSWORD && data.DEMO_PASSWORD.length > 0 ? data.DEMO_PASSWORD : undefined,
    GROQ_API_KEY:
      data.GROQ_API_KEY && data.GROQ_API_KEY.trim().length > 0
        ? data.GROQ_API_KEY.trim()
        : undefined,
  };
}

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (!cachedEnv) {
    cachedEnv = parseEnv(process.env);
  }
  return cachedEnv;
}

export function setEnvForTests(env: AppEnv): void {
  cachedEnv = env;
}

export function resetEnvCache(): void {
  cachedEnv = null;
}
