import asyncHandler from 'express-async-handler';
import * as commentService from './comment.service.js';
import { sendSuccess, sendCreated, sendPagination } from '../../shared/utils/response.js';

export const listCommentsController = asyncHandler(async (req, res) => {
  const result = await commentService.listComments(
    req.params.taskId,
    req.workspace._id,
    req.query,
  );
  sendPagination(res, result.comments, result);
});

export const createCommentController = asyncHandler(async (req, res) => {
  const comment = await commentService.createComment(
    req.params.taskId,
    req.workspace._id,
    req.user,
    req.body.body,
  );
  sendCreated(res, { comment }, 'Comment added');
});

export const updateCommentController = asyncHandler(async (req, res) => {
  const comment = await commentService.updateComment(
    req.params.commentId,
    req.params.taskId,
    req.workspace._id,
    req.user._id,
    req.body.body,
  );
  sendSuccess(res, { comment }, 'Comment updated');
});

export const deleteCommentController = asyncHandler(async (req, res) => {
  await commentService.deleteComment(
    req.params.commentId,
    req.params.taskId,
    req.workspace._id,
    req.user._id,
    req.workspaceRole,
  );
  sendSuccess(res, null, 'Comment deleted');
});
