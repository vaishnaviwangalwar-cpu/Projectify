import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { createServer } from 'http';
import { io as Client } from 'socket.io-client';
import { startDb, stopDb, clearDb } from './helpers/db.js';
import { app } from '../src/app.js';
import { initSocket, closeSocket } from '../src/config/socket.js';
import { signAccessToken } from '../src/shared/utils/jwt.js';
import {
  createUserAndLogin, addMemberAndLogin, createProject, authedRequest,
} from './helpers/auth.js';

let httpServer;
let url;
const sockets = [];

beforeAll(async () => {
  await startDb();
  httpServer = createServer(app);
  initSocket(httpServer);
  await new Promise((resolve) => httpServer.listen(0, resolve));
  url = `http://localhost:${httpServer.address().port}`;
});

afterEach(async () => {
  while (sockets.length) sockets.pop().disconnect();
  await clearDb();
});

afterAll(async () => {
  await closeSocket();
  await new Promise((resolve) => httpServer.close(resolve));
  await stopDb();
});

function cookieHeader(userId) {
  return `accessToken=${signAccessToken({ userId: userId.toString(), tv: 0 })}`;
}

async function connect(userId) {
  const socket = Client(url, { extraHeaders: { cookie: cookieHeader(userId) }, autoConnect: false, transports: ['websocket'] });
  sockets.push(socket);
  await new Promise((resolve, reject) => {
    socket.on('connect', resolve);
    socket.on('connect_error', reject);
    socket.connect();
  });
  return socket;
}

const join = (socket, event, id) =>
  new Promise((resolve) => socket.emit(event, id, resolve));

const nextEvent = (socket, event, timeout = 2000) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no "${event}" within ${timeout}ms`)), timeout);
    socket.once(event, (data) => { clearTimeout(timer); resolve(data); });
  });

const noEvent = (socket, event, ms = 600) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve(true), ms);
    socket.once(event, (data) => { clearTimeout(timer); reject(new Error(`unexpected ${event}: ${JSON.stringify(data)}`)); });
  });

describe('Socket.io — authentication', () => {
  it('connects with a valid cookie and rejects anonymous clients', async () => {
    const u = await createUserAndLogin({ email: 'so1@test.com' });
    expect((await connect(u.userId)).connected).toBe(true);

    const anon = Client(url, { autoConnect: false, transports: ['websocket'] });
    sockets.push(anon);
    const err = await new Promise((resolve) => { anon.on('connect_error', resolve); anon.connect(); });
    expect(err.message).toMatch(/authentication/i);
  });
});

describe('Socket.io — room authorization (members only)', () => {
  it('refuses to join a workspace / project you do not belong to', async () => {
    const a = await createUserAndLogin({ email: 'so2@test.com' });
    const b = await createUserAndLogin({ email: 'so3@test.com' });
    const project = await createProject(a.workspaceId, a.userId);

    const sb = await connect(b.userId);
    expect(await join(sb, 'workspace:join', a.workspaceId)).toMatchObject({ ok: false });
    expect(await join(sb, 'project:join', project._id.toString())).toMatchObject({ ok: false });
    expect(await join(sb, 'project:join', 'not-an-id')).toMatchObject({ ok: false });

    const sa = await connect(a.userId);
    expect(await join(sa, 'workspace:join', a.workspaceId)).toEqual({ ok: true });
    expect(await join(sa, 'project:join', project._id.toString())).toEqual({ ok: true });
  });
});

describe('Socket.io — live events from real HTTP requests', () => {
  it('task:created reaches members of the project room and nobody else', async () => {
    const a = await createUserAndLogin({ email: 'so4@test.com' });
    const teammate = await addMemberAndLogin(a.workspaceId, 'member');
    const outsider = await createUserAndLogin({ email: 'so5@test.com' });
    const project = await createProject(a.workspaceId, a.userId);

    const sTeammate = await connect(teammate.userId);
    const sOutsider = await connect(outsider.userId);
    await join(sTeammate, 'project:join', project._id.toString());
    await join(sOutsider, 'project:join', project._id.toString()); // refused

    const received = nextEvent(sTeammate, 'task:created');
    const leaked = noEvent(sOutsider, 'task:created');

    await authedRequest('post', `/api/workspaces/${a.workspaceId}/projects/${project._id}/tasks`, a.cookie)
      .send({ title: 'Live!' });

    expect((await received).task.title).toBe('Live!');
    await expect(leaked).resolves.toBe(true);
  });

  it('comment:created and task:deleted are broadcast to the board', async () => {
    const a = await createUserAndLogin({ email: 'so6@test.com' });
    const project = await createProject(a.workspaceId, a.userId);
    const s = await connect(a.userId);
    await join(s, 'project:join', project._id.toString());

    const created = await authedRequest('post', `/api/workspaces/${a.workspaceId}/projects/${project._id}/tasks`, a.cookie)
      .send({ title: 'T' });
    const taskId = created.body.data.task._id;

    const commentEvent = nextEvent(s, 'comment:created');
    await authedRequest('post', `/api/workspaces/${a.workspaceId}/tasks/${taskId}/comments`, a.cookie).send({ body: 'hello' });
    expect((await commentEvent).comment.body).toBe('hello');

    const deleted = nextEvent(s, 'task:deleted');
    await authedRequest('delete', `/api/workspaces/${a.workspaceId}/tasks/${taskId}`, a.cookie);
    expect((await deleted).taskId).toBe(taskId);
  });

  it('notification:new is delivered only to the addressed user', async () => {
    const a = await createUserAndLogin({ email: 'so7@test.com' });
    const assignee = await addMemberAndLogin(a.workspaceId, 'member');
    const bystander = await addMemberAndLogin(a.workspaceId, 'member');
    const project = await createProject(a.workspaceId, a.userId);

    const sAssignee = await connect(assignee.userId);
    const sBystander = await connect(bystander.userId);
    const got = nextEvent(sAssignee, 'notification:new');
    const leaked = noEvent(sBystander, 'notification:new');

    await authedRequest('post', `/api/workspaces/${a.workspaceId}/projects/${project._id}/tasks`, a.cookie)
      .send({ title: 'For you', assignees: [assignee.userId] });

    expect((await got).notification.type).toBe('task_assigned');
    await expect(leaked).resolves.toBe(true);
  });

  it('a removed member is evicted from the workspace rooms immediately', async () => {
    const a = await createUserAndLogin({ email: 'so8@test.com' });
    const member = await addMemberAndLogin(a.workspaceId, 'member');
    const project = await createProject(a.workspaceId, a.userId);

    const s = await connect(member.userId);
    await join(s, 'project:join', project._id.toString());
    await join(s, 'workspace:join', a.workspaceId);

    const removed = nextEvent(s, 'member:removed');
    await authedRequest('delete', `/api/workspaces/${a.workspaceId}/members/${member.userId}`, a.cookie);
    await removed;

    const leaked = noEvent(s, 'task:created');
    await authedRequest('post', `/api/workspaces/${a.workspaceId}/projects/${project._id}/tasks`, a.cookie).send({ title: 'secret' });
    await expect(leaked).resolves.toBe(true);
  });
});
