import mongoose from 'mongoose';
import { env } from './env.js';
import { logger } from '../core/logger/logger.js';

export async function connectDB() {
  mongoose.set('strictQuery', true);

  mongoose.connection.on('disconnected', () => {
    logger.warn('MongoDB disconnected — the driver will keep retrying');
  });
  mongoose.connection.on('reconnected', () => logger.info('MongoDB reconnected'));

  try {
    const conn = await mongoose.connect(env.mongoUri, {
      dbName: 'projectify',
      serverSelectionTimeoutMS: 8000,
    });
    logger.info(`MongoDB connected: ${conn.connection.host}`);
  } catch (error) {
    logger.error('MongoDB connection failed', { error: error.message });
    throw error; // server.js logs and exits non-zero
  }
}
