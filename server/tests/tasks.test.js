import { describe, it, expect } from 'vitest';
import './helpers/setup.js';
import {
  createUserAndLogin, addMemberAndLogin, createProject, createTask, authedRequest,
} from './helpers/auth.js';
import { waitFor } from './helpers/utils.js';
import { Task } from '../src/features/tasks/tasks.model.js';
import { Epic } from '../src/features/projects/epic.model.js';
import { Notification } from '../src/features/notification/notification.model.js';
import { escapeRegex } from '../src/features/tasks/tasks.service.js';

async function setup() {
  const owner = await createUserAndLogin({ email: `t_${Math.random()}@test.com` });
  const project = await createProject(owner.workspaceId, owner.userId);
  const base = `/api/workspaces/${owner.workspaceId}`;
  return { owner, project, base, tasksUrl: `${base}/projects/${project._id}/tasks` };
}

describe('Tasks — CRUD', () => {
  it('creates a task via the canonical /projects/:id/tasks route and via the legacy alias', async () => {
    const { owner, project, base, tasksUrl } = await setup();

    const a = await authedRequest('post', tasksUrl, owner.cookie).send({ title: 'First' });
    expect(a.status).toBe(201);
    expect(a.body.data.task.position).toBe(1000);

    const b = await authedRequest('post', `${base}/${project._id}/tasks`, owner.cookie).send({ title: 'Second' });
    expect(b.status).toBe(201);
    expect(b.body.data.task.position).toBe(2000);
  });

  it('paginates with numeric page/limit and sensible defaults', async () => {
    const { owner, project, tasksUrl } = await setup();
    for (let i = 0; i < 3; i += 1) await createTask(project._id, owner.workspaceId, owner.userId, { position: i });

    const res = await authedRequest('get', `${tasksUrl}?limit=2`, owner.cookie);
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.pagination).toMatchObject({ page: 1, limit: 2, total: 3, totalPages: 2, hasNextPage: true });
  });

  it('rejects invalid input with 400 instead of crashing', async () => {
    const { owner, tasksUrl } = await setup();
    const res = await authedRequest('post', tasksUrl, owner.cookie).send({ title: '', epicId: 'nope' });
    expect(res.status).toBe(400);
    expect(res.body.errors.map((e) => e.field)).toEqual(expect.arrayContaining(['title', 'epicId']));
  });

  it('deleting a task returns 200 (it used to throw a ReferenceError after deleting)', async () => {
    const { owner, project, base } = await setup();
    const task = await createTask(project._id, owner.workspaceId, owner.userId);
    const res = await authedRequest('delete', `${base}/tasks/${task._id}`, owner.cookie);
    expect(res.status).toBe(200);
    expect(await Task.findById(task._id)).toBeNull();
  });
});

describe('Tasks — references stay inside the workspace', () => {
  it('rejects assigning someone who is not a workspace member', async () => {
    const { owner, tasksUrl } = await setup();
    const stranger = await createUserAndLogin({ email: 'stranger@test.com' });

    const res = await authedRequest('post', tasksUrl, owner.cookie)
      .send({ title: 'x', assignees: [stranger.userId] });
    expect(res.status).toBe(400);
  });

  it('rejects an epic from another workspace', async () => {
    const { owner, tasksUrl } = await setup();
    const other = await createUserAndLogin({ email: 'otherws@test.com' });
    const otherProject = await createProject(other.workspaceId, other.userId);
    const epic = await Epic.create({
      title: 'Foreign', projectId: otherProject._id, workspaceId: other.workspaceId, createdBy: other.userId,
    });

    const res = await authedRequest('post', tasksUrl, owner.cookie).send({ title: 'x', epicId: epic._id.toString() });
    expect(res.status).toBe(400);
  });
});

describe('Tasks — completion tracking', () => {
  it('dragging a card into Done sets completedAt; dragging it out clears it', async () => {
    const { owner, project, base } = await setup();
    const task = await createTask(project._id, owner.workspaceId, owner.userId);

    const toDone = await authedRequest('post', `${base}/tasks/reorder`, owner.cookie).send({
      projectId: project._id.toString(),
      updates: [{ taskId: task._id.toString(), status: 'done', position: 1000 }],
    });
    expect(toDone.status).toBe(200);
    let fresh = await Task.findById(task._id);
    expect(fresh.status).toBe('done');
    expect(fresh.completedAt).toBeInstanceOf(Date);
    const firstCompletion = fresh.completedAt.getTime();

    // re-ordering inside Done keeps the original completion time
    await authedRequest('post', `${base}/tasks/reorder`, owner.cookie).send({
      projectId: project._id.toString(),
      updates: [{ taskId: task._id.toString(), status: 'done', position: 2000 }],
    });
    fresh = await Task.findById(task._id);
    expect(fresh.completedAt.getTime()).toBe(firstCompletion);

    await authedRequest('post', `${base}/tasks/reorder`, owner.cookie).send({
      projectId: project._id.toString(),
      updates: [{ taskId: task._id.toString(), status: 'in_progress', position: 1000 }],
    });
    fresh = await Task.findById(task._id);
    expect(fresh.completedAt).toBeNull();
  });
});

