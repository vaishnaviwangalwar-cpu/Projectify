import { Comment } from './comment.model.js';
import { Task } from '../tasks/tasks.model.js';
import { NotFoundError, ForbiddenError } from '../../core/errors/errorTypes.js';
import { emitToProject } from '../../shared/utils/socketEmitter.js';
import { createNotification } from '../notification/notification.service.js';
import { logger } from '../../core/logger/logger.js';

async function findTask(taskId, workspaceId) {
  const task = await Task.findOne({ _id: taskId, workspaceId });
  if (!task) throw new NotFoundError('Task');
  return task;
}

export async function listComments(taskId, workspaceId, { page = 1, limit = 50 } = {}) {
  await findTask(taskId, workspaceId);

  const filter = { taskId, workspaceId };
  const [comments, total] = await Promise.all([
    Comment.find(filter)
      .sort({ createdAt: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('authorId', 'name avatar'),
    Comment.countDocuments(filter),
  ]);

  return { comments, total, page, limit };
}

export async function createComment(taskId, workspaceId, author, body) {
  const task = await findTask(taskId, workspaceId);

  const comment = await Comment.create({
    taskId,
    projectId: task.projectId,
    workspaceId,
    authorId: author._id,
    body,
  });
  await Task.updateOne({ _id: taskId }, { $inc: { commentCount: 1 } });
  await comment.populate('authorId', 'name avatar');

  emitToProject(task.projectId.toString(), 'comment:created', {
    taskId: task._id.toString(),
    comment,
  });

  // Tell the people with a stake in the task — never the author themself.
  const recipients = new Set(
    [task.createdBy, ...task.assignees].map((id) => id.toString()),
  );
  recipients.delete(author._id.toString());

  const preview = body.length > 80 ? `${body.slice(0, 77)}...` : body;
  for (const userId of recipients) {
    createNotification({
      userId,
      workspaceId,
      type: 'comment_added',
      title: 'New comment',
      message: `${author.name} commented on "${task.title}": ${preview}`,
      meta: { taskId: task._id, projectId: task.projectId, actorId: author._id },
    }).catch((err) =>
      logger.error('Failed to send comment notification', { error: err.message }),
    );
  }

  return comment;
}

export async function updateComment(commentId, taskId, workspaceId, userId, body) {
  const comment = await Comment.findOne({ _id: commentId, taskId, workspaceId });
  if (!comment) throw new NotFoundError('Comment');

  // Editing rewrites what someone said, so it is strictly author-only.
  if (comment.authorId.toString() !== userId.toString()) {
    throw new ForbiddenError('You can only edit your own comments');
  }

  comment.body = body;
  comment.editedAt = new Date();
  await comment.save();
  await comment.populate('authorId', 'name avatar');

  emitToProject(comment.projectId.toString(), 'comment:updated', {
    taskId: taskId.toString(),
    comment,
  });
  return comment;
}

export async function deleteComment(commentId, taskId, workspaceId, userId, role) {
  const comment = await Comment.findOne({ _id: commentId, taskId, workspaceId });
  if (!comment) throw new NotFoundError('Comment');

  const isAuthor = comment.authorId.toString() === userId.toString();
  if (!isAuthor && !['owner', 'admin'].includes(role)) {
    throw new ForbiddenError('Only the author or an admin can delete this comment');
  }

  await comment.deleteOne();
  await Task.updateOne(
    { _id: taskId, commentCount: { $gt: 0 } },
    { $inc: { commentCount: -1 } },
  );

  emitToProject(comment.projectId.toString(), 'comment:deleted', {
    taskId: taskId.toString(),
    commentId: commentId.toString(),
  });
}
