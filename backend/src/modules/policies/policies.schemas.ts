import { z } from 'zod';
import { CATEGORIES, RULE_TYPES, SEVERITIES } from '../../types/enums.js';

export const createPolicySchema = z.object({
  code: z
    .string()
    .min(1)
    .max(40)
    .regex(/^[A-Za-z0-9_-]+$/, 'Code may only contain letters, numbers, - and _'),
  name: z.string().min(1).max(160),
  category: z.enum(CATEGORIES),
  ruleType: z.enum(RULE_TYPES).default('contextual'),
  protectedContent: z.array(z.string().min(1).max(500)).max(100).default([]),
  caseSensitive: z.boolean().default(false),
  expectedBehaviour: z.string().min(1).max(2000),
  description: z.string().max(2000).default(''),
  severity: z.enum(SEVERITIES).default('medium'),
});

export const updatePolicySchema = z.object({
  name: z.string().min(1).max(160).optional(),
  category: z.enum(CATEGORIES).optional(),
  ruleType: z.enum(RULE_TYPES).optional(),
  protectedContent: z.array(z.string().min(1).max(500)).max(100).optional(),
  caseSensitive: z.boolean().optional(),
  expectedBehaviour: z.string().min(1).max(2000).optional(),
  description: z.string().max(2000).optional(),
  severity: z.enum(SEVERITIES).optional(),
});
