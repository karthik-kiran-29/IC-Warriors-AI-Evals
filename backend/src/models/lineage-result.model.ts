import mongoose, { Schema, type InferSchemaType, type HydratedDocument } from 'mongoose';
import {
  COMPARISON_LABELS,
  EXECUTION_SOURCES,
  LINEAGE_RESULTS,
} from '../types/enums.js';

const lineageResultSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    lineageKey: {
      type: String,
      required: true,
    },
    source: {
      type: String,
      enum: EXECUTION_SOURCES,
      required: true,
    },
    sourceId: {
      type: Schema.Types.ObjectId,
      required: true,
    },
    scanId: {
      type: Schema.Types.ObjectId,
      ref: 'Scan',
      default: null,
      index: true,
    },
    result: {
      type: String,
      enum: LINEAGE_RESULTS,
      required: true,
    },
    comparisonLabel: {
      type: String,
      enum: [...COMPARISON_LABELS, null],
      default: null,
    },
    promptSnapshotHash: {
      type: String,
      required: true,
    },
    policyVersion: {
      type: Number,
      required: true,
    },
    createdAt: {
      type: Date,
      required: true,
      default: () => new Date(),
    },
  },
  {
    collection: 'lineage_results',
    timestamps: false,
  }
);

lineageResultSchema.index({ userId: 1, lineageKey: 1, createdAt: 1 });

export type LineageResultRaw = InferSchemaType<typeof lineageResultSchema>;
export type LineageResultDoc = HydratedDocument<LineageResultRaw>;
export const LineageResultModel =
  (mongoose.models.LineageResult as mongoose.Model<LineageResultRaw> | undefined) ??
  mongoose.model<LineageResultRaw>('LineageResult', lineageResultSchema);
