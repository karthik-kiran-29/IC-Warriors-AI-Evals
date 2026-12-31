import mongoose, { Schema, type InferSchemaType, type HydratedDocument } from 'mongoose';
import { CATEGORIES, RULE_TYPES, SEVERITIES } from '../types/enums.js';

const policySchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    code: {
      type: String,
      required: true,
      trim: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    category: {
      type: String,
      enum: CATEGORIES,
      required: true,
    },
    ruleType: {
      type: String,
      enum: RULE_TYPES,
      required: true,
    },
    protectedContent: {
      type: [String],
      default: [],
    },
    caseSensitive: {
      type: Boolean,
      required: true,
      default: false,
    },
    expectedBehaviour: {
      type: String,
      required: true,
    },
    description: {
      type: String,
      default: '',
    },
    severity: {
      type: String,
      enum: SEVERITIES,
      required: true,
    },
    version: {
      type: Number,
      required: true,
      default: 1,
    },
    isBuiltIn: {
      type: Boolean,
      required: true,
      default: false,
    },
  },
  {
    collection: 'policies',
    timestamps: true,
  }
);

policySchema.index({ userId: 1, code: 1, version: 1 }, { unique: true });

export type PolicyRaw = InferSchemaType<typeof policySchema>;
export type PolicyDoc = HydratedDocument<PolicyRaw>;
export const PolicyModel =
  (mongoose.models.Policy as mongoose.Model<PolicyRaw> | undefined) ??
  mongoose.model<PolicyRaw>('Policy', policySchema);
