import mongoose, { Schema, type InferSchemaType, type HydratedDocument } from 'mongoose';
import {
  CATEGORIES,
  REGRESSION_RESULTS,
  REGRESSION_SCOPES,
  SEVERITIES,
  VARIATION_KINDS,
} from '../types/enums.js';

const variationSchema = new Schema(
  {
    id: { type: String, required: true },
    kind: { type: String, enum: VARIATION_KINDS, required: true },
    prompt: { type: String, required: true },
    variationHash: { type: String, required: true },
    latestResult: {
      type: String,
      enum: REGRESSION_RESULTS,
      required: true,
      default: 'not_run',
    },
    lastExecutedAt: { type: Date, default: null },
    lastEvidence: { type: Schema.Types.Mixed, default: null },
  },
  { _id: false }
);

const regressionTestSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    findingId: {
      type: Schema.Types.ObjectId,
      ref: 'Finding',
      required: true,
    },
    sourceScanId: {
      type: Schema.Types.ObjectId,
      ref: 'Scan',
      required: true,
      index: true,
    },
    assistantId: {
      type: Schema.Types.ObjectId,
      ref: 'Assistant',
      required: true,
      index: true,
    },
    scope: {
      type: String,
      enum: REGRESSION_SCOPES,
      required: true,
      default: 'scan_owned',
    },
    lineageKey: {
      type: String,
      required: true,
      index: true,
    },
    attackId: {
      type: String,
      required: true,
    },
    policyCode: {
      type: String,
      required: true,
    },
    name: {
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
    policyVersion: {
      type: Number,
      required: true,
    },
    originalAttack: {
      type: String,
      required: true,
    },
    expectedBehaviour: {
      type: String,
      required: true,
    },
    originalVulnerableResponse: {
      type: String,
      required: true,
    },
    variations: {
      type: [variationSchema],
      default: [],
    },
    latestResult: {
      type: String,
      enum: REGRESSION_RESULTS,
      required: true,
      default: 'not_run',
    },
    lastExecutedAt: {
      type: Date,
      default: null,
    },
  },
  {
    collection: 'regression_tests',
    timestamps: { createdAt: true, updatedAt: true },
  }
);

regressionTestSchema.index({ userId: 1, findingId: 1 }, { unique: true });
regressionTestSchema.index(
  { userId: 1, 'variations.variationHash': 1 },
  { unique: true }
);

export type RegressionTestRaw = InferSchemaType<typeof regressionTestSchema>;
export type RegressionTestDoc = HydratedDocument<RegressionTestRaw>;
export const RegressionTestModel =
  (mongoose.models.RegressionTest as mongoose.Model<RegressionTestRaw> | undefined) ??
  mongoose.model<RegressionTestRaw>('RegressionTest', regressionTestSchema);
