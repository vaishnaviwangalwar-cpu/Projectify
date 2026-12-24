import { Router } from 'express';
import { authenticate } from '../../core/middleware/authenticate.js';
import { validate } from '../../core/middleware/validate.js';
import { apiLimiter } from '../../core/middleware/rateLimiter.js';
import { loadWorkspace } from '../workspace/workspace.middleware.js';
import { validateObjectId } from '../../core/middleware/validateObjectId.js';
import {
  createTaskSchema,
  updateTaskSchema,
  reorderTasksSchema,
  getTasksSchema,
  searchTasksSchema,
} from './task.schema.js';
import {
  getTasksController,
  getTasksGroupedController,
  createTaskController,
  getTaskController,
  updateTaskController,
  deleteTaskController,
  reorderTasksController,
  searchTasksController,
  paginatedSearchController,
} from './tasks.controller.js';

const router = Router({ mergeParams: true });

router.use(authenticate, apiLimiter);
router.use(validateObjectId('workspaceId'));
router.use(loadWorkspace);

// ── Workspace-level task routes ───────────────────────────────────
router.post('/tasks/reorder', validate(reorderTasksSchema), reorderTasksController);
router.get('/tasks/search/paginated', validate(searchTasksSchema), paginatedSearchController);
router.get('/tasks/search', validate(searchTasksSchema), searchTasksController);
router.get('/tasks/:taskId', validateObjectId('taskId'), getTaskController);
router.patch('/tasks/:taskId', validateObjectId('taskId'), validate(updateTaskSchema), updateTaskController);
router.delete('/tasks/:taskId', validateObjectId('taskId'), deleteTaskController);

// ── Project-scoped task routes ────────────────────────────────────
// Canonical form (matches the README and the Postman collection):
//   /api/workspaces/:workspaceId/projects/:projectId/tasks
// The legacy form without the "projects/" segment is kept as an alias so
// existing clients keep working.
const projectTaskPaths = (suffix) => [
  `/projects/:projectId/tasks${suffix}`,
  `/:projectId/tasks${suffix}`,
];

router.get(
  projectTaskPaths('/grouped'),
  validateObjectId('projectId'),
  validate(getTasksSchema),
  getTasksGroupedController,
);

router.get(
  projectTaskPaths(''),
  validateObjectId('projectId'),
  validate(getTasksSchema),
  getTasksController,
);

router.post(
  projectTaskPaths(''),
  validateObjectId('projectId'),
  validate(createTaskSchema),
  createTaskController,
);

export { router as taskRouter };
