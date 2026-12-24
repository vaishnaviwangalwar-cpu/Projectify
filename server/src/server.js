import { createServer } from 'http';
import mongoose from 'mongoose';

import app from './app.js';
import { env } from './config/env.js';
import { connectDB } from './config/db.js';
import { connectRedis, disconnectRedis } from './config/redis.js';
import { initSocket, closeSocket } from './config/socket.js';
import { logger } from './core/logger/logger.js';

async function bootstrap() {
  try {
    await connectDB();
    await connectRedis(); // optional: never blocks start-up for long

    const httpServer = createServer(app);
    initSocket(httpServer);

    httpServer.listen(env.port, () => {
      logger.info(`Server running on port ${env.port} [${env.nodeEnv}]`);
    });

    registerShutdown(httpServer);
    return httpServer;
  } catch (error) {
    logger.error('Failed to start server', { error: error.message, stack: error.stack });
    process.exit(1);
  }
}

// Finish in-flight requests, then close sockets, Redis and Mongo.
function registerShutdown(httpServer) {
  let closing = false;

  const shutdown = async (signal) => {
    if (closing) return;
    closing = true;
    logger.info(`${signal} received — shutting down`);

    const force = setTimeout(() => {
      logger.error('Shutdown timed out, forcing exit');
      process.exit(1);
    }, 10_000);
    force.unref();

    try {
      await closeSocket();
      await new Promise((resolve) => httpServer.close(resolve));
      await disconnectRedis();
      await mongoose.disconnect();
      logger.info('Shutdown complete');
      process.exit(0);
    } catch (err) {
      logger.error('Error during shutdown', { error: err.message });
      process.exit(1);
    }
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled promise rejection', {
    error: reason instanceof Error ? reason.message : String(reason),
    stack: reason instanceof Error ? reason.stack : undefined,
  });
});

bootstrap();
