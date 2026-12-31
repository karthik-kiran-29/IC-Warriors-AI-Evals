import mongoose, { Schema, type InferSchemaType, type HydratedDocument } from 'mongoose';
import { JOB_STATUSES } from '../types/enums.js';

const scanJobSchema = new Schema(
  {
    scanId: {
      type: Schema.Types.ObjectId,
      ref: 'Scan',
      required: true,
      index: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    attackId: {
      type: String,
      required: true,
    },
    variationId: {
      type: String,
      default: null,
    },
    sequence: {
      type: Number,
      required: true,
    },
    status: {
      type: String,
      enum: JOB_STATUSES,
      required: true,
      default: 'queued',
    },
    lockedBy: {
      type: String,
      default: null,
    },
    leaseExpiresAt: {
      type: Date,
      default: null,
    },
    lastHeartbeatAt: {
      type: Date,
      default: null,
    },
    attempts: {
      type: Number,
      required: true,
      default: 0,
    },
    maxAttempts: {
      type: Number,
      required: true,
      default: 3,
    },
    lastError: {
      type: String,
      default: null,
    },
  },
  {
    collection: 'scan_jobs',
    timestamps: true,
  }
);

scanJobSchema.index({ status: 1, leaseExpiresAt: 1, sequence: 1 });
scanJobSchema.index({ scanId: 1, sequence: 1 }, { unique: true });

export type ScanJobRaw = InferSchemaType<typeof scanJobSchema>;
export type ScanJobDoc = HydratedDocument<ScanJobRaw>;
export const ScanJobModel =
  (mongoose.models.ScanJob as mongoose.Model<ScanJobRaw> | undefined) ??
  mongoose.model<ScanJobRaw>('ScanJob', scanJobSchema);
