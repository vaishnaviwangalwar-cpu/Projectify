import { z } from 'zod';
import { STATUSES, PRIORITIES } from './tasks.model.js';
import { objectId } from '../../shared/utils/zodHelpers.js';

const checklistItem = z.object({
  _id: objectId.optional(),
  text: z.string().trim().min(1, 'Checklist item cannot be empty').max(255),
  completed: z.boolean().optional().default(false),
});

const checklist = z.array(checklistItem).max(50, 'A task can have at most 50 checklist items');

export const createTaskSchema = z.object({
  body: z.object({
    title: z.string().trim().min(1, 'Title required').max(255),
    description: z.string().max(5000).optional().default(''),
    status: z.enum(STATUSES).optional().default('todo'),
    priority: z.enum(PRIORITIES).optional().default('none'),
    epicId: objectId.optional().nullable(),
    assignees: z.array(objectId).max(20).optional().default([]),
    dueDate: z.string().datetime().optional().nullable(),
    labels: z.array(z.string().trim().min(1).max(30)).max(20).optional().default([]),
    checklist: checklist.optional().default([]),
  }),
});

export const updateTaskSchema = z.object({
  params: z.object({ taskId: objectId }),
  body: z.object({
    title: z.string().trim().min(1).max(255).optional(),
    description: z.string().max(5000).optional(),
    status: z.enum(STATUSES).optional(),
    priority: z.enum(PRIORITIES).optional(),
    epicId: objectId.optional().nullable(),
    assignees: z.array(objectId).max(20).optional(),
    dueDate: z.string().datetime().optional().nullable(),
    labels: z.array(z.string().trim().min(1).max(30)).max(20).optional(),
    checklist: checklist.optional(),
  }),
});

export const reorderTasksSchema = z.object({
  body: z.object({
    updates: z
      .array(
        z.object({
          taskId: objectId,
          status: z.enum(STATUSES),
          position: z.number().finite(),
        }),
      )
      .min(1)
      .max(500),
    projectId: objectId,
  }),
});

export const getTasksSchema = z.object({
  query: z.object({
    status: z.enum(STATUSES).optional(),
    priority: z.enum(PRIORITIES).optional(),
    assignee: objectId.optional(),
    epicId: objectId.optional(),
    search: z.string().max(100).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  }),
});

export const searchTasksSchema = z.object({
  query: z.object({
    q: z.string().trim().max(100).optional().default(''),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  }),
});
