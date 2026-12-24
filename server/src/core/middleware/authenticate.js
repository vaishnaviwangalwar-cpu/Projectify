import asyncHandler from 'express-async-handler';
import { verifyAccessToken } from '../../shared/utils/jwt.js';
import { UnauthorizedError, ForbiddenError } from '../errors/errorTypes.js';
import { User } from '../../features/auth/auth.model.js';

export const authenticate = asyncHandler(async (req, res, next) => {
  // Several routers share the /api/workspaces prefix; authenticate once.
  if (req.user) return next();

  const token = req.cookies?.accessToken;
  if (!token) {
    throw new UnauthorizedError('No token provided');
  }

  const decoded = verifyAccessToken(token);

  const user = await User.findById(decoded.userId).select('-password');
  if (!user) {
    throw new UnauthorizedError('User no longer exists');
  }

  // Tokens issued before a password reset / "log out everywhere" are dead.
  if ((decoded.tv ?? 0) !== (user.tokenVersion ?? 0)) {
    throw new UnauthorizedError('Session expired, please sign in again');
  }

  req.user = user;
  next();
});

// Role check against the user's role in the *current workspace*
// (requires loadWorkspace to have run first).
export function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.workspaceRole)) {
      throw new ForbiddenError();
    }
    next();
  };
}
