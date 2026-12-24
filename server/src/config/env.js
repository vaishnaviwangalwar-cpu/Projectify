import { config } from 'dotenv';
config({ quiet: true });

const nodeEnv = process.env.NODE_ENV ?? 'development';
const isProduction = nodeEnv === 'production';
const isTest = nodeEnv === 'test';

// Deterministic defaults so the test-suite runs with zero configuration.
if (isTest) {
  process.env.MONGODB_URI ??= 'mongodb://127.0.0.1:27017/projectify_test';
  process.env.JWT_ACCESS_SECRET ??= 'test-access-secret-test-access-secret-0123456789';
  process.env.JWT_REFRESH_SECRET ??= 'test-refresh-secret-test-refresh-secret-012345678';
  process.env.CLIENT_URL ??= 'http://localhost:5173';
}

// Only what the app genuinely cannot run without.
// REDIS_URL and GOOGLE_* are optional: without them the app falls back to an
// in-memory rate limiter and disables "Sign in with Google".
const required = ['MONGODB_URI', 'JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'];
const missing = required.filter((key) => !process.env[key]);
if (missing.length) {
  throw new Error(
    `Missing required environment variable(s): ${missing.join(', ')}. ` +
      'Copy server/.env.example to server/.env and fill them in.',
  );
}

if (process.env.JWT_ACCESS_SECRET === process.env.JWT_REFRESH_SECRET) {
  throw new Error('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be different');
}
if (isProduction) {
  for (const key of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET']) {
    if (process.env[key].length < 32) {
      throw new Error(`${key} must be at least 32 characters in production`);
    }
  }
  if (!process.env.CLIENT_URL) {
    throw new Error('CLIENT_URL is required in production (used for CORS and links)');
  }
}

const int = (value, fallback) => {
  const n = parseInt(value, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

const googleConfigured = Boolean(
  process.env.GOOGLE_CLIENT_ID &&
    process.env.GOOGLE_CLIENT_SECRET &&
    process.env.GOOGLE_CALLBACK_URL,
);

export const env = {
  nodeEnv,
  isProduction,
  isTest,
  port: int(process.env.PORT, 5000),
  mongoUri: process.env.MONGODB_URI,
  redisUrl: process.env.REDIS_URL || null,
  // Exact browser origin for CORS: no trailing slash.
  clientUrl: (process.env.CLIENT_URL ?? 'http://localhost:5173').replace(/\/+$/, ''),
  jwt: {
    accessSecret: process.env.JWT_ACCESS_SECRET,
    refreshSecret: process.env.JWT_REFRESH_SECRET,
    accessExpiresIn: '15m',
    refreshExpiresIn: '7d',
  },
  // Frontend and API on different sites (e.g. Vercel + Render) need
  // SameSite=None (which requires HTTPS) or the browser drops the auth cookies.
  // Same-site setups (app.example.com + api.example.com) can set 'lax'.
  cookieSameSite: ['lax', 'strict', 'none'].includes(process.env.COOKIE_SAMESITE)
    ? process.env.COOKIE_SAMESITE
    : isProduction
      ? 'none'
      : 'lax',
  google: {
    enabled: googleConfigured,
    clientId: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    callbackUrl: process.env.GOOGLE_CALLBACK_URL,
  },
  rateLimit: {
    enabled: !isTest && process.env.RATE_LIMIT_DISABLED !== 'true',
    authMax: int(process.env.RATE_LIMIT_AUTH_MAX, 10), // failed logins / 15 min
    apiMax: int(process.env.RATE_LIMIT_API_MAX, 120), // per minute
    globalMax: int(process.env.RATE_LIMIT_GLOBAL_MAX, 1000), // per 15 min
  },
  mail: {
    smtpUrl: process.env.SMTP_URL || null,
    from: process.env.MAIL_FROM ?? 'Projectify <no-reply@projectify.local>',
  },
  passwordResetTtlMs: 60 * 60 * 1000, // 1 hour
};
