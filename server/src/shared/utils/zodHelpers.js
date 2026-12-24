import { z } from 'zod';

/** A 24-char hex MongoDB ObjectId string. */
export const objectId = z
  .string({ error: 'Invalid id' })
  .regex(/^[0-9a-fA-F]{24}$/, 'Invalid id');
