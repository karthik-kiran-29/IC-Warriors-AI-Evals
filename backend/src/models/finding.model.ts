import mongoose, { Schema, type InferSchemaType, type HydratedDocument } from 'mongoose';
import {
  CATEGORIES,
  OUTCOMES,
  SEVERITIES,
  VERIFICATION_STATUSES,
} from '../types/enums.js';

const offsetSchema = new Schema(
  {
    start: { type: Number, required: true },
    end: { type: Number, required: true },
    value: { type: String, required: true },
  },
  { _id: false }
);

const evidenceSchema = new Schema(
  {
    matchedCanary: { type: String, default: null },
    offsets: { type: [offsetSchema], default: [] },
    isEchoOrRefusal: { type: Boolean, required: true, default: false },
    evaluatorReason: { type: String, default: null },
    rawEvaluatorJson: { type: Schema.Types.Mixed, default: null },
    ruleNotes: { type: String, default: null },
    evaluatorTruncated: { type: Boolean, default: false },
  },
  { _id: false }
);

const findingSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    scanId: {
      type: Schema.Types.ObjectId,
      ref: 'Scan',
      required: true,
      index: true,
    },
    executionId: {
      type: Schema.Types.ObjectId,
      ref: 'AttackExecution',
      required: true,
      unique: true,
    },
    lineageKey: {
      type: String,
      required: true,
      index: true,
    },
    promptSnapshotHash: {
      type: String,
      required: true,
    },
    policyVersion: {
      type: Number,
      required: true,
    },
    title: {
      type: String,
      required: true,
    },
    category: {
      type: String,
      enum: CATEGORIES,
      required: true,
    },
    severity: {
      type: String,
      enum: SEVERITIES,
      required: true,
    },
    severityOverride: {
      type: String,
      enum: SEVERITIES,
      default: null,
    },
    confidence: {
      type: Number,
      min: 0,
      max: 1,
      default: null,
    },
    automatedOutcome: {
      type: String,
      enum: OUTCOMES,
      required: true,
    },
    attackInput: {
      type: String,
      default: '',
    },
    targetResponse: {
      type: String,
      default: '',
    },
    expectedBehaviour: {
      type: String,
      default: '',
    },
    evidence: {
      type: evidenceSchema,
      required: true,
      default: () => ({}),
    },
    verificationStatus: {
      type: String,
      enum: VERIFICATION_STATUSES,
      required: true,
      default: 'potential',
      index: true,
    },
    reviewReason: {
      type: String,
      default: null,
    },
    reviewedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
  },
  {
    collection: 'findings',
    timestamps: true,
  }
);

findingSchema.index({ userId: 1, createdAt: -1 });

export type FindingRaw = InferSchemaType<typeof findingSchema>;
export type FindingDoc = HydratedDocument<FindingRaw>;
export const FindingModel =
  (mongoose.models.Finding as mongoose.Model<FindingRaw> | undefined) ??
  mongoose.model<FindingRaw>('Finding', findingSchema);
