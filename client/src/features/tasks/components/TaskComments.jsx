import { useState } from 'react';
import { Loader2, Pencil, Trash2 } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import {
  useComments,
  useAddComment,
  useEditComment,
  useDeleteComment,
} from '../hooks/useComments.js';
import { Button } from '../../../shared/components/ui/button.jsx';
import { Textarea } from '../../../shared/components/ui/textarea.jsx';
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from '../../../shared/components/ui/avatar.jsx';
import { useAuthStore } from '../../../core/store/authStore.js';
import { usePermission } from '../../../core/hooks/usePermission.js';

function Comment({ comment, workspaceId, taskId, canModerate, currentUserId }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(comment.body);
  const { mutate: edit, isPending: isSaving } = useEditComment(workspaceId, taskId);
  const { mutate: remove } = useDeleteComment(workspaceId, taskId);

  const author = comment.authorId;
  const isAuthor = (author?._id ?? author) === currentUserId;

  function save() {
    const body = value.trim();
    if (!body || body === comment.body) return setEditing(false);
    edit(
      { workspaceId, taskId, commentId: comment._id, body },
      { onSuccess: () => setEditing(false) },
    );
  }

  return (
    <li className="flex gap-2.5">
      <Avatar className="h-6 w-6 mt-0.5">
        <AvatarImage src={author?.avatar} />
        <AvatarFallback className="text-[10px]">{author?.name?.[0]}</AvatarFallback>
      </Avatar>
      <div className="flex-1 min-w-0">
        <div className="flex items-baseline gap-2">
          <span className="text-xs font-medium">{author?.name ?? 'Former member'}</span>
          <span className="text-[11px] text-muted-foreground">
            {formatDistanceToNow(new Date(comment.createdAt), { addSuffix: true })}
            {comment.editedAt && ' · edited'}
          </span>
          {(isAuthor || canModerate) && !editing && (
            <span className="ml-auto flex gap-1">
              {isAuthor && (
                <button
                  type="button"
                  aria-label="Edit comment"
                  className="text-muted-foreground hover:text-foreground"
                  onClick={() => setEditing(true)}
                >
                  <Pencil className="h-3 w-3" />
                </button>
              )}
              <button
                type="button"
                aria-label="Delete comment"
                className="text-muted-foreground hover:text-destructive"
                onClick={() =>
                  remove({ workspaceId, taskId, commentId: comment._id })
                }
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </span>
          )}
        </div>

        {editing ? (
          <div className="mt-1 space-y-1.5">
            <Textarea
              autoFocus
              rows={2}
              value={value}
              maxLength={2000}
              onChange={(e) => setValue(e.target.value)}
              className="text-sm resize-none"
            />
            <div className="flex gap-1.5">
              <Button size="sm" className="h-7 text-xs" onClick={save} disabled={isSaving}>
                Save
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="h-7 text-xs"
                onClick={() => {
                  setValue(comment.body);
                  setEditing(false);
                }}
              >
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <p className="text-sm whitespace-pre-wrap break-words">{comment.body}</p>
        )}
      </div>
    </li>
  );
}

export function TaskComments({ workspaceId, taskId }) {
  const [draft, setDraft] = useState('');
  const { data: comments = [], isLoading } = useComments(workspaceId, taskId);
  const { mutate: add, isPending } = useAddComment(workspaceId, taskId);
  const { user } = useAuthStore();
  const { hasMinRole } = usePermission();
  const currentUserId = user?.id ?? user?._id;

  function submit() {
    const body = draft.trim();
    if (!body) return;
    add({ workspaceId, taskId, body }, { onSuccess: () => setDraft('') });
  }

  return (
    <section aria-label="Comments">
      <p className="text-xs font-medium text-muted-foreground mb-2">
        Comments {comments.length > 0 && `(${comments.length})`}
      </p>

      {isLoading ? (
        <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
      ) : comments.length === 0 ? (
        <p className="text-xs text-muted-foreground mb-3">No comments yet.</p>
      ) : (
        <ul className="space-y-3 mb-3">
          {comments.map((c) => (
            <Comment
              key={c._id}
              comment={c}
              workspaceId={workspaceId}
              taskId={taskId}
              currentUserId={currentUserId}
              canModerate={hasMinRole('admin')}
            />
          ))}
        </ul>
      )}

      <div className="space-y-1.5">
        <Textarea
          rows={2}
          value={draft}
          maxLength={2000}
          placeholder="Write a comment… (Ctrl/⌘+Enter to send)"
          className="text-sm resize-none"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit();
          }}
        />
        <Button
          size="sm"
          className="h-7 text-xs"
          onClick={submit}
          disabled={isPending || !draft.trim()}
        >
          {isPending && <Loader2 className="mr-1.5 h-3 w-3 animate-spin" />}
          Comment
        </Button>
      </div>
    </section>
  );
}
