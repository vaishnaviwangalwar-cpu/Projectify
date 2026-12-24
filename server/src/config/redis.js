import Redis from 'ioredis';
import { env } from './env.js';
import { logger } from '../core/logger/logger.js';

/**
 * Redis is optional. When REDIS_URL is not set (or Redis is down) the rate
 * limiter transparently uses a per-process in-memory store instead.
 * `redis` is therefore `null` when not configured — always check before use.
 */
export const redis = env.redisUrl && !env.isTest
  ? new Redis(env.redisUrl, {
      maxRetriesPerRequest: 2,
      // Keep trying forever with a capped back-off; the limiter falls back to
      // memory while the connection is down instead of failing requests.
      retryStrategy: (times) => Math.min(times * 500, 5000),
      tls: env.redisUrl.startsWith('rediss://') ? {} : undefined,
      keepAlive: 30000,
      enableAutoPipelining: false,
    })
  : null;

if (redis) {
  redis.on('ready', () => logger.info('Redis ready'));
  redis.on('error', (err) => logger.warn('Redis error', { error: err.message }));
  redis.on('end', () => logger.warn('Redis connection closed'));
}

export const isRedisReady = () => Boolean(redis) && redis.status === 'ready';

/** Wait briefly for Redis at boot, but never block startup on it. */
export async function connectRedis(timeoutMs = 3000) {
  if (!redis) {
    logger.info('REDIS_URL not set — using in-memory rate limiting');
    return false;
  }
  if (isRedisReady()) return true;

  const ready = await new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), timeoutMs);
    redis.once('ready', () => {
      clearTimeout(timer);
      resolve(true);
    });
  });

  if (!ready) {
    logger.warn(
      'Redis not reachable yet — continuing with in-memory rate limiting until it is',
    );
  }
  return ready;
}

export async function disconnectRedis() {
  if (redis) await redis.quit().catch(() => redis.disconnect());
}
