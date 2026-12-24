import { Router } from 'express';
import { authenticate } from '../../core/middleware/authenticate.js';
import { validate } from '../../core/middleware/validate.js';
import { apiLimiter } from '../../core/middleware/rateLimiter.js';
import { loadWorkspace } from '../workspace/workspace.middleware.js';
import {
  listCommentsSchema,
  createCommentSchema,
  updateCommentSchema,
  deleteCommentSchema,
} from './comment.schema.js';
import {
  listCommentsController,
  createCommentController,
  updateCommentController,
  deleteCommentController,
} from './comment.controller.js';

// Mounted at /api/workspaces/:workspaceId/tasks/:taskId/comments
const router = Router({ mergeParams: true });

router.use(authenticate, apiLimiter, loadWorkspace);

router.get('/', validate(listCommentsSchema), listCommentsController);
router.post('/', validate(createCommentSchema), createCommentController);
router.patch('/:commentId', validate(updateCommentSchema), updateCommentController);
router.delete('/:commentId', validate(deleteCommentSchema), deleteCommentController);

export { router as commentRouter };
