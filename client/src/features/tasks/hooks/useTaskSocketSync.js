import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useSocket } from '../../../core/hooks/useSocket.js';
import { taskKeys } from './useTaskQueries.js';
import { commentKeys } from './useComments.js';

export function useTaskSocketSync(workspaceId, projectId) {
  const { socket } = useSocket();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!socket || !projectId) return;

    socket.emit('project:join', projectId);

    const groupedQueryKey = [
      ...taskKeys.all,
      'grouped',
      workspaceId,
      projectId,
    ];

    function refreshGroupedTasks() {
      queryClient.invalidateQueries({ queryKey: groupedQueryKey });
      queryClient.invalidateQueries({
        queryKey: [...taskKeys.all, 'detail', workspaceId],
      });
    }

    function refreshComments({ taskId } = {}) {
      queryClient.invalidateQueries({
        queryKey: taskId
          ? commentKeys.list(workspaceId, taskId)
          : [...commentKeys.all, workspaceId],
      });
      refreshGroupedTasks(); // keeps the card's comment badge current
    }

    socket.on('task:created', refreshGroupedTasks);
    socket.on('task:updated', refreshGroupedTasks);
    socket.on('task:deleted', refreshGroupedTasks);
    socket.on('task:reordered', refreshGroupedTasks);
    socket.on('comment:created', refreshComments);
    socket.on('comment:updated', refreshComments);
    socket.on('comment:deleted', refreshComments);

    return () => {
      socket.emit('project:leave', projectId);
      socket.off('task:created', refreshGroupedTasks);
      socket.off('task:updated', refreshGroupedTasks);
      socket.off('task:deleted', refreshGroupedTasks);
      socket.off('task:reordered', refreshGroupedTasks);
      socket.off('comment:created', refreshComments);
      socket.off('comment:updated', refreshComments);
      socket.off('comment:deleted', refreshComments);
    };
  }, [socket, projectId, workspaceId, queryClient]);
}
