import mongoose, { Schema, type InferSchemaType, type HydratedDocument } from 'mongoose';

const userSchema = new Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    passwordHash: {
      type: String,
      required: true,
    },
    isDemo: {
      type: Boolean,
      required: true,
      default: false,
    },
  },
  {
    collection: 'users',
    timestamps: { createdAt: true, updatedAt: false },
  }
);

export type UserRaw = InferSchemaType<typeof userSchema>;
export type UserDoc = HydratedDocument<UserRaw>;
export const UserModel =
  (mongoose.models.User as mongoose.Model<UserRaw> | undefined) ??
  mongoose.model<UserRaw>('User', userSchema);
