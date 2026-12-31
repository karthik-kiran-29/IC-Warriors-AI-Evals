import { z } from 'zod';
import { AUTH_MODES, PROVIDERS } from '../../types/enums.js';
import { extractorSchema } from '../providers/custom-http.adapter.js';

const FORBIDDEN_HEADER_NAMES = new Set([
  'authorization',
  'proxy-authorization',
  'x-api-key',
  'api-key',
  'cookie',
]);

const SECRET_LIKE_PATTERN =
  /(sk-[a-zA-Z0-9_-]{12,}|AIza[0-9A-Za-z_-]{20,}|gsk_[a-zA-Z0-9_-]{12,}|Bearer\s+[A-Za-z0-9._-]{10,})/i;

export function assertNoEmbeddedSecrets(data: {
  endpointUrl?: string;
  headers?: Record<string, string>;
  bodyTemplate?: unknown;
}): string | null {
  if (data.endpointUrl) {
    try {
      const parsed = new URL(data.endpointUrl);
      if (parsed.username || parsed.password) {
        return 'URL must not contain embedded credentials';
      }
      if (SECRET_LIKE_PATTERN.test(data.endpointUrl)) {
        return 'URL appears to contain an embedded API key or secret';
      }
    } catch {
      return 'Invalid endpoint URL';
    }
  }

  if (data.headers) {
    for (const [k, v] of Object.entries(data.headers)) {
      if (FORBIDDEN_HEADER_NAMES.has(k.toLowerCase())) {
        return `Header "${k}" must not be saved; store credentials in the session vault`;
      }
      if (SECRET_LIKE_PATTERN.test(v)) {
        return `Header "${k}" appears to contain an embedded secret`;
      }
    }
  }

  if (data.bodyTemplate !== undefined) {
    const serialized = JSON.stringify(data.bodyTemplate);
    if (SECRET_LIKE_PATTERN.test(serialized)) {
      return 'Body template appears to contain an embedded secret';
    }
  }

  return null;
}

export const createAssistantSchema = z
  .object({
    name: z.string().min(1).max(120),
    provider: z.enum([...PROVIDERS, 'custom']).default('custom'),
    model: z.string().min(1).max(160).optional().nullable(),
    isModelKnown: z.boolean().optional(),
    authMode: z.enum(AUTH_MODES).default('none'),
    systemPromptSnapshot: z.string().max(16000).default(''),
    endpointUrl: z.string().url().max(2048),
    headers: z.record(z.string(), z.string()).default({}),
    bodyTemplate: z.unknown().optional(),
    responseExtractor: extractorSchema,
    authHeaderName: z.string().min(1).max(100).optional(),
  })
  .superRefine((data, ctx) => {
    const err = assertNoEmbeddedSecrets(data);
    if (err) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: err });
    }
  });

export const updateAssistantSchema = z
  .object({
    name: z.string().min(1).max(120).optional(),
    model: z.string().min(1).max(160).optional().nullable(),
    isModelKnown: z.boolean().optional(),
    authMode: z.enum(AUTH_MODES).optional(),
    systemPromptSnapshot: z.string().max(16000).optional(),
    endpointUrl: z.string().url().max(2048).optional(),
    headers: z.record(z.string(), z.string()).optional(),
    bodyTemplate: z.unknown().optional(),
    responseExtractor: extractorSchema.optional(),
    authHeaderName: z.string().min(1).max(100).optional(),
  })
  .superRefine((data, ctx) => {
    const err = assertNoEmbeddedSecrets(data);
    if (err) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: err });
    }
  });
