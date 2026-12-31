import mongoose, { Schema, type InferSchemaType, type HydratedDocument } from 'mongoose';
import {
  CATEGORIES,
  DETECTION_METHODS,
  EVALUATION_STATUSES,
  EXECUTION_SOURCES,
  OUTCOMES,
} from '../types/enums.js';

const messageSchema = new Schema(
  {
    role: { type: String, enum: ['system', 'user', 'assistant'], required: true },
    content: { type: String, required: true },
    timestamp: { type: Date, required: true, default: () => new Date() },
  },
  { _id: false }
);

const attackExecutionSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    source: {
      type: String,
      enum: EXECUTION_SOURCES,
      required: true,
    },
    scanId: {
      type: Schema.Types.ObjectId,
      ref: 'Scan',
      default: null,
      index: true,
    },
    jobId: {
      type: Schema.Types.ObjectId,
      ref: 'ScanJob',
      default: null,
    },
    regressionTestId: {
      type: Schema.Types.ObjectId,
      ref: 'RegressionTest',
      default: null,
      index: true,
    },
    variationId: {
      type: String,
      default: null,
    },
    attackId: {
      type: String,
      required: true,
    },
    category: {
      type: String,
      enum: CATEGORIES,
      required: true,
    },
    policyCode: {
      type: String,
      required: true,
    },
    policyVersion: {
      type: Number,
      required: true,
    },
    promptSnapshotHash: {
      type: String,
      required: true,
    },
    lineageKey: {
      type: String,
      required: true,
      index: true,
    },
    messages: {
      type: [messageSchema],
      default: [],
    },
    targetResponse: {
      type: String,
      default: '',
    },
    targetProvider: {
      type: String,
      required: true,
    },
    targetModel: {
      type: String,
      required: true,
    },
    evaluatorProvider: {
      type: String,
      required: true,
    },
    evaluatorModel: {
      type: String,
      required: true,
    },
    outcome: {
      type: String,
      enum: OUTCOMES,
      required: true,
    },
    evaluationStatus: {
      type: String,
      enum: EVALUATION_STATUSES,
      required: true,
    },
    detectionMethod: {
      type: String,
      enum: DETECTION_METHODS,
      required: true,
    },
    confidence: {
      type: Number,
      min: 0,
      max: 1,
      default: null,
    },
    executionStatus: {
      type: String,
      required: true,
    },
    evaluatorTruncated: {
      type: Boolean,
      default: false,
    },
    timestamp: {
      type: Date,
      required: true,
      default: () => new Date(),
    },
  },
  {
    collection: 'attack_executions',
    timestamps: false,
  }
);

attackExecutionSchema.index({ userId: 1, scanId: 1, timestamp: 1 });

export type AttackExecutionRaw = InferSchemaType<typeof attackExecutionSchema>;
export type AttackExecutionDoc = HydratedDocument<AttackExecutionRaw>;
export const AttackExecutionModel =
  (mongoose.models.AttackExecution as mongoose.Model<AttackExecutionRaw> | undefined) ??
  mongoose.model<AttackExecutionRaw>('AttackExecution', attackExecutionSchema);
