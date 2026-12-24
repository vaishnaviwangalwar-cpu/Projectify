import { env } from '../../config/env.js';
import { logger } from '../logger/logger.js';

/**
 * Minimal mail abstraction.
 *  - SMTP_URL set      -> real delivery through nodemailer
 *  - otherwise         -> the message is logged (development convenience)
 *  - NODE_ENV=test     -> messages are captured in `outbox` for assertions
 */
export const outbox = [];

let transportPromise = null;
async function getTransport() {
  if (!env.mail.smtpUrl) return null;
  transportPromise ??= import('nodemailer').then((m) =>
    m.default.createTransport(env.mail.smtpUrl),
  );
  return transportPromise;
}

export async function sendMail({ to, subject, text }) {
  if (env.isTest) {
    outbox.push({ to, subject, text });
    return;
  }

  const transport = await getTransport();
  if (transport) {
    await transport.sendMail({ from: env.mail.from, to, subject, text });
    logger.info('Email sent', { to, subject });
    return;
  }

  // No transport configured. Show the content only outside production — a
  // password-reset link in production logs would be a credential leak.
  if (env.isProduction) {
    logger.warn('SMTP_URL not configured: email not delivered', { to, subject });
  } else {
    logger.info(`✉  [dev mail] to=${to} subject="${subject}"\n${text}`);
  }
}