describe('Tasks — search', () => {
  it('treats regex metacharacters literally ("(" used to crash with a 500)', async () => {
    const { owner, project, base } = await setup();
    await createTask(project._id, owner.workspaceId, owner.userId, { title: 'Fix login (urgent)' });
    await createTask(project._id, owner.workspaceId, owner.userId, { title: 'Something else' });

    for (const q of ['(urgent', '.*', '[a-z']) {
      const res = await authedRequest('get', `${base}/tasks/search?q=${encodeURIComponent(q)}`, owner.cookie);
      expect(res.status).toBe(200);
    }
    const hit = await authedRequest('get', `${base}/tasks/search?q=${encodeURIComponent('(urgent')}`, owner.cookie);
    expect(hit.body.data.tasks).toHaveLength(1);

    const wildcard = await authedRequest('get', `${base}/tasks/search?q=${encodeURIComponent('.*')}`, owner.cookie);
    expect(wildcard.body.data.tasks).toHaveLength(0); // ".*" is not a wildcard
  });

  it('paginated search clamps absurd limits', async () => {
    const { owner, base } = await setup();
    const res = await authedRequest('get', `${base}/tasks/search/paginated?q=ab&limit=100000`, owner.cookie);
    expect(res.status).toBe(400);
  });

  it('escapeRegex escapes every special character', () => {
    expect(escapeRegex('a.b*c?(d)[e]{f}|g^h$i\\')).toBe('a\\.b\\*c\\?\\(d\\)\\[e\\]\\{f\\}\\|g\\^h\\$i\\\\');
  });
});

describe('Tasks — checklist', () => {
  it('stores and updates a checklist', async () => {
    const { owner, tasksUrl, base } = await setup();
    const created = await authedRequest('post', tasksUrl, owner.cookie).send({
      title: 'With list', checklist: [{ text: 'one' }, { text: 'two', completed: true }],
    });
    expect(created.status).toBe(201);
    const { task } = created.body.data;
    expect(task.checklist).toHaveLength(2);
    expect(task.checklist[1].completed).toBe(true);

    const items = task.checklist.map((i) => ({ _id: i._id, text: i.text, completed: true }));
    const updated = await authedRequest('patch', `${base}/tasks/${task._id}`, owner.cookie).send({ checklist: items });
    expect(updated.status).toBe(200);
    expect(updated.body.data.task.checklist.every((i) => i.completed)).toBe(true);
    expect(updated.body.data.task.checklist[0]._id).toBe(task.checklist[0]._id); // ids preserved
  });

  it('caps the checklist size', async () => {
    const { owner, tasksUrl } = await setup();
    const checklist = Array.from({ length: 51 }, (_, i) => ({ text: `i${i}` }));
    const res = await authedRequest('post', tasksUrl, owner.cookie).send({ title: 'big', checklist });
    expect(res.status).toBe(400);
  });
});

describe('Tasks — assignment notifications', () => {
  it('notifies a new assignee on create and on update, but never the actor', async () => {
    const { owner, tasksUrl, base } = await setup();
    const member = await addMemberAndLogin(owner.workspaceId, 'member');

    const created = await authedRequest('post', tasksUrl, owner.cookie)
      .send({ title: 'Assigned at creation', assignees: [member.userId, owner.userId] });
    expect(created.status).toBe(201);

    await waitFor(() => Notification.countDocuments({ userId: member.userId, type: 'task_assigned' }));
    expect(await Notification.countDocuments({ userId: owner.userId })).toBe(0); // self-assign: no ping

    const t2 = await authedRequest('post', tasksUrl, owner.cookie).send({ title: 'later' });
    await authedRequest('patch', `${base}/tasks/${t2.body.data.task._id}`, owner.cookie)
      .send({ assignees: [member.userId] });
    await waitFor(async () => (await Notification.countDocuments({ userId: member.userId })) === 2);
  });
});
