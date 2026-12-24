import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import passport from 'passport';
import mongoose from 'mongoose';

import { env } from './config/env.js';
import { errorHandler } from './core/errors/errorHandler.js';
import { globalLimiter } from './core/middleware/rateLimiter.js';
import { hppConfig, sanitizeInput } from './core/middleware/security.js';
import { csrfProtection } from './core/middleware/csrfProtection.js';
import { requestLogger } from './core/middleware/requestLogger.js';

import './config/passport.js';

import { authRouter } from './features/auth/auth.routes.js';
import { workspaceRouter } from './features/workspace/workspace.routes.js';
import { projectRouter } from './features/projects/projects.routes.js';
import { commentRouter } from './features/comments/comment.routes.js';
import { taskRouter } from './features/tasks/tasks.routes.js';
import { analyticsRouter } from './features/analytics/analytics.routes.js';
import { notificationRouter } from './features/notification/notification.routes.js';

const app = express();

// Behind a reverse proxy (Render, Fly, nginx...) req.ip must come from
// X-Forwarded-For or every client shares one rate-limit bucket.
if (env.isProduction) {
  app.set('trust proxy', 1);
}
app.disable('x-powered-by');

// ── Security & parsing ────────────────────────────────────────────
app.use(helmet());
app.use(
  cors({
    origin: env.clientUrl,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  }),
);

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(cookieParser());
app.use(sanitizeInput);
app.use(hppConfig);
app.use(requestLogger);

app.get('/', (req, res) => {
  res.status(200).json({ success: true, message: 'Projectify API is running' });
});

// ── Health (before rate limiting so probes are never throttled) ───
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.get('/api/health', (req, res) => {
  const dbUp = mongoose.connection.readyState === 1;
  res.status(dbUp ? 200 : 503).json({
    status: dbUp ? 'ok' : 'degraded',
    db: dbUp ? 'up' : 'down',
    uptime: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

app.use(globalLimiter);
app.use(csrfProtection);
app.use(passport.initialize());

// ── Routes ────────────────────────────────────────────────────────
app.use('/api/auth', authRouter);
app.use('/api/workspaces', workspaceRouter);
app.use('/api/workspaces/:workspaceId/projects', projectRouter);
app.use('/api/workspaces/:workspaceId/tasks/:taskId/comments', commentRouter);
app.use('/api/workspaces/:workspaceId', taskRouter);
app.use('/api/workspaces/:workspaceId', analyticsRouter);
app.use('/api/notifications', notificationRouter);

// ── 404 + errors ──────────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({
    success: false,
    errorCode: 'NOT_FOUND',
    message: `Route ${req.method} ${req.path} not found`,
  });
});

app.use(errorHandler);

export { app };
export default app;
