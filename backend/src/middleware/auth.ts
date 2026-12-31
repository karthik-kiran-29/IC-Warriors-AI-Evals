import type { RequestHandler } from 'express';
import { SessionModel, UserModel } from '../models/index.js';
import { unauthorized } from '../utils/errors.js';
import { getSessionCookieName, hashSessionToken } from '../modules/auth/auth.service.js';

export const requireAuth: RequestHandler = async (req, _res, next) => {
  try {
    const rawToken = req.cookies?.[getSessionCookieName()] as string | undefined;
    if (!rawToken) {
      throw unauthorized('Authentication required');
    }

    const sessionHash = hashSessionToken(rawToken);
    const session = await SessionModel.findOne({
      sessionHash,
      expiresAt: { $gt: new Date() },
    }).lean();

    if (!session || !session.userId) {
      throw unauthorized('Invalid or expired session');
    }

    const user = await UserModel.findById(session.userId)
      .select('_id email isDemo createdAt')
      .lean();
    if (!user) {
      throw unauthorized('Session user not found');
    }

    req.sessionContext = {
      sessionId: session._id,
      sessionHash: session.sessionHash,
      userId: user._id,
      expiresAt: session.expiresAt,
      user: {
        _id: user._id,
        email: user.email,
        isDemo: user.isDemo,
        createdAt: user.createdAt,
      },
    };
    next();
  } catch (err) {
    next(err);
  }
};
