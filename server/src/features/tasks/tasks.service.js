import { Task, STATUSES } from './tasks.model.js';
import { Epic } from '../projects/epic.model.js';
import { Workspace } from '../workspace/workspace.model.js';
import { Comment } from '../comments/comment.model.js';
import {
  NotFoundError,
  ForbiddenError,
  BadRequestError,
} from '../../core/errors/errorTypes.js';
import { logger } from '../../core/logger/logger.js';
import { emitToProject } from '../../shared/utils/socketEmitter.js';
import { notifyTaskAssigned } from '../notification/notification.service.js';

// Project model imported lazily to avoid circular dependency
async function getProjectModel() {
  const { Project } = await import('../projects/projects.model.js');
  return Project;
}

/** Escape user input before it goes into a RegExp (no ReDoS, no syntax errors). */
export function escapeRegex(input) {
  return String(input).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function textFilter(search) {
  const rx = new RegExp(escapeRegex(search), 'i');
  return [{ title: rx }, { description: rx }];
}

/**
 * Epics and assignees arrive as bare ids from the client. Make sure they
 * belong to *this* workspace/project — otherwise a member could attach another
 * tenant's epic, or assign (and notify) a stranger.
 */
async function assertReferences(workspaceId, projectId, { epicId, assignees }) {
  if (epicId) {
    const epic = await Epic.exists({ _id: epicId, workspaceId, projectId });
    if (!epic) throw new BadRequestError('Epic does not belong to this project');
  }

  if (assignees?.length) {
    const workspace = await Workspace.findById(workspaceId).select('members.userId');
    const memberIds = new Set(workspace.members.map((m) => m.userId.toString()));
    const outsiders = assignees.filter((id) => !memberIds.has(id.toString()));
    if (outsiders.length) {
      throw new BadRequestError('All assignees must be members of this workspace');
    }
  }
}

function notifyAssignees({ assigneeIds, actorId, task, workspaceId }) {
  for (const assigneeId of assigneeIds) {
    if (actorId && assigneeId.toString() === actorId.toString()) continue; // no self-pings
    notifyTaskAssigned({
      assigneeId,
      workspaceId,
      taskTitle: task.title,
      projectId: task.projectId,
      taskId: task._id,
      actorId,
    }).catch((err) =>
      logger.error('Failed to send assignment notification', { error: err.message }),
    );
  }
}

export async function getTasks(projectId, workspaceId, filters = {}) {
  const { status, priority, assignee, epicId, search, page = 1, limit = 50 } = filters;

  const query = { projectId, workspaceId };
  if (status) query.status = status;
  if (priority) query.priority = priority;
  if (assignee) query.assignees = assignee;
  if (epicId) query.epicId = epicId;
  if (search) query.$or = textFilter(search);

  const [tasks, total] = await Promise.all([
    Task.find(query)
      .populate('assignees', 'name avatar email')
      .populate('epicId', 'title color')
      .populate('createdBy', 'name avatar')
      .sort({ status: 1, position: 1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Task.countDocuments(query),
  ]);

  return { tasks, total, page, limit };
}

export async function getTasksGrouped(projectId, workspaceId, filters = {}) {
  const { tasks } = await getTasks(projectId, workspaceId, {
    ...filters,
    page: 1,
    limit: 500,
  });

  const grouped = Object.fromEntries(STATUSES.map((s) => [s, []]));
  for (const task of tasks) grouped[task.status].push(task);
  return grouped;
}

export async function createTask(projectId, workspaceId, userId, data) {
  const Project = await getProjectModel();
  const project = await Project.findOne({ _id: projectId, workspaceId });
  if (!project) throw new NotFoundError('Project');

  await assertReferences(workspaceId, projectId, data);

  const lastTask = await Task.findOne({
    projectId,
    status: data.status ?? 'todo',
  }).sort({ position: -1 });
  const position = lastTask ? lastTask.position + 1000 : 1000;

  const task = await Task.create({
    ...data,
    projectId,
    workspaceId,
    createdBy: userId,
    position,
    completedAt: data.status === 'done' ? new Date() : null,
  });

  await task.populate([
    { path: 'assignees', select: 'name avatar email' },
    { path: 'epicId', select: 'title color' },
    { path: 'createdBy', select: 'name avatar' },
  ]);

  logger.info('Task created', { taskId: task._id, projectId });
  emitToProject(projectId.toString(), 'task:created', { task });

  notifyAssignees({
    assigneeIds: data.assignees ?? [],
    actorId: userId,
    task,
    workspaceId,
  });

  return task;
}

export async function getTask(taskId, workspaceId) {
  const task = await Task.findOne({ _id: taskId, workspaceId })
    .populate('assignees', 'name avatar email')
    .populate('epicId', 'title color')
    .populate('createdBy', 'name avatar');

  if (!task) throw new NotFoundError('Task');
  return task;
}

export async function updateTask(taskId, workspaceId, data, actorId = null) {
  const task = await Task.findOne({ _id: taskId, workspaceId });
  if (!task) throw new NotFoundError('Task');
  const projectId = task.projectId.toString();

  await assertReferences(workspaceId, task.projectId, data);

  // Work out who is newly assigned *before* overwriting.
  const previous = new Set(task.assignees.map((id) => id.toString()));
  const added = (data.assignees ?? []).filter((id) => !previous.has(id.toString()));

  Object.assign(task, data);
  await task.save();

  await task.populate([
    { path: 'assignees', select: 'name avatar email' },
    { path: 'epicId', select: 'title color' },
    { path: 'createdBy', select: 'name avatar' },
  ]);

  notifyAssignees({ assigneeIds: added, actorId, task, workspaceId });
  emitToProject(projectId, 'task:updated', { task });

  return task;
}

export async function deleteTask(taskId, workspaceId, userId, userRole) {
  const task = await Task.findOne({ _id: taskId, workspaceId });
  if (!task) throw new NotFoundError('Task');

  const isCreator = task.createdBy.toString() === userId.toString();
  const canDelete = isCreator || ['owner', 'admin'].includes(userRole);
  if (!canDelete) {
    throw new ForbiddenError('Only the task creator or admins can delete tasks');
  }

  const projectId = task.projectId.toString(); // was undefined -> ReferenceError after the delete
  await Comment.deleteMany({ taskId: task._id });
  await task.deleteOne();

  emitToProject(projectId, 'task:deleted', { taskId: taskId.toString() });
  logger.info('Task deleted', { taskId, workspaceId });
}

export async function reorderTasks(updates, projectId, workspaceId) {
  if (!updates?.length) throw new BadRequestError('No updates provided');

  const Project = await getProjectModel();
  const project = await Project.findOne({ _id: projectId, workspaceId });
  if (!project) throw new NotFoundError('Project');

  // bulkWrite bypasses the model's pre-save hook, which is what maintains
  // `completedAt`. Without this, cards dragged into "Done" never got a
  // completion date, so the analytics charts silently ignored them.
  const bulkOps = updates.map(({ taskId, status, position }) => ({
    updateOne: {
      filter: { _id: taskId, projectId, workspaceId },
      update: [
        {
          $set: {
            status,
            position,
            completedAt:
              status === 'done' ? { $ifNull: ['$completedAt', '$$NOW'] } : null,
            updatedAt: '$$NOW',
          },
        },
      ],
    },
  }));

  await Task.bulkWrite(bulkOps);

  emitToProject(projectId.toString(), 'task:reordered', { updates });
  logger.info('Tasks reordered', { projectId, updateCount: updates.length });
}

export async function searchTasks(workspaceId, query) {
  if (!query || query.length < 2) return [];

  return Task.find({ workspaceId, $or: textFilter(query) })
    .select('title status priority projectId epicId')
    .populate('epicId', 'title color')
    .limit(20);
}

export async function paginatedSearch(workspaceId, query, page = 1, limit = 20) {
  if (!query || query.length < 2) {
    return { tasks: [], total: 0, page, limit };
  }

  const filter = { workspaceId, $or: textFilter(query) };

  const [tasks, total] = await Promise.all([
    Task.find(filter)
      .select('title status priority projectId epicId dueDate assignees')
      .populate('assignees', 'name avatar')
      .populate('epicId', 'title color')
      .populate('projectId', 'name emoji')
      .sort({ updatedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Task.countDocuments(filter),
  ]);

  return { tasks, total, page, limit };
}
