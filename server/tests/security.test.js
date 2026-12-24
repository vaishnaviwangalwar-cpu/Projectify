import { describe, it, expect, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import './helpers/setup.js';
import { app } from '../src/app.js';
import {
  createUserAndLogin, addMemberAndLogin, createProject, createTask, authedRequest, CSRF,
} from './helpers/auth.js';
import { Task } from '../src/features/tasks/tasks.model.js';
import { Project } from '../src/features/projects/projects.model.js';
import { Workspace } from '../src/features/workspace/workspace.model.js';
import { sanitizeValue } from '../src/core/middleware/security.js';
import { createLimiter, resetRateLimits } from '../src/core/middleware/rateLimiter.js';
import { errorHandler } from '../src/core/errors/errorHandler.js';

describe('Mass assignment', () => {
  it('PATCH task cannot move a task into another workspace/project or change its author', async () => {
    const a = await createUserAndLogin({ email: 'ma1@test.com' });
    const b = await createUserAndLogin({ email: 'ma2@test.com' });
    const projectA = await createProject(a.workspaceId, a.userId);
    const projectB = await createProject(b.workspaceId, b.userId);
    const task = await createTask(projectA._id, a.workspaceId, a.userId);

    const res = await authedRequest('patch', `/api/workspaces/${a.workspaceId}/tasks/${task._id}`, a.cookie)
      .send({
        title: 'renamed',
        workspaceId: b.workspaceId,
        projectId: projectB._id.toString(),
        createdBy: b.userId,
        position: 99999,
      });

    expect(res.status).toBe(200);
    const fresh = await Task.findById(task._id);
    expect(fresh.title).toBe('renamed');
    expect(fresh.workspaceId.toString()).toBe(a.workspaceId);
    expect(fresh.projectId.toString()).toBe(projectA._id.toString());
    expect(fresh.createdBy.toString()).toBe(a.userId);
    expect(fresh.position).toBe(1000);
  });

  it('PATCH project cannot be re-homed into another tenant', async () => {
    const a = await createUserAndLogin({ email: 'ma3@test.com' });
    const b = await createUserAndLogin({ email: 'ma4@test.com' });
    const project = await createProject(a.workspaceId, a.userId);

    const res = await authedRequest('patch', `/api/workspaces/${a.workspaceId}/projects/${project._id}`, a.cookie)
      .send({ name: 'Mine', workspaceId: b.workspaceId });

    expect(res.status).toBe(200);
    const fresh = await Project.findById(project._id);
    expect(fresh.workspaceId.toString()).toBe(a.workspaceId);
  });

  it('an admin cannot PATCH the workspace to rewrite its member list (privilege escalation)', async () => {
    const owner = await createUserAndLogin({ email: 'ma5@test.com' });
    const admin = await addMemberAndLogin(owner.workspaceId, 'admin');

    const res = await authedRequest('patch', `/api/workspaces/${owner.workspaceId}`, admin.cookie).send({
      name: 'Hijack',
      members: [{ userId: admin.userId, role: 'owner' }],
      createdBy: admin.userId,
    });

    expect(res.status).toBe(200);
    const ws = await Workspace.findById(owner.workspaceId);
    expect(ws.name).toBe('Hijack'); // allowed field applied
    expect(ws.members).toHaveLength(2); // members untouched
    expect(ws.getMemberRole(owner.userId)).toBe('owner');
    expect(ws.getMemberRole(admin.userId)).toBe('admin');
  });
});

describe('Injection & malformed input', () => {
  it('rejects a NoSQL operator object in the login email', async () => {
    await createUserAndLogin({ email: 'victim@test.com' });
    const res = await request(app).post('/api/auth/login').set(CSRF)
      .send({ email: { $ne: null }, password: { $ne: null } });
    expect(res.status).toBe(400);
  });

  it('strips $-operators from query strings instead of passing them to Mongo', async () => {
    const a = await createUserAndLogin({ email: 'inj@test.com' });
    const project = await createProject(a.workspaceId, a.userId);
    await createTask(project._id, a.workspaceId, a.userId);

    const res = await authedRequest(
      'get',
      `/api/workspaces/${a.workspaceId}/projects/${project._id}/tasks/grouped?assignee[$ne]=x&status[$regex]=.`,
      a.cookie,
    );
    // operators are removed -> a normal, unfiltered response (not a 500 / not leaked filter)
    expect(res.status).toBe(200);
    expect(res.body.data.tasks.todo).toHaveLength(1);
  });

  it('sanitizeValue removes $ and dotted keys recursively', () => {
    expect(sanitizeValue({ a: 1, $where: 'x', 'b.c': 2, n: { $gt: 1, ok: [{ $ne: 1, y: 2 }] } }))
      .toEqual({ a: 1, n: { ok: [{ y: 2 }] } });
  });

  it('returns 400 (not 500) for malformed JSON bodies', async () => {
    const res = await request(app).post('/api/auth/login').set(CSRF)
      .set('Content-Type', 'application/json').send('{"email": ');
    expect(res.status).toBe(400);
    expect(res.body.errorCode).toBe('BAD_REQUEST');
  });

  it('returns 400 (not 500) for a malformed workspace id', async () => {
    const a = await createUserAndLogin({ email: 'badid@test.com' });
    const res = await authedRequest('get', '/api/workspaces/not-an-id', a.cookie);
    expect(res.status).toBe(400);
  });
});

describe('CSRF', () => {
  afterEach(() => { delete process.env.CSRF_IN_TESTS; });

  it('rejects state-changing requests without the X-Requested-With header', async () => {
    process.env.CSRF_IN_TESTS = 'true';
    const res = await request(app).post('/api/auth/login').send({ email: 'a@b.co', password: 'x' });
    expect(res.status).toBe(403);
  });

  it('accepts them with the header', async () => {
    process.env.CSRF_IN_TESTS = 'true';
    const res = await request(app).post('/api/auth/login').set(CSRF).send({ email: 'a@b.co', password: 'x' });
    expect(res.status).toBe(401); // got past CSRF, failed on credentials
  });
});

describe('Cookies', () => {
  it('refresh token cookie lives 7 days (it used to be 168 minutes)', async () => {
    const res = await request(app).post('/api/auth/signup').set(CSRF)
      .send({ name: 'Cookie Test', email: 'cookie@test.com', password: 'Test@1234' });
    const refresh = res.headers['set-cookie'].find((c) => c.startsWith('refreshToken='));
    expect(refresh).toContain('Max-Age=604800');
    expect(refresh).toContain('Path=/api/auth/refresh');
    expect(refresh).toContain('HttpOnly');
  });
});

describe('Rate limiter', () => {
  function limitedApp(opts) {
    const a = express();
    a.set('trust proxy', true);
    a.post('/x', createLimiter({ force: true, ...opts }), (req, res) => res.status(req.body?.fail ? 401 : 200).json({}));
    a.use(errorHandler);
    return a;
  }

  it('blocks after `max` hits and sets Retry-After', async () => {
    resetRateLimits();
    const a = limitedApp({ windowMs: 60_000, max: 3, prefix: 't1' });
    for (let i = 0; i < 3; i += 1) expect((await request(a).post('/x')).status).toBe(200);
    const blocked = await request(a).post('/x');
    expect(blocked.status).toBe(429);
    expect(blocked.headers['retry-after']).toBeDefined();
  });

  it('skipSuccessful only counts failures — good logins never lock a user out', async () => {
    resetRateLimits();
    const a = limitedApp({ windowMs: 60_000, max: 2, prefix: 't2', skipSuccessful: true });
    a.use(express.json());
    for (let i = 0; i < 6; i += 1) {
      expect((await request(a).post('/x')).status).toBe(200);
    }
  });

  it('GET /auth/me is not throttled by the credential limiter', async () => {
    const u = await createUserAndLogin({ email: 'many@test.com' });
    for (let i = 0; i < 25; i += 1) {
      const res = await request(app).get('/api/auth/me').set('Cookie', u.cookie).set(CSRF);
      expect(res.status).toBe(200);
    }
  });
});
