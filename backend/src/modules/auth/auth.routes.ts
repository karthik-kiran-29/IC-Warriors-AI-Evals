import { Router } from 'express';
import { getEnv } from '../../config/env.js';
import { requireAuth } from '../../middleware/auth.js';
import { validationError } from '../../utils/errors.js';
import {
  clearSessionCookie,
  getSessionCookieName,
  issueCsrfForSession,
  loginUser,
  logoutSession,
  registerUser,
  setSessionCookie,
} from './auth.service.js';
import { loginSchema, registerSchema } from './auth.schemas.js';

export const authRouter = Router();

authRouter.get('/csrf', async (req, res, next) => {
  try {
    const rawToken = req.cookies?.[getSessionCookieName()] as string | undefined;
    const issued = await issueCsrfForSession(rawToken);
    if (issued.isNew) {
      setSessionCookie(res, issued.sessionToken, issued.maxAgeMs);
    }
    res.json({ csrfToken: issued.csrfToken });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', requireAuth, (req, res) => {
  const user = req.sessionContext!.user;
  res.json({
    user: {
      id: user._id.toString(),
      email: user.email,
      isDemo: user.isDemo,
      createdAt: user.createdAt,
    },
  });
});

authRouter.post('/register', async (req, res, next) => {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      throw validationError('Invalid registration payload', parsed.error.flatten());
    }
    const previousRaw = req.cookies?.[getSessionCookieName()] as string | undefined;
    const result = await registerUser(
      parsed.data.email,
      parsed.data.password,
      previousRaw
    );
    setSessionCookie(res, result.session.rawToken, getEnv().SESSION_TTL_MS);
    res.status(201).json({
      user: result.user,
      csrfToken: result.session.csrfToken,
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/login', async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      throw validationError('Invalid login payload', parsed.error.flatten());
    }
    const previousRaw = req.cookies?.[getSessionCookieName()] as string | undefined;
    const result = await loginUser(
      parsed.data.email,
      parsed.data.password,
      previousRaw
    );
    setSessionCookie(res, result.session.rawToken, getEnv().SESSION_TTL_MS);
    res.json({
      user: result.user,
      csrfToken: result.session.csrfToken,
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', async (req, res, next) => {
  try {
    const rawToken = req.cookies?.[getSessionCookieName()] as string | undefined;
    await logoutSession(rawToken);
    clearSessionCookie(res);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});
