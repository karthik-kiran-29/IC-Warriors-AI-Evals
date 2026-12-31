import { z } from 'zod';

export const registerSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
});

export const loginSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(1).max(128),
});

export const userViewSchema = z.object({
  id: z.string(),
  email: z.string().email(),
  isDemo: z.boolean(),
  createdAt: z.string(),
});
