import { describe, it, expect } from 'vitest';
import './helpers/setup.js';
import {
  createUserAndLogin, addMemberAndLogin, createProject, createTask, authedRequest,
} from './helpers/auth.js';
import { Notification } from '../src/features/notification/notification.model.js';

describe('Analytics', () => {
  it('project stats reflect real data (string ids never matched inside aggregate() before)', async () => {
    const owner = await createUserAndLogin({ email: 'an1@test.com' });
    const member = await addMemberAndLogin(owner.workspaceId, 'member');
    const project = await createProject(owner.workspaceId, owner.userId);
    const ws = owner.workspaceId;

    await createTask(project._id, ws, owner.userId, { status: 'done', priority: 'high', completedAt: new Date() });
    await createTask(project._id, ws, owner.userId, { status: 'todo', assignees: [member.userId] });
    await createTask(project._id, ws, owner.userId, {
      status: 'in_progress', dueDate: new Date(Date.now() - 86_400_000), assignees: [member.userId],
    });

    const res = await authedRequest('get', `/api/workspaces/${ws}/projects/${project._id}/stats`, owner.cookie);
    expect(res.status).toBe(200);
    const { stats } = res.body.data;
    expect(stats.totals).toEqual({ total: 3, completed: 1, overdue: 1 });
    expect(stats.progress).toBe(33);
    expect(stats.tasksByStatus).toMatchObject({ done: 1, todo: 1, in_progress: 1 });
    expect(stats.tasksByPriority.high).toBe(1);
    expect(stats.tasksByAssignee).toEqual([expect.objectContaining({ name: 'Member member', taskCount: 2 })]);
  });

  it('project stats 404 for a project of another workspace', async () => {
    const a = await createUserAndLogin({ email: 'an2@test.com' });
    const b = await createUserAndLogin({ email: 'an3@test.com' });
    const foreign = await createProject(b.workspaceId, b.userId);
    const res = await authedRequest('get', `/api/workspaces/${a.workspaceId}/projects/${foreign._id}/stats`, a.cookie);
    expect(res.status).toBe(404);
  });

  it('workspace stats count tasks completed by drag-and-drop in the trend', async () => {
    const owner = await createUserAndLogin({ email: 'an4@test.com' });
    const project = await createProject(owner.workspaceId, owner.userId);
    const task = await createTask(project._id, owner.workspaceId, owner.userId);

    await authedRequest('post', `/api/workspaces/${owner.workspaceId}/tasks/reorder`, owner.cookie).send({
      projectId: project._id.toString(),
      updates: [{ taskId: task._id.toString(), status: 'done', position: 1000 }],
    });

    const res = await authedRequest('get', `/api/workspaces/${owner.workspaceId}/stats`, owner.cookie);
    expect(res.body.data.stats.totals.completedThisWeek).toBe(1);
    expect(res.body.data.stats.completionTrend).toHaveLength(1);
  });
});

describe('Notifications', () => {
  async function seed(userId, workspaceId, n = 3) {
    for (let i = 0; i < n; i += 1) {
      await Notification.create({ userId, workspaceId, type: 'task_assigned', title: `t${i}`, message: `m${i}` });
    }
  }

  it('lists with pagination metadata and unread count; marks one / all as read', async () => {
    const u = await createUserAndLogin({ email: 'nt1@test.com' });
    await seed(u.userId, u.workspaceId, 3);

    const list = await authedRequest('get', '/api/notifications', u.cookie);
    expect(list.body.data).toMatchObject({ unreadCount: 3, total: 3, hasMore: false, page: 1 });

    const id = list.body.data.notifications[0]._id;
    expect((await authedRequest('patch', `/api/notifications/${id}/read`, u.cookie)).status).toBe(200);
    expect((await authedRequest('get', '/api/notifications', u.cookie)).body.data.unreadCount).toBe(2);

    await authedRequest('patch', '/api/notifications/read-all', u.cookie);
    expect((await authedRequest('get', '/api/notifications', u.cookie)).body.data.unreadCount).toBe(0);
  });

  it("marking someone else's notification returns 404 and leaves it untouched", async () => {
    const a = await createUserAndLogin({ email: 'nt2@test.com' });
    const b = await createUserAndLogin({ email: 'nt3@test.com' });
    await seed(a.userId, a.workspaceId, 1);
    const n = await Notification.findOne({ userId: a.userId });

    const res = await authedRequest('patch', `/api/notifications/${n._id}/read`, b.cookie);
    expect(res.status).toBe(404);
    expect((await Notification.findById(n._id)).read).toBe(false);
  });
});
