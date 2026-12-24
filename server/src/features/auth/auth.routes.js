import { Router } from 'express';
import passport from 'passport';
import { validate } from '../../core/middleware/validate.js';
import { authenticate } from '../../core/middleware/authenticate.js';
import {
  loginLimiter,
  signupLimiter,
  passwordResetLimiter,
} from '../../core/middleware/rateLimiter.js';
import {
  signupSchema,
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
} from './auth.schema.js';
import {
  signupController,
  loginController,
  getMeController,
  logoutController,
  logoutAllController,
  refreshController,
  forgotPasswordController,
  resetPasswordController,
  googleCallbackController,
} from './auth.controller.js';
import { env } from '../../config/env.js';

const router = Router();

// Brute-force protection only where credentials are guessed or accounts are
// created. (It used to wrap the whole router, which throttled /me and /refresh
// — i.e. ordinary page loads — after 10 hits.)
router.post('/signup', signupLimiter, validate(signupSchema), signupController);
router.post('/login', loginLimiter, validate(loginSchema), loginController);
router.post('/refresh', refreshController);
router.post('/logout', authenticate, logoutController);
router.post('/logout-all', authenticate, logoutAllController);
router.get('/me', authenticate, getMeController);

router.post(
  '/forgot-password',
  passwordResetLimiter,
  validate(forgotPasswordSchema),
  forgotPasswordController,
);
router.post(
  '/reset-password',
  passwordResetLimiter,
  validate(resetPasswordSchema),
  resetPasswordController,
);

// Google OAuth — only wired up when credentials are configured.
if (env.google.enabled) {
  router.get(
    '/google',
    passport.authenticate('google', { scope: ['profile', 'email'], session: false }),
  );
  router.get(
    '/google/callback',
    passport.authenticate('google', {
      session: false,
      failureRedirect: `${env.clientUrl}/login?error=google_failed`,
    }),
    googleCallbackController,
  );
} else {
  router.get(['/google', '/google/callback'], (req, res) => {
    res.status(501).json({
      success: false,
      errorCode: 'NOT_CONFIGURED',
      message: 'Google sign-in is not configured on this server',
    });
  });
}

export { router as authRouter };
