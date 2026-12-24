import { Workspace } from './workspace.model.js';
import { User } from '../auth/auth.model.js';
import { Project } from '../projects/projects.model.js';
import { Epic } from '../projects/epic.model.js';
import { Task } from '../tasks/tasks.model.js';
import { Comment } from '../comments/comment.model.js';
import { Notification } from '../notification/notification.model.js';
import {
  ConflictError,
  NotFoundError,
  ForbiddenError,
  BadRequestError,
} from '../../core/errors/errorTypes.js';
import { logger } from '../../core/logger/logger.js';
import { emitToWorkspace } from '../../shared/utils/socketEmitter.js';
import { evictUserFromWorkspace } from '../../config/socket.js';
import { createNotification } from '../notification/notification.service.js';

function generateSlug(name) {
  const base = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-') || 'workspace';
  const suffix = Math.random().toString(36).slice(2, 8);
  return `${base}-${suffix}`;
}

export async function createWorkspace(userId, { name, description }) {
  // The slug has a unique index; retry on the (rare) random-suffix collision.
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      const workspace = await Workspace.create({
        name,
        slug: generateSlug(name),
        description,
        createdBy: userId,
        members: [{ userId, role: 'owner' }],
      });
      logger.info('Workspace created', { workspaceId: workspace._id, userId });
      return workspace;
    } catch (err) {
      if (err.code !== 11000 || attempt === 4) throw err;
    }
  }
}

export async function getUserWorkspaces(userId) {
  return Workspace.find({ 'members.userId': userId })
    .select('name slug description logo members createdAt')
    .populate('members.userId', 'name email avatar')
    .sort({ createdAt: -1 });
}

// workspace is already loaded and attached by loadWorkspace middleware
export function getWorkspace(workspace) {
  return workspace;
}

export async function updateWorkspace(workspace, updates) {
  Object.assign(workspace, updates);
  await workspace.save();
  return workspace;
}

export async function deleteWorkspace(workspace, userId) {
  if (workspace.getMemberRole(userId) !== 'owner') {
    throw new ForbiddenError('Only the owner can delete this workspace');
  }

  // Children first, workspace last: if anything fails midway the workspace is
  // still there and the owner can simply retry (no orphaned, unreachable data).
  const workspaceId = workspace._id;
  await Promise.all([
    Comment.deleteMany({ workspaceId }),
    Task.deleteMany({ workspaceId }),
    Epic.deleteMany({ workspaceId }),
    Project.deleteMany({ workspaceId }),
    Notification.deleteMany({ workspaceId }),
  ]);
  await workspace.deleteOne();

  logger.info('Workspace deleted', { workspaceId, userId });
}

export async function inviteMember(workspace, { email, role }, actorId) {
  const userToInvite = await User.findOne({ email });
  if (!userToInvite) {
    throw new NotFoundError('No account found with that email');
  }

  if (workspace.isMember(userToInvite._id)) {
    throw new ConflictError('User is already a member of this workspace');
  }

  workspace.members.push({ userId: userToInvite._id, role });
  await workspace.save();

  logger.info('Member invited', {
    workspaceId: workspace._id,
    invitedUserId: userToInvite._id,
    role,
  });

  const member = {
    userId: { ...userToInvite.toSafeObject(), _id: userToInvite._id },
    role,
    joinedAt: new Date(),
  };

  emitToWorkspace(workspace._id.toString(), 'member:joined', { member });

  createNotification({
    userId: userToInvite._id,
    workspaceId: workspace._id,
    type: 'member_joined',
    title: 'Added to a workspace',
    message: `You were added to "${workspace.name}" as ${role}`,
    meta: { actorId },
  }).catch((err) =>
    logger.error('Failed to send invite notification', { error: err.message }),
  );

  return member;
}

export async function updateMemberRole(workspace, memberId, newRole, requesterId) {
  const targetMember = workspace.members.find(
    (m) => m.userId.toString() === memberId,
  );
  if (!targetMember) throw new NotFoundError('Member not found in workspace');

  if (targetMember.role === 'owner') {
    throw new ForbiddenError('Cannot change the role of the workspace owner');
  }
  if (memberId === requesterId.toString()) {
    throw new BadRequestError('You cannot change your own role');
  }

  // Admins may manage members, but only the owner may touch another admin —
  // otherwise two admins could demote each other.
  const requesterRole = workspace.getMemberRole(requesterId);
  if (targetMember.role === 'admin' && requesterRole !== 'owner') {
    throw new ForbiddenError('Only the owner can change an admin\u2019s role');
  }

  targetMember.role = newRole;
  await workspace.save();
  return targetMember;
}

export async function removeMember(workspace, memberId, requesterId) {
  const targetMember = workspace.members.find(
    (m) => m.userId.toString() === memberId,
  );
  if (!targetMember) throw new NotFoundError('Member not found in workspace');

  if (targetMember.role === 'owner') {
    throw new ForbiddenError('Cannot remove the workspace owner');
  }

  const requesterRole = workspace.getMemberRole(requesterId);
  const isSelf = memberId === requesterId.toString();

  if (!isSelf) {
    if (!['owner', 'admin'].includes(requesterRole)) {
      throw new ForbiddenError('You do not have permission to remove members');
    }
    if (targetMember.role === 'admin' && requesterRole !== 'owner') {
      throw new ForbiddenError('Only the owner can remove an admin');
    }
  }

  workspace.members = workspace.members.filter(
    (m) => m.userId.toString() !== memberId,
  );
  await workspace.save();

  // Tidy up after the departed member.
  await Task.updateMany(
    { workspaceId: workspace._id, assignees: memberId },
    { $pull: { assignees: memberId } },
  );

  const workspaceId = workspace._id.toString();
  emitToWorkspace(workspaceId, 'member:removed', { userId: memberId });
  await evictUserFromWorkspace(memberId, workspaceId);

  if (!isSelf) {
    createNotification({
      userId: memberId,
      workspaceId: workspace._id,
      type: 'member_removed',
      title: 'Removed from a workspace',
      message: `You were removed from "${workspace.name}"`,
      meta: { actorId: requesterId },
    }).catch((err) =>
      logger.error('Failed to send removal notification', { error: err.message }),
    );
  }

  logger.info('Member removed', { workspaceId: workspace._id, memberId });
}
