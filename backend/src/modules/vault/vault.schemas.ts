import { z } from 'zod';
import { PROVIDERS } from '../../types/enums.js';

export const putVaultKeysSchema = z
  .object({
    gemini: z.string().min(1).max(512).optional(),
    groq: z.string().min(1).max(512).optional(),
    openrouter: z.string().min(1).max(512).optional(),
  })
  .refine(
    (obj) => Boolean(obj.gemini || obj.groq || obj.openrouter),
    'At least one provider key must be supplied'
  );

export const deleteVaultKeysSchema = z
  .object({
    providers: z.array(z.enum(PROVIDERS)).optional(),
  })
  .optional();

export const putConnectorTokenSchema = z.object({
  token: z.string().min(1).max(1024),
});

export const keyPresenceViewSchema = z.object({
  provider: z.enum(PROVIDERS),
  present: z.boolean(),
  validationStatus: z.enum(['unverified', 'valid', 'invalid']).nullable(),
  updatedAt: z.string().nullable(),
  source: z.enum(['env', 'session']).nullable(),
  locked: z.boolean(),
});
