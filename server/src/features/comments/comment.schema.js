import { z } from 'zod';
import { objectId } from '../../shared/utils/zodHelpers.js';

const body = z.string().trim().min(1, 'Comment cannot be empty').max(2000, 'Comment too long');

export const listCommentsSchema = z.object({
  params: z.object({ workspaceId: objectId, taskId: objectId }),
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  }),
});

export const createCommentSchema = z.object({
  params: z.object({ workspaceId: objectId, taskId: objectId }),
  body: z.object({ body }),
});

export const updateCommentSchema = z.object({
  params: z.object({ workspaceId: objectId, taskId: objectId, commentId: objectId }),
  body: z.object({ body }),
});

export const deleteCommentSchema = z.object({
  params: z.object({ workspaceId: objectId, taskId: objectId, commentId: objectId }),
});
