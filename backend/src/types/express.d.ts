import type mongoose from 'mongoose';

export interface SessionContext {
  sessionId: mongoose.Types.ObjectId;
  sessionHash: string;
  userId: mongoose.Types.ObjectId;
  expiresAt: Date;
  user: {
    _id: mongoose.Types.ObjectId;
    email: string;
    isDemo: boolean;
    createdAt: Date;
  };
}

declare global {
  namespace Express {
    interface Request {
      requestId: string;
      sessionContext?: SessionContext;
    }
  }
}

export {};
