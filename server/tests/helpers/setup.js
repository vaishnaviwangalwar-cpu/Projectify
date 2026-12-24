import { beforeAll, afterAll, afterEach } from 'vitest';
import { startDb, stopDb, clearDb } from './db.js';
import { outbox } from '../../src/core/mail/mailer.js';

beforeAll(async () => {
  await startDb();
});

afterEach(async () => {
  await clearDb(); // wipe all collections between tests
  outbox.length = 0;
});

afterAll(async () => {
  await stopDb();
});
