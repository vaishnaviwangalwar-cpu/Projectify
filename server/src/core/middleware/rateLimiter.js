import { redis, isRedisReady } from '../../config/redis.js';
import { env } from '../../config/env.js';
import { RateLimitError } from '../errors/errorTypes.js';
import { logger } from '../logger/logger.js';

// ── Stores ────────────────────────────────────────────────────────
// Redis when available (shared across instances), otherwise a process-local
// Map. The limiter never fails requests because of a store problem.
const memory = new Map(); // key -> { count, resetAt }

const sweep = setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of memory) {
    if (entry.resetAt <= now) memory.delete(key);
  }
}, 60_000);
sweep.unref();

async function hitMemory(key, windowMs) {
  const now = Date.now();
  let entry = memory.get(key);
  if (!entry || entry.resetAt <= now) {
    entry = { count: 0, resetAt: now + windowMs };
    memory.set(key, entry);
  }
  entry.count += 1;
  return { count: entry.count, ttlMs: entry.resetAt - now };
}

async function hitRedis(key, windowMs) {
  const count = await redis.incr(key);
  if (count === 1) await redis.pexpire(key, windowMs);
  let ttlMs = await redis.pttl(key);
  if (ttlMs < 0) {
    // Heal keys that lost their TTL (e.g. crash between INCR and PEXPIRE)
    await redis.pexpire(key, windowMs);
    ttlMs = windowMs;
  }
  return { count, ttlMs };
}

async function hit(key, windowMs) {
  if (isRedisReady()) {
    try {
      return await hitRedis(key, windowMs);
    } catch (err) {
      logger.warn('Redis rate-limit call failed, using memory store', {
        error: err.message,
      });
    }
  }
  return hitMemory(key, windowMs);
}

async function release(key) {
  if (isRedisReady()) {
    try {
      await redis.decr(key);
      return;
    } catch {
      /* fall through to memory */
    }
  }
  const entry = memory.get(key);
  if (entry && entry.count > 0) entry.count -= 1;
}

/** Test helper — wipes the in-memory counters. */
export function resetRateLimits() {
  memory.clear();
}

// ── Limiter factory ───────────────────────────────────────────────
/**
 * @param {object}  o
 * @param {number}  o.windowMs
 * @param {number}  o.max
 * @param {string}  o.prefix
 * @param {boolean} [o.skipSuccessful] only count failed (>=400) responses —
 *                  right for login so honest users are never locked out.
 * @param {boolean} [o.force] ignore RATE_LIMIT_DISABLED (used by tests)
 */
export function createLimiter({ windowMs, max, prefix, skipSuccessful = false, force = false }) {
  return async function limiter(req, res, next) {
    if (!env.rateLimit.enabled && !force) return next();

    // Routers are stacked under shared prefixes; make sure a request is only
    // ever counted once per limiter, however many routers it passes through.
    req._rateLimited ??= new Set();
    if (req._rateLimited.has(prefix)) return next();
    req._rateLimited.add(prefix);

    try {
      const key = `rl:${prefix}:${req.ip}`;
      const { count, ttlMs } = await hit(key, windowMs);

      res.setHeader('RateLimit-Limit', max);
      res.setHeader('RateLimit-Remaining', Math.max(0, max - count));
      res.setHeader('RateLimit-Reset', Math.ceil(ttlMs / 1000));

      if (skipSuccessful) {
        res.on('finish', () => {
          if (res.statusCode < 400) release(key).catch(() => {});
        });
      }

      if (count > max) {
        logger.warn('Rate limit exceeded', { ip: req.ip, path: req.path, prefix });
        res.setHeader('Retry-After', Math.ceil(ttlMs / 1000));
        return next(new RateLimitError());
      }
      return next();
    } catch (err) {
      logger.error('Rate limiting failed — failing open', { error: err.message });
      return next();
    }
  };
}

// ── Tiered limiters ───────────────────────────────────────────────

// Credential endpoints. Login only counts *failed* attempts, so a user who
// signs in successfully 50 times is never throttled but a brute-forcer is.
export const loginLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: env.rateLimit.authMax,
  prefix: 'login',
  skipSuccessful: true,
});

// Account creation & password-reset requests: always counted.
export const signupLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: env.rateLimit.authMax,
  prefix: 'signup',
});

export const passwordResetLimiter = createLimiter({
  windowMs: 60 * 60 * 1000,
  max: 5,
  prefix: 'pwreset',
});

// General authenticated API traffic.
export const apiLimiter = createLimiter({
  windowMs: 60 * 1000,
  max: env.rateLimit.apiMax,
  prefix: 'api',
});

// Last line of defence for everything.
export const globalLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: env.rateLimit.globalMax,
  prefix: 'global',
});
