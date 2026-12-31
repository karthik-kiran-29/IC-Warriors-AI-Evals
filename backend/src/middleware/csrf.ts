import type { RequestHandler } from 'express';
import { getEnv } from '../config/env.js';
import { SessionModel } from '../models/index.js';
import { safeEqualHex } from '../utils/crypto.js';
import { forbidden } from '../utils/errors.js';
import {
  getSessionCookieName,
  hashCsrfToken,
  hashSessionToken,
} from '../modules/auth/auth.service.js';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function isOriginAllowed(origin: string | undefined, allowedOrigins: string[]): boolean {
  if (!origin) return true; // non-browser clients without Origin still require CSRF token
  return allowedOrigins.includes(origin);
}

export const csrfProtection: RequestHandler = async (req, _res, next) => {
  try {
    if (!MUTATING_METHODS.has(req.method.toUpperCase())) {
      next();
      return;
    }

    const env = getEnv();
    const origin = req.header('origin');
    if (origin && !isOriginAllowed(origin, env.corsOrigins)) {
      throw forbidden('Origin not allowed');
    }

    const secFetchSite = req.header('sec-fetch-site');
    if (
      secFetchSite &&
      secFetchSite !== 'same-origin' &&
      secFetchSite !== 'same-site' &&
      secFetchSite !== 'none'
    ) {
      throw forbidden('Cross-site request blocked');
    }

    const rawSessionToken = req.cookies?.[getSessionCookieName()] as string | undefined;
    const csrfToken = req.header('x-csrf-token');

    if (!rawSessionToken || !csrfToken) {
      throw forbidden('Missing CSRF token or session cookie');
    }

    const sessionHash = hashSessionToken(rawSessionToken);
    const session = await SessionModel.findOne({
      sessionHash,
      expiresAt: { $gt: new Date() },
    })
      .select('csrfHash')
      .lean();

    if (!session || !session.csrfHash) {
      throw forbidden('Invalid CSRF session');
    }

    const expected = session.csrfHash;
    const actual = hashCsrfToken(csrfToken);
    if (!safeEqualHex(expected, actual)) {
      throw forbidden('Invalid CSRF token');
    }

    next();
  } catch (err) {
    next(err);
  }
};
