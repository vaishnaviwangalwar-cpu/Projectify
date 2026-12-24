import { Server } from 'socket.io';
import { parse as parseCookie } from 'cookie';
import mongoose from 'mongoose';
import { verifyAccessToken } from '../shared/utils/jwt.js';
import { User } from '../features/auth/auth.model.js';
import { Workspace } from '../features/workspace/workspace.model.js';
import { Project } from '../features/projects/projects.model.js';
import { logger } from '../core/logger/logger.js';
import { env } from './env.js';

let io = null;

const isObjectId = (v) => typeof v === 'string' && mongoose.Types.ObjectId.isValid(v);
const reply = (ack, payload) => typeof ack === 'function' && ack(payload);

async function isWorkspaceMember(workspaceId, userId) {
  return Boolean(
    await Workspace.exists({ _id: workspaceId, 'members.userId': userId }),
  );
}

/** Attach Socket.io to the HTTP server. */
export function initSocket(httpServer) {
  io = new Server(httpServer, {
    cors: { origin: env.clientUrl, credentials: true },
    pingInterval: 25000,
    pingTimeout: 60000,
  });

  // ── Auth: same JWT as the REST API (HttpOnly cookie or handshake token) ──
  io.use(async (socket, next) => {
    try {
      const cookies = parseCookie(socket.handshake.headers?.cookie ?? '');
      const token = socket.handshake.auth?.token || cookies.accessToken;
      if (!token) return next(new Error('Authentication required'));

      const decoded = verifyAccessToken(token);
      const user = await User.findById(decoded.userId).select(
        'name email avatar tokenVersion',
      );
      if (!user) return next(new Error('User not found'));
      if ((decoded.tv ?? 0) !== (user.tokenVersion ?? 0)) {
        return next(new Error('Session expired'));
      }

      socket.user = user;
      next();
    } catch (error) {
      logger.warn('Socket auth failed', { error: error.message });
      next(new Error('Invalid token'));
    }
  });

  io.on('connection', (socket) => {
    const userId = socket.user._id.toString();
    logger.debug('Socket connected', { socketId: socket.id, userId });

    // Every user gets a private room for notifications.
    socket.join(`user:${userId}`);

    // ── Workspace rooms — members only ────────────────────────────
    socket.on('workspace:join', async (workspaceId, ack) => {
      try {
        if (!isObjectId(workspaceId)) return reply(ack, { ok: false, error: 'Invalid workspace id' });
        if (!(await isWorkspaceMember(workspaceId, userId))) {
          return reply(ack, { ok: false, error: 'Forbidden' });
        }
        await socket.join(`workspace:${workspaceId}`);
        reply(ack, { ok: true });
      } catch (err) {
        logger.error('workspace:join failed', { error: err.message });
        reply(ack, { ok: false, error: 'Internal error' });
      }
    });

    socket.on('workspace:leave', (workspaceId) => {
      if (typeof workspaceId === 'string') socket.leave(`workspace:${workspaceId}`);
    });

    // ── Project rooms — only if you belong to the project's workspace ──
    socket.on('project:join', async (projectId, ack) => {
      try {
        if (!isObjectId(projectId)) return reply(ack, { ok: false, error: 'Invalid project id' });
        const project = await Project.findById(projectId).select('workspaceId').lean();
        if (!project || !(await isWorkspaceMember(project.workspaceId, userId))) {
          // Same answer for "missing" and "not yours": don't leak existence.
          return reply(ack, { ok: false, error: 'Forbidden' });
        }
        await socket.join(`project:${projectId}`);
        reply(ack, { ok: true });
      } catch (err) {
        logger.error('project:join failed', { error: err.message });
        reply(ack, { ok: false, error: 'Internal error' });
      }
    });

    socket.on('project:leave', (projectId) => {
      if (typeof projectId === 'string') socket.leave(`project:${projectId}`);
    });

    socket.on('disconnect', (reason) => {
      logger.debug('Socket disconnected', { socketId: socket.id, userId, reason });
    });

    socket.on('error', (error) => {
      logger.error('Socket error', { socketId: socket.id, error: error.message });
    });
  });

  logger.info('Socket.io initialized');
  return io;
}

/** The Socket.io server, or null before initSocket() (e.g. in unit tests). */
export function tryGetIO() {
  return io;
}

export function getIO() {
  if (!io) throw new Error('Socket.io not initialized');
  return io;
}

/**
 * Kick a user out of every room belonging to a workspace — called when they
 * are removed from it, so they stop receiving that workspace's live events.
 */
export async function evictUserFromWorkspace(userId, workspaceId) {
  if (!io) return;
  const projectIds = await Project.find({ workspaceId }).distinct('_id');
  const rooms = [
    `workspace:${workspaceId}`,
    ...projectIds.map((id) => `project:${id}`),
  ];
  io.in(`user:${userId}`).socketsLeave(rooms);
}

export async function closeSocket() {
  if (!io) return;
  await new Promise((resolve) => io.close(resolve));
  io = null;
}
