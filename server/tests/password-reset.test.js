import { describe, it, expect } from 'vitest';
import request from 'supertest';
import './helpers/setup.js';
import { app } from '../src/app.js';
import { createUserAndLogin, CSRF } from './helpers/auth.js';
import { outbox } from '../src/core/mail/mailer.js';
import { User } from '../src/features/auth/auth.model.js';

const tokenFromMail = (mail) => mail.text.match(/token=([a-f0-9]{64})/)[1];

describe('Password reset', () => {
  it('answers identically for known and unknown e-mail addresses (no enumeration)', async () => {
    await createUserAndLogin({ email: 'known@test.com' });

    const known = await request(app).post('/api/auth/forgot-password').set(CSRF).send({ email: 'known@test.com' });
    const unknown = await request(app).post('/api/auth/forgot-password').set(CSRF).send({ email: 'nobody@test.com' });

    expect(known.status).toBe(200);
    expect(unknown.status).toBe(200);
    expect(known.body.message).toBe(unknown.body.message);
    expect(outbox).toHaveLength(1);
    expect(outbox[0].to).toBe('known@test.com');
  });

  it('stores only a hash of the token', async () => {
    const u = await createUserAndLogin({ email: 'hash@test.com' });
    await request(app).post('/api/auth/forgot-password').set(CSRF).send({ email: 'hash@test.com' });
    const token = tokenFromMail(outbox[0]);

    const stored = await User.findById(u.userId).select('+passwordResetToken');
    expect(stored.passwordResetToken).toBeTruthy();
    expect(stored.passwordResetToken).not.toBe(token);
    expect(stored.passwordResetToken).toHaveLength(64);
  });

  it('resets the password, makes the token single-use and signs out old sessions', async () => {
    const u = await createUserAndLogin({ email: 'reset@test.com' });
    await request(app).post('/api/auth/forgot-password').set(CSRF).send({ email: 'reset@test.com' });
    const token = tokenFromMail(outbox[0]);

    // session created before the reset works...
    expect((await request(app).get('/api/auth/me').set('Cookie', u.cookie)).status).toBe(200);

    const reset = await request(app).post('/api/auth/reset-password').set(CSRF)
      .send({ token, password: 'Brand@New1' });
    expect(reset.status).toBe(200);

    // ...and is revoked afterwards
    expect((await request(app).get('/api/auth/me').set('Cookie', u.cookie)).status).toBe(401);

    // old password no longer works, the new one does
    expect((await request(app).post('/api/auth/login').set(CSRF).send({ email: 'reset@test.com', password: 'Test@1234' })).status).toBe(401);
    expect((await request(app).post('/api/auth/login').set(CSRF).send({ email: 'reset@test.com', password: 'Brand@New1' })).status).toBe(200);

    // single use
    const again = await request(app).post('/api/auth/reset-password').set(CSRF).send({ token, password: 'Another@123' });
    expect(again.status).toBe(400);
  });

  it('rejects expired tokens and weak passwords', async () => {
    const u = await createUserAndLogin({ email: 'expired@test.com' });
    await request(app).post('/api/auth/forgot-password').set(CSRF).send({ email: 'expired@test.com' });
    const token = tokenFromMail(outbox[0]);

    const weak = await request(app).post('/api/auth/reset-password').set(CSRF).send({ token, password: 'weak' });
    expect(weak.status).toBe(400);

    await User.updateOne({ _id: u.userId }, { passwordResetExpires: new Date(Date.now() - 1000) });
    const expired = await request(app).post('/api/auth/reset-password').set(CSRF).send({ token, password: 'Valid@1234' });
    expect(expired.status).toBe(400);
    expect(expired.body.message).toMatch(/invalid or has expired/i);
  });

  it('rejects an unknown token', async () => {
    const res = await request(app).post('/api/auth/reset-password').set(CSRF)
      .send({ token: 'f'.repeat(64), password: 'Valid@1234' });
    expect(res.status).toBe(400);
  });
});

describe('Sessions', () => {
  it('refresh issues fresh cookies; logout-all revokes every session', async () => {
    const u = await createUserAndLogin({ email: 'sessions@test.com' });
    const second = await request(app).post('/api/auth/login').set(CSRF)
      .send({ email: 'sessions@test.com', password: 'Test@1234' });
    const otherDevice = second.headers['set-cookie'];

    const refreshCookie = u.cookie.find((c) => c.startsWith('refreshToken='));
    const refreshed = await request(app).post('/api/auth/refresh').set(CSRF).set('Cookie', refreshCookie);
    expect(refreshed.status).toBe(200);
    expect(refreshed.headers['set-cookie'].join(';')).toContain('accessToken=');

    expect((await request(app).post('/api/auth/logout-all').set(CSRF).set('Cookie', u.cookie)).status).toBe(200);
    expect((await request(app).get('/api/auth/me').set('Cookie', otherDevice)).status).toBe(401);
    expect((await request(app).post('/api/auth/refresh').set(CSRF).set('Cookie', refreshCookie)).status).toBe(401);
  });

  it('Google sign-in reports "not configured" instead of crashing when no credentials are set', async () => {
    const res = await request(app).get('/api/auth/google');
    expect(res.status).toBe(501);
    expect(res.body.errorCode).toBe('NOT_CONFIGURED');
  });
});
