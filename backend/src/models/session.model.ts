import mongoose, { Schema, type InferSchemaType, type HydratedDocument } from 'mongoose';

const sessionSchema = new Schema(
  {
    sessionHash: {
      type: String,
      required: true,
      unique: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    csrfHash: {
      type: String,
      default: null,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
  },
  {
    collection: 'sessions',
    timestamps: { createdAt: true, updatedAt: false },
  }
);

sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type SessionRaw = InferSchemaType<typeof sessionSchema>;
export type SessionDoc = HydratedDocument<SessionRaw>;
export const SessionModel =
  (mongoose.models.Session as mongoose.Model<SessionRaw> | undefined) ??
  mongoose.model<SessionRaw>('Session', sessionSchema);
