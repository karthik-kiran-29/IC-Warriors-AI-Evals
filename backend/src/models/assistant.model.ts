import mongoose, { Schema, type InferSchemaType, type HydratedDocument } from 'mongoose';
import { ASSISTANT_TYPES, AUTH_MODES, PROVIDERS } from '../types/enums.js';

const assistantConfigurationSchema = new Schema(
  {
    endpointUrl: { type: String, default: undefined },
    headers: { type: Schema.Types.Mixed, default: {} },
    bodyTemplate: { type: Schema.Types.Mixed, default: undefined },
    responseExtractor: { type: String, default: undefined },
    authHeaderName: { type: String, default: undefined },
    isDemo: { type: Boolean, default: false },
    demoFixtures: { type: Schema.Types.Mixed, default: undefined },
  },
  { _id: false }
);

const assistantSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    type: {
      type: String,
      enum: ASSISTANT_TYPES,
      required: true,
    },
    connectorType: {
      type: String,
      required: true,
      default: 'llm_provider',
    },
    provider: {
      type: String,
      enum: [...PROVIDERS, 'custom'],
      required: true,
    },
    model: {
      type: String,
      default: null,
    },
    isModelKnown: {
      type: Boolean,
      required: true,
      default: false,
    },
    authMode: {
      type: String,
      enum: AUTH_MODES,
      required: true,
      default: 'none',
    },
    systemPromptSnapshot: {
      type: String,
      default: '',
    },
    configuration: {
      type: assistantConfigurationSchema,
      default: () => ({}),
    },
  },
  {
    collection: 'assistants',
    timestamps: true,
  }
);

assistantSchema.index({ userId: 1, name: 1 });

export type AssistantRaw = InferSchemaType<typeof assistantSchema>;
export type AssistantDoc = HydratedDocument<AssistantRaw>;
export const AssistantModel =
  (mongoose.models.Assistant as mongoose.Model<AssistantRaw> | undefined) ??
  mongoose.model<AssistantRaw>('Assistant', assistantSchema);
