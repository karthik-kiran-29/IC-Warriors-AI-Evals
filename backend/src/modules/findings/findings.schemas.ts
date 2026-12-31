import { z } from 'zod';
import { REGRESSION_SCOPES, REVIEW_ACTIONS, SEVERITIES } from '../../types/enums.js';

export const reviewFindingSchema = z.object({
  action: z.enum(REVIEW_ACTIONS),
  reviewReason: z.string().trim().max(2000).optional(),
  severityOverride: z.enum(SEVERITIES).optional().nullable(),
});

export const createRegressionFromFindingSchema = z
  .object({
    scope: z.enum(REGRESSION_SCOPES).default('scan_owned'),
  })
  .optional();
