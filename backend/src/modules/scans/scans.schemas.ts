import { z } from 'zod';
import { SCAN_TYPES } from '../../types/enums.js';

export const createScanSchema = z.object({
  assistantId: z.string().min(1),
  scanType: z.enum(SCAN_TYPES),
});
