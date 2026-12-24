import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { commentService } from '../services/commentService.js';

export const commentKeys = {
  all: ['comments'],
  list: (workspaceId, taskId) => [...commentKeys.all, workspaceId, taskId],
};

export function useComments(workspaceId, taskId) {
  return useQuery({
    queryKey: commentKeys.list(workspaceId, taskId),
    queryFn: () => commentService.list({ workspaceId, taskId }),
    enabled: !!workspaceId && !!taskId,
  });
}

function useCommentMutation(mutationFn, workspaceId, taskId, fallbackError) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => {
      // The server also pushes comment:* events, which covers other viewers.
      queryClient.invalidateQueries({
        queryKey: commentKeys.list(workspaceId, taskId),
      });
    },
    onError: (error) =>
      toast.error(error.response?.data?.message ?? fallbackError),
  });
}

export const useAddComment = (w, t) =>
  useCommentMutation(commentService.create, w, t, 'Could not add comment');
export const useEditComment = (w, t) =>
  useCommentMutation(commentService.update, w, t, 'Could not edit comment');
export const useDeleteComment = (w, t) =>
  useCommentMutation(commentService.remove, w, t, 'Could not delete comment');
