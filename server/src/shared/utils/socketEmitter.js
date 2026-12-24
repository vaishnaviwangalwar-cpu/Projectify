import { tryGetIO } from '../../config/socket.js';
import { logger } from '../../core/logger/logger.js';

// Real-time delivery is best-effort: a socket problem must never fail the
// HTTP request that triggered it.
function emit(room, event, payload) {
  try {
    const io = tryGetIO();
    if (!io) return; // not initialised (unit tests, scripts such as the seeder)
    io.to(room).emit(event, payload);
  } catch (error) {
    logger.error('Failed to emit socket event', { room, event, error: error.message });
  }
}

export const emitToProject = (projectId, event, payload) =>
  emit(`project:${projectId}`, event, payload);

export const emitToWorkspace = (workspaceId, event, payload) =>
  emit(`workspace:${workspaceId}`, event, payload);

export const emitToUser = (userId, event, payload) =>
  emit(`user:${userId}`, event, payload);
