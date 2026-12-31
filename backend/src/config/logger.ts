import pino from 'pino';
import { getEnv } from './env.js';

const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-csrf-token"]',
  'res.headers["set-cookie"]',
  '*.apiKey',
  '*.geminiKey',
  '*.groqKey',
  '*.openrouterKey',
  '*.connectorToken',
  '*.token',
  '*.password',
  '*.passwordHash',
  '*.authorization',
  '*.secret',
  'apiKey',
  'token',
  'password',
  'passwordHash',
];

let cachedLogger: pino.Logger | null = null;

export function getLogger(): pino.Logger {
  if (!cachedLogger) {
    const level = (() => {
      try {
        return getEnv().LOG_LEVEL;
      } catch {
        return process.env.NODE_ENV === 'test' ? 'silent' : 'info';
      }
    })();

    cachedLogger = pino({
      level,
      redact: {
        paths: REDACT_PATHS,
        censor: '[REDACTED]',
      },
      base: {
        service: 'breakpoint-ai-backend',
      },
    });
  }
  return cachedLogger;
}

export function resetLoggerCache(): void {
  cachedLogger = null;
}
