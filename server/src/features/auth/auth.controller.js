import asyncHandler from 'express-async-handler';
import * as authService from './auth.service.js';
import { sendSuccess, sendCreated } from '../../shared/utils/response.js';
import { env } from '../../config/env.js';

export const signupController = asyncHandler(async (req, res) => {
  const user = await authService.signup(req.body, res);
  sendCreated(res, { user }, 'Account created successfully');
});

export const loginController = asyncHandler(async (req, res) => {
  const user = await authService.login(req.body, res);
  sendSuccess(res, { user }, 'Login successful');
});

export const getMeController = asyncHandler(async (req, res) => {
  const user = await authService.getMe(req.user);
  sendSuccess(res, { user });
});

export const logoutController = asyncHandler(async (req, res) => {
  await authService.logout(res);
  sendSuccess(res, null, 'Logged out successfully');
});

export const logoutAllController = asyncHandler(async (req, res) => {
  await authService.logoutAll(req.user, res);
  sendSuccess(res, null, 'Signed out of all devices');
});

export const refreshController = asyncHandler(async (req, res) => {
  const user = await authService.refresh(req.cookies?.refreshToken, res);
  sendSuccess(res, { user }, 'Token refreshed');
});

export const forgotPasswordController = asyncHandler(async (req, res) => {
  await authService.requestPasswordReset(req.body.email);
  // Same response whether or not the account exists.
  sendSuccess(
    res,
    null,
    'If an account exists for that email, a reset link has been sent',
  );
});

export const resetPasswordController = asyncHandler(async (req, res) => {
  await authService.resetPassword(req.body);
  sendSuccess(res, null, 'Password updated. Please sign in with your new password');
});

export const googleCallbackController = asyncHandler(async (req, res) => {
  await authService.handleGoogleCallback(req.user, res);
  res.redirect(`${env.clientUrl}/dashboard`);
});
