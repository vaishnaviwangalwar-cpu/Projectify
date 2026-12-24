import { apiClient } from '../../../core/api/client.js';
import { ENDPOINTS } from '../../../core/api/endpoints.js';

export const commentService = {
  list: async ({ workspaceId, taskId }) => {
    const res = await apiClient.get(
      ENDPOINTS.comments.list(workspaceId, taskId),
      { params: { limit: 100 } },
    );
    return res.data.data; // Comment[]
  },

  create: async ({ workspaceId, taskId, body }) => {
    const res = await apiClient.post(
      ENDPOINTS.comments.list(workspaceId, taskId),
      { body },
    );
    return res.data.data.comment;
  },

  update: async ({ workspaceId, taskId, commentId, body }) => {
    const res = await apiClient.patch(
      ENDPOINTS.comments.byId(workspaceId, taskId, commentId),
      { body },
    );
    return res.data.data.comment;
  },

  remove: async ({ workspaceId, taskId, commentId }) => {
    await apiClient.delete(
      ENDPOINTS.comments.byId(workspaceId, taskId, commentId),
    );
  },
};
