import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { User } from './auth.model.js';
import {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../../shared/utils/jwt.js';
import {
  setAccessTokenCookie,
  setRefreshTokenCookie,
  clearAuthCookies,
} from '../../shared/utils/cookie.js';
import {
  ConflictError,
  UnauthorizedError,
  BadRequestError,
} from '../../core/errors/errorTypes.js';
import { logger } from '../../core/logger/logger.js';
import { env } from '../../config/env.js';
import { sendMail } from '../../core/mail/mailer.js';

function issueTokens(res, user) {
  const payload = { userId: user._id.toString(), tv: user.tokenVersion ?? 0 };
  setAccessTokenCookie(res, signAccessToken(payload));
  setRefreshTokenCookie(res, signRefreshToken(payload));
}

const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');

// A pre-computed hash lets login do the same amount of bcrypt work whether or
// not the e-mail exists, so response time doesn't reveal registered accounts.
const DUMMY_HASH = bcrypt.hashSync('timing-equaliser', 10);

export async function signup({ name, email, password }, res) {
  const existing = await User.findOne({ email });
  if (existing) throw new ConflictError('Email already registered');

  const user = await User.create({ name, email, password });
  logger.info('New user registered', { userId: user._id });

  issueTokens(res, user);
  return user.toSafeObject();
}

export async function login({ email, password }, res) {
  const user = await User.findOne({ email }).select('+password');

  if (!user || !user.password) {
    await bcrypt.compare(password, DUMMY_HASH);
    throw new UnauthorizedError('Invalid email or password');
  }

  if (!(await user.comparePassword(password))) {
    throw new UnauthorizedError('Invalid email or password');
  }

  user.lastLoginAt = new Date();
  await user.save({ validateBeforeSave: false });
  logger.info('User logged in', { userId: user._id });

  issueTokens(res, user);
  return user.toSafeObject();
}

export async function getMe(user) {
  return user.toSafeObject();
}

export async function logout(res) {
  clearAuthCookies(res);
}

/** Revoke every session of the user (all devices), including this one. */
export async function logoutAll(user, res) {
  user.tokenVersion = (user.tokenVersion ?? 0) + 1;
  await user.save({ validateBeforeSave: false });
  clearAuthCookies(res);
  logger.info('All sessions revoked', { userId: user._id });
}

export async function refresh(refreshToken, res) {
  if (!refreshToken) throw new UnauthorizedError('No refresh token provided');

  const decoded = verifyRefreshToken(refreshToken);
  const user = await User.findById(decoded.userId);
  if (!user) throw new UnauthorizedError('User not found');
  if ((decoded.tv ?? 0) !== (user.tokenVersion ?? 0)) {
    throw new UnauthorizedError('Session expired, please sign in again');
  }

  // Sliding session: an active user stays signed in; an idle one is out after 7d.
  issueTokens(res, user);
  return user.toSafeObject();
}

export async function handleGoogleCallback(user, res) {
  user.lastLoginAt = new Date();
  await user.save({ validateBeforeSave: false });
  issueTokens(res, user);
  logger.info('Google OAuth login', { userId: user._id });
}

// ── Password reset ────────────────────────────────────────────────
/**
 * Always resolves without revealing whether the e-mail is registered.
 */
export async function requestPasswordReset(email) {
  const user = await User.findOne({ email });
  if (!user) return;

  const token = crypto.randomBytes(32).toString('hex');
  user.passwordResetToken = sha256(token);
  user.passwordResetExpires = new Date(Date.now() + env.passwordResetTtlMs);
  await user.save({ validateBeforeSave: false });

  const link = `${env.clientUrl}/reset-password?token=${token}`;
  const minutes = Math.round(env.passwordResetTtlMs / 60000);

  await sendMail({
    to: user.email,
    subject: 'Reset your Projectify password',
    text:
      `Hi ${user.name},\n\n` +
      `Use the link below to choose a new password. It expires in ${minutes} minutes.\n\n` +
      `${link}\n\n` +
      'If you did not request this, you can safely ignore this email.',
  });

  logger.info('Password reset requested', { userId: user._id });
}

export async function resetPassword({ token, password }) {
  const user = await User.findOne({
    passwordResetToken: sha256(token),
    passwordResetExpires: { $gt: new Date() },
  }).select('+passwordResetToken +passwordResetExpires');

  if (!user) throw new BadRequestError('Reset link is invalid or has expired');

  user.password = password; // hashed by the pre-save hook
  user.passwordResetToken = null;
  user.passwordResetExpires = null;
  user.tokenVersion = (user.tokenVersion ?? 0) + 1; // sign out all devices
  await user.save();

  logger.info('Password reset completed', { userId: user._id });
}
