import { hash, verify } from '@node-rs/argon2';
import type { CookieOptions, Response } from 'express';
import mongoose from 'mongoose';
import { getEnv } from '../../config/env.js';
import { SessionModel, UserModel } from '../../models/index.js';
import { randomToken, safeEqualHex, sha256Hex } from '../../utils/crypto.js';
import { conflict, unauthorized } from '../../utils/errors.js';
import { vaultService } from '../vault/vault.service.js';

export function getSessionCookieName(): string {
  return getEnv().NODE_ENV === 'production' ? '__Host-session' : 'bp_session';
}

export function getSessionCookieOptions(maxAgeMs: number): CookieOptions {
  const isProd = getEnv().NODE_ENV === 'production';
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    path: '/',
    maxAge: maxAgeMs,
  };
}

export function setSessionCookie(res: Response, rawToken: string, maxAgeMs: number): void {
  res.cookie(getSessionCookieName(), rawToken, getSessionCookieOptions(maxAgeMs));
}

export function clearSessionCookie(res: Response): void {
  const isProd = getEnv().NODE_ENV === 'production';
  res.clearCookie(getSessionCookieName(), {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    path: '/',
  });
}

export function hashSessionToken(rawToken: string): string {
  return sha256Hex(`${getEnv().SESSION_SECRET}:session:${rawToken}`);
}

export function hashCsrfToken(rawToken: string): string {
  return sha256Hex(`${getEnv().SESSION_SECRET}:csrf:${rawToken}`);
}

export async function hashPassword(password: string): Promise<string> {
  return hash(password, {
    algorithm: 2, // Argon2id
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
}

export async function verifyPassword(
  passwordHash: string,
  password: string
): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

export async function issueCsrfForSession(rawSessionToken?: string): Promise<{
  sessionToken: string;
  csrfToken: string;
  maxAgeMs: number;
  isNew: boolean;
}> {
  const env = getEnv();
  const csrfToken = randomToken(32);
  const csrfHash = hashCsrfToken(csrfToken);

  if (rawSessionToken) {
    const sessionHash = hashSessionToken(rawSessionToken);
    const existing = await SessionModel.findOne({
      sessionHash,
      expiresAt: { $gt: new Date() },
    });
    if (existing) {
      existing.csrfHash = csrfHash;
      await existing.save();
      const remaining = Math.max(1000, existing.expiresAt.getTime() - Date.now());
      return {
        sessionToken: rawSessionToken,
        csrfToken,
        maxAgeMs: remaining,
        isNew: false,
      };
    }
  }

  const newRawToken = randomToken(32);
  const sessionHash = hashSessionToken(newRawToken);
  const expiresAt = new Date(Date.now() + env.ANON_CSRF_TTL_MS);
  await SessionModel.create({
    sessionHash,
    userId: null,
    csrfHash,
    expiresAt,
  });

  return {
    sessionToken: newRawToken,
    csrfToken,
    maxAgeMs: env.ANON_CSRF_TTL_MS,
    isNew: true,
  };
}

export async function createAuthenticatedSession(
  userId: mongoose.Types.ObjectId,
  previousRawSessionToken?: string
): Promise<{ rawToken: string; sessionHash: string; csrfToken: string; expiresAt: Date }> {
  if (previousRawSessionToken) {
    const oldHash = hashSessionToken(previousRawSessionToken);
    await SessionModel.deleteOne({ sessionHash: oldHash });
    vaultService.wipeSession(oldHash);
  }

  const rawToken = randomToken(32);
  const sessionHash = hashSessionToken(rawToken);
  const csrfToken = randomToken(32);
  const csrfHash = hashCsrfToken(csrfToken);
  const expiresAt = new Date(Date.now() + getEnv().SESSION_TTL_MS);

  await SessionModel.create({
    sessionHash,
    userId,
    csrfHash,
    expiresAt,
  });

  return { rawToken, sessionHash, csrfToken, expiresAt };
}

const ENV_MANAGED_PASSWORD_SENTINEL = '!env-managed!';

export async function ensureEnvManagedAccount(email: string) {
  const normalizedEmail = email.trim().toLowerCase();
  const doc = await UserModel.findOneAndUpdate(
    { email: normalizedEmail },
    {
      $set: {
        isDemo: true,
        passwordHash: ENV_MANAGED_PASSWORD_SENTINEL,
      },
    },
    { upsert: true, new: true }
  );
  return doc;
}

export async function registerUser(
  email: string,
  password: string,
  previousRawSessionToken?: string
) {
  const normalizedEmail = email.trim().toLowerCase();
  const env = getEnv();
  if (env.DEMO_EMAIL && normalizedEmail === env.DEMO_EMAIL.trim().toLowerCase()) {
    throw conflict('This email is reserved by server environment configuration');
  }
  const existing = await UserModel.findOne({ email: normalizedEmail }).lean();
  if (existing) {
    throw conflict('An account with this email already exists');
  }

  const passwordHash = await hashPassword(password);
  const user = await UserModel.create({
    email: normalizedEmail,
    passwordHash,
    isDemo: false,
  });

  const session = await createAuthenticatedSession(user._id, previousRawSessionToken);
  return {
    user: {
      id: user._id.toString(),
      email: user.email,
      isDemo: user.isDemo,
      createdAt: user.createdAt,
    },
    session,
  };
}

export async function loginUser(
  email: string,
  password: string,
  previousRawSessionToken?: string
) {
  const normalizedEmail = email.trim().toLowerCase();
  const env = getEnv();

  // Dedicated env-managed account: password is verified strictly against .env, never stored in MongoDB.
  if (
    env.DEMO_EMAIL &&
    env.DEMO_PASSWORD &&
    normalizedEmail === env.DEMO_EMAIL.trim().toLowerCase()
  ) {
    const ok = safeEqualHex(sha256Hex(password), sha256Hex(env.DEMO_PASSWORD));
    if (!ok) {
      throw unauthorized('Invalid email or password');
    }
    const envUser = await ensureEnvManagedAccount(normalizedEmail);
    const session = await createAuthenticatedSession(envUser._id, previousRawSessionToken);
    return {
      user: {
        id: envUser._id.toString(),
        email: envUser.email,
        isDemo: envUser.isDemo,
        createdAt: envUser.createdAt,
      },
      session,
    };
  }

  const user = await UserModel.findOne({ email: normalizedEmail });
  if (!user || user.passwordHash === ENV_MANAGED_PASSWORD_SENTINEL) {
    throw unauthorized('Invalid email or password');
  }

  const ok = await verifyPassword(user.passwordHash, password);
  if (!ok) {
    throw unauthorized('Invalid email or password');
  }

  const session = await createAuthenticatedSession(user._id, previousRawSessionToken);
  return {
    user: {
      id: user._id.toString(),
      email: user.email,
      isDemo: user.isDemo,
      createdAt: user.createdAt,
    },
    session,
  };
}

export async function logoutSession(rawSessionToken?: string): Promise<void> {
  if (!rawSessionToken) return;
  const sessionHash = hashSessionToken(rawSessionToken);
  await SessionModel.deleteOne({ sessionHash });
  vaultService.wipeSession(sessionHash);
}
