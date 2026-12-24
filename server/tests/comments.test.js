import { describe, it, expect } from 'vitest';
import './helpers/setup.js';
import {
  createUserAndLogin, addMemberAndLogin, createProject, createTask, authedRequest,
} from './helpers/auth.js';
import { waitFor } from './helpers/utils.js';
import { Task } from '../src/features/tasks/tasks.model.js';
import { Comment } from '../src/features/comments/comment.model.js';
import { Notification } from '../src/features/notification/notification.model.js';

async function setup() {
  const owner = await createUserAndLogin({ email: `c_${Math.random()}@test.com` });
  const project = await createProject(owner.workspaceId, owner.userId);
  const task = await createTask(project._id, owner.workspaceId, owner.userId);
  const url = `/api/workspaces/${owner.workspaceId}/tasks/${task._id}/comments`;
  return { owner, project, task, url };
}

describe('Task comments', () => {
  it('creates, lists (oldest first, with author) and counts comments', async () => {
    const { owner, task, url } = await setup();

    const first = await authedRequest('post', url, owner.cookie).send({ body: 'first' });
    expect(first.status).toBe(201);
    expect(first.body.data.comment.authorId.name).toBe('Test User');
    await authedRequest('post', url, owner.cookie).send({ body: '  second  ' });

    const list = await authedRequest('get', url, owner.cookie);
    expect(list.status).toBe(200);
    expect(list.body.data.map((c) => c.body)).toEqual(['first', 'second']); // trimmed, ordered
    expect(list.body.pagination.total).toBe(2);
    expect((await Task.findById(task._id)).commentCount).toBe(2);
  });

  it('validates the body', async () => {
    const { owner, url } = await setup();
    expect((await authedRequest('post', url, owner.cookie).send({ body: '   ' })).status).toBe(400);
    expect((await authedRequest('post', url, owner.cookie).send({ body: 'x'.repeat(2001) })).status).toBe(400);
  });

  it('only the author can edit; author or admin can delete; the counter follows', async () => {
    const { owner, task, url } = await setup();
    const member = await addMemberAndLogin(owner.workspaceId, 'member');
    const other = await addMemberAndLogin(owner.workspaceId, 'member');

    const c = (await authedRequest('post', url, member.cookie).send({ body: 'mine' })).body.data.comment;

    expect((await authedRequest('patch', `${url}/${c._id}`, owner.cookie).send({ body: 'hacked' })).status).toBe(403);
    const edited = await authedRequest('patch', `${url}/${c._id}`, member.cookie).send({ body: 'edited' });
    expect(edited.status).toBe(200);
    expect(edited.body.data.comment.editedAt).toBeTruthy();

    expect((await authedRequest('delete', `${url}/${c._id}`, other.cookie)).status).toBe(403);
    expect((await authedRequest('delete', `${url}/${c._id}`, owner.cookie)).status).toBe(200); // owner moderates
    expect((await Task.findById(task._id)).commentCount).toBe(0);
    expect(await Comment.countDocuments({ taskId: task._id })).toBe(0);
  });

  it('is isolated per workspace', async () => {
    const { owner, task } = await setup();
    const outsider = await createUserAndLogin({ email: 'outsider@test.com' });

    const viaOwnWorkspace = await authedRequest(
      'get', `/api/workspaces/${outsider.workspaceId}/tasks/${task._id}/comments`, outsider.cookie);
    expect(viaOwnWorkspace.status).toBe(404); // task is not in *their* workspace

    const viaForeignWorkspace = await authedRequest(
      'post', `/api/workspaces/${owner.workspaceId}/tasks/${task._id}/comments`, outsider.cookie).send({ body: 'hi' });
    expect(viaForeignWorkspace.status).toBe(403);
  });

  it('notifies the creator and assignees (not the author)', async () => {
    const { owner, project, url } = await setup();
    const member = await addMemberAndLogin(owner.workspaceId, 'member');
    const task = await createTask(project._id, owner.workspaceId, owner.userId, { assignees: [member.userId] });
    const taskUrl = `/api/workspaces/${owner.workspaceId}/tasks/${task._id}/comments`;

    await authedRequest('post', taskUrl, member.cookie).send({ body: 'Looks good to me' });

    await waitFor(() => Notification.countDocuments({ userId: owner.userId, type: 'comment_added' }));
    expect(await Notification.countDocuments({ userId: member.userId })).toBe(0);
    void url;
  });

  it('deleting a task removes its comments', async () => {
    const { owner, task, url } = await setup();
    await authedRequest('post', url, owner.cookie).send({ body: 'bye' });
    await authedRequest('delete', `/api/workspaces/${owner.workspaceId}/tasks/${task._id}`, owner.cookie);
    expect(await Comment.countDocuments({ taskId: task._id })).toBe(0);
  });
});
