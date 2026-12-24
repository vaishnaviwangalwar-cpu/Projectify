import request from 'supertest';
import { app } from '../../src/app.js';
import { User } from '../../src/features/auth/auth.model.js';
import { Workspace } from '../../src/features/workspace/workspace.model.js';
import { Project } from '../../src/features/projects/projects.model.js';
import { Task } from '../../src/features/tasks/tasks.model.js';

let counter = 0;
const unique = () => `${Date.now()}_${++counter}`;

export const CSRF = { 'X-Requested-With': 'XMLHttpRequest' };

export async function loginAs(email, password = 'Test@1234') {
  const res = await request(app)
    .post('/api/auth/login')
    .set(CSRF)
    .send({ email, password });
  if (res.status !== 200) {
    throw new Error(`Test login failed (${res.status}): ${JSON.stringify(res.body)}`);
  }
  return res.headers['set-cookie'];
}

// Creates a user + their own workspace, logs in, returns the handles.
export async function createUserAndLogin(overrides = {}) {
  const email = overrides.email ?? `user_${unique()}@test.com`;
  const password = overrides.password ?? 'Test@1234';

  const user = await User.create({
    name: overrides.name ?? 'Test User',
    email,
    password, // plain text: the User model hashes it in pre('save')
    isVerified: true,
  });

  const workspace = await Workspace.create({
    name: overrides.workspaceName ?? 'Test Workspace',
    slug: `test-ws-${unique()}`,
    createdBy: user._id,
    members: [{ userId: user._id, role: overrides.role ?? 'owner' }],
  });

  const cookie = await loginAs(email, password);

  return {
    cookie,
    userId: user._id.toString(),
    workspaceId: workspace._id.toString(),
    workspace,
    user,
    email,
    password,
  };
}

// Creates another user, adds them to `workspaceId` with `role`, logs them in.
export async function addMemberAndLogin(workspaceId, role = 'member', overrides = {}) {
  const email = overrides.email ?? `member_${unique()}@test.com`;
  const user = await User.create({
    name: overrides.name ?? `Member ${role}`,
    email,
    password: 'Test@1234',
    isVerified: true,
  });
  await Workspace.findByIdAndUpdate(workspaceId, {
    $push: { members: { userId: user._id, role } },
  });
  const cookie = await loginAs(email);
  return { cookie, user, userId: user._id.toString(), email };
}

export async function createProject(workspaceId, createdBy, name = 'Test Project') {
  return Project.create({ workspaceId, name, emoji: '📋', status: 'active', createdBy });
}

export async function createTask(projectId, workspaceId, createdBy, extra = {}) {
  return Task.create({
    title: 'Test Task',
    status: 'todo',
    priority: 'none',
    position: 1000,
    projectId,
    workspaceId,
    createdBy,
    ...extra,
  });
}

// supertest request with cookie + CSRF header + JSON
export function authedRequest(method, url, cookie) {
  if (!cookie) throw new Error('authedRequest received an undefined or empty cookie');
  return request(app)[method](url).set('Cookie', cookie).set(CSRF);
}
