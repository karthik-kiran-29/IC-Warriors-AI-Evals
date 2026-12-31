import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { pinoHttp } from 'pino-http';
import { getEnv } from './config/env.js';
import { getLogger } from './config/logger.js';
import { requestIdMiddleware } from './middleware/request-id.js';
import { csrfProtection } from './middleware/csrf.js';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';
import { buildApiRouter } from './routes/index.js';
import { buildOpenApiDocument } from './openapi/registry.js';
import { rateLimited } from './utils/errors.js';

export function createApp(): express.Express {
  const env = getEnv();
  const app = express();

  app.set('trust proxy', 1);
  app.use(requestIdMiddleware);
  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || env.corsOrigins.includes(origin)) {
          callback(null, true);
        } else {
          callback(null, false);
        }
      },
      credentials: true,
    })
  );

  app.use(
    pinoHttp({
      logger: getLogger(),
      genReqId: (req) => (req as express.Request).requestId,
      autoLogging: env.NODE_ENV !== 'test',
    })
  );

  app.use(express.json({ limit: env.BODY_SIZE_LIMIT }));
  app.use(cookieParser());

  app.use(
    rateLimit({
      windowMs: env.RATE_LIMIT_WINDOW_MS,
      max: env.RATE_LIMIT_MAX,
      standardHeaders: true,
      legacyHeaders: false,
      skip: () => env.NODE_ENV === 'test',
      handler: (_req, _res, next) => next(rateLimited()),
    })
  );

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.get('/openapi.json', (_req, res) => {
    res.json(buildOpenApiDocument());
  });

  app.use('/api', csrfProtection, buildApiRouter());

  // Serve built frontend SPA when present (unified single-service deployment)
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const frontendDist = path.resolve(__dirname, '../../frontend/dist');
  const altFrontendDist = path.resolve(__dirname, '../../../frontend/dist');
  const staticDir = fs.existsSync(frontendDist)
    ? frontendDist
    : fs.existsSync(altFrontendDist)
      ? altFrontendDist
      : null;

  if (staticDir) {
    app.use(express.static(staticDir));
    app.get('*', (req, res, next) => {
      if (
        req.path.startsWith('/api') ||
        req.path === '/health' ||
        req.path === '/openapi.json'
      ) {
        next();
        return;
      }
      res.sendFile(path.join(staticDir, 'index.html'));
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
