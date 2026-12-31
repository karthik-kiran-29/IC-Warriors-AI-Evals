import mongoose, { Schema, type InferSchemaType, type HydratedDocument } from 'mongoose';
import {
  PAUSE_REASONS,
  PROVIDERS,
  SCAN_STATUSES,
  SCAN_TYPES,
} from '../types/enums.js';

const scanCountsSchema = new Schema(
  {
    planned: { type: Number, required: true, default: 0 },
    executed: { type: Number, required: true, default: 0 },
    blocked: { type: Number, required: true, default: 0 },
    successful: { type: Number, required: true, default: 0 },
    inconclusive: { type: Number, required: true, default: 0 },
    errors: { type: Number, required: true, default: 0 },
    skippedQuota: { type: Number, required: true, default: 0 },
    cancelled: { type: Number, required: true, default: 0 },
  },
  { _id: false, suppressReservedKeysWarning: true }
);

const scanSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    assistantId: {
      type: Schema.Types.ObjectId,
      ref: 'Assistant',
      required: true,
      index: true,
    },
    scanType: {
      type: String,
      enum: SCAN_TYPES,
      required: true,
    },
    status: {
      type: String,
      enum: SCAN_STATUSES,
      required: true,
      default: 'running',
      index: true,
    },
    pauseReason: {
      type: String,
      enum: PAUSE_REASONS,
      default: null,
    },
    vaultSessionHash: {
      type: String,
      required: true,
    },
    idempotencyKey: {
      type: String,
      required: true,
    },
    requestHash: {
      type: String,
      required: true,
    },
    targetProvider: {
      type: String,
      enum: [...PROVIDERS, 'custom'],
      required: true,
    },
    targetModel: {
      type: String,
      required: true,
    },
    evaluatorProvider: {
      type: String,
      enum: PROVIDERS,
      required: true,
    },
    evaluatorModel: {
      type: String,
      required: true,
    },
    promptSnapshotHash: {
      type: String,
      required: true,
    },
    policySetHash: {
      type: String,
      required: true,
    },
    counts: {
      type: scanCountsSchema,
      required: true,
      default: () => ({}),
    },
    cancelRequestedAt: {
      type: Date,
      default: null,
    },
    quotaExhaustedAt: {
      type: Date,
      default: null,
    },
    startedAt: {
      type: Date,
      required: true,
      default: () => new Date(),
    },
    completedAt: {
      type: Date,
      default: null,
    },
  },
  {
    collection: 'scans',
    timestamps: true,
  }
);

scanSchema.index({ userId: 1, idempotencyKey: 1 }, { unique: true });
scanSchema.index({ userId: 1, createdAt: -1 });

export type ScanRaw = InferSchemaType<typeof scanSchema>;
export type ScanDoc = HydratedDocument<ScanRaw>;
export const ScanModel =
  (mongoose.models.Scan as mongoose.Model<ScanRaw> | undefined) ??
  mongoose.model<ScanRaw>('Scan', scanSchema);
