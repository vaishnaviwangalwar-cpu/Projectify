import { describe, it, expect } from 'vitest';
import './helpers/setup.js';
import {
  createUserAndLogin, addMemberAndLogin, createProject, createTask, authedRequest,
} from './helpers/auth.js';
import { waitFor } from './helpers/utils.js';
import { Workspace } from '../src/features/workspace/workspace.model.js';
import { Project } from '../src/features/projects/projects.model.js';
import { Task } from '../src/features/tasks/tasks.model.js';
import { Comment } from '../src/features/comments/comment.model.js';
import { Notification } from '../src/features/notification/notification.model.js';

describe('Workspace members', () => {
  it('an admin can remove a member (this always returned 400 before)', async () => {
    const owner = await createUserAndLogin({ email: 'wm1@test.com' });
    const member = await addMemberAndLogin(owner.workspaceId, 'member');

    const res = await authedRequest('delete', `/api/workspaces/${owner.workspaceId}/members/${member.userId}`, owner.cookie);
    expect(res.status).toBe(200);
    expect((await Workspace.findById(owner.workspaceId)).isMember(member.userId)).toBe(false);
    await waitFor(() => Notification.countDocuments({ userId: member.userId, type: 'member_removed' }));
  });

  it('removing a member also unassigns them from tasks', async () => {
    const owner = await createUserAndLogin({ email: 'wm2@test.com' });
    const member = await addMemberAndLogin(owner.workspaceId, 'member');
    const project = await createProject(owner.workspaceId, owner.userId);
    const task = await createTask(project._id, owner.workspaceId, owner.userId, { assignees: [member.userId] });

    await authedRequest('delete', `/api/workspaces/${owner.workspaceId}/members/${member.userId}`, owner.cookie);
    expect((await Task.findById(task._id)).assignees).toHaveLength(0);
  });

  it('a member can leave but cannot remove someone else; the owner cannot be removed', async () => {
    const owner = await createUserAndLogin({ email: 'wm3@test.com' });
    const m1 = await addMemberAndLogin(owner.workspaceId, 'member');
    const m2 = await addMemberAndLogin(owner.workspaceId, 'member');
    const base = `/api/workspaces/${owner.workspaceId}/members`;

    expect((await authedRequest('delete', `${base}/${m2.userId}`, m1.cookie)).status).toBe(403);
    expect((await authedRequest('delete', `${base}/${owner.userId}`, m1.cookie)).status).toBe(403);
    expect((await authedRequest('delete', `${base}/${owner.userId}`, owner.cookie)).status).toBe(403);
    expect((await authedRequest('delete', `${base}/${m1.userId}`, m1.cookie)).status).toBe(200); // leave
  });

  it('admins cannot demote or remove other admins — only the owner can', async () => {
    const owner = await createUserAndLogin({ email: 'wm4@test.com' });
    const adminA = await addMemberAndLogin(owner.workspaceId, 'admin');
    const adminB = await addMemberAndLogin(owner.workspaceId, 'admin');
    const base = `/api/workspaces/${owner.workspaceId}/members/${adminB.userId}`;

    expect((await authedRequest('patch', `${base}/role`, adminA.cookie).send({ role: 'member' })).status).toBe(403);
    expect((await authedRequest('delete', base, adminA.cookie)).status).toBe(403);
    expect((await authedRequest('patch', `${base}/role`, owner.cookie).send({ role: 'member' })).status).toBe(200);
  });

  it('inviting returns the member and notifies them', async () => {
    const owner = await createUserAndLogin({ email: 'wm5@test.com' });
    const invitee = await createUserAndLogin({ email: 'wm5b@test.com' });

    const res = await authedRequest('post', `/api/workspaces/${owner.workspaceId}/members/invite`, owner.cookie)
      .send({ email: 'wm5b@test.com', role: 'admin' });
    expect(res.status).toBe(201);
    expect(res.body.data.member.role).toBe('admin');
    expect(res.body.data.member.userId.email).toBe('wm5b@test.com');
    await waitFor(() => Notification.countDocuments({ userId: invitee.userId, type: 'member_joined' }));
  });
});

describe('Workspace deletion', () => {
  it('cascades to projects, tasks, comments and notifications (no orphaned data)', async () => {
    const owner = await createUserAndLogin({ email: 'wd1@test.com' });
    const bystander = await createUserAndLogin({ email: 'wd2@test.com' }); // other tenant, must survive
    const project = await createProject(owner.workspaceId, owner.userId);
    const task = await createTask(project._id, owner.workspaceId, owner.userId);
    await Comment.create({
      taskId: task._id, projectId: project._id, workspaceId: owner.workspaceId, authorId: owner.userId, body: 'x',
    });
    await Notification.create({
      userId: owner.userId, workspaceId: owner.workspaceId, type: 'task_assigned', title: 't', message: 'm',
    });
    const otherProject = await createProject(bystander.workspaceId, bystander.userId);

    const res = await authedRequest('delete', `/api/workspaces/${owner.workspaceId}`, owner.cookie);
    expect(res.status).toBe(200);

    expect(await Workspace.findById(owner.workspaceId)).toBeNull();
    expect(await Project.countDocuments({ workspaceId: owner.workspaceId })).toBe(0);
    expect(await Task.countDocuments({ workspaceId: owner.workspaceId })).toBe(0);
    expect(await Comment.countDocuments({ workspaceId: owner.workspaceId })).toBe(0);
    expect(await Notification.countDocuments({ workspaceId: owner.workspaceId })).toBe(0);
    expect(await Project.findById(otherProject._id)).not.toBeNull();
  });
});
