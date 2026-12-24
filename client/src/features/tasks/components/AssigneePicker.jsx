import { Check, UserPlus } from 'lucide-react';
import { useWorkspace } from '../../workspace/hooks/useWorkspaceQueries.js';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '../../../shared/components/ui/popover.jsx';
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from '../../../shared/components/ui/avatar.jsx';

export function AssigneePicker({ workspaceId, assignees = [], onChange }) {
  const { data: workspace } = useWorkspace(workspaceId);
  const members = (workspace?.members ?? [])
    .map((m) => m.userId)
    .filter((u) => u && u._id);

  const selected = new Set(assignees.map((u) => u._id ?? u));

  function toggle(id) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange([...next]);
  }

  return (
    <div>
      {assignees.length ? (
        <div className="flex flex-col gap-1.5 mb-1.5">
          {assignees.map((user) => (
            <div key={user._id} className="flex items-center gap-1.5">
              <Avatar className="h-5 w-5">
                <AvatarImage src={user.avatar} />
                <AvatarFallback className="text-[10px]">{user.name?.[0]}</AvatarFallback>
              </Avatar>
              <span className="text-xs truncate">{user.name}</span>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground mb-1.5">Unassigned</p>
      )}

      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            className="flex items-center gap-1 text-xs text-primary hover:underline"
          >
            <UserPlus className="h-3 w-3" />
            {assignees.length ? 'Change' : 'Assign'}
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-56 p-1">
          {members.length === 0 ? (
            <p className="text-xs text-muted-foreground p-2">No members</p>
          ) : (
            members.map((u) => (
              <button
                key={u._id}
                type="button"
                onClick={() => toggle(u._id)}
                className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs hover:bg-muted"
              >
                <Avatar className="h-5 w-5">
                  <AvatarImage src={u.avatar} />
                  <AvatarFallback className="text-[10px]">{u.name?.[0]}</AvatarFallback>
                </Avatar>
                <span className="flex-1 truncate">{u.name}</span>
                {selected.has(u._id) && <Check className="h-3.5 w-3.5 text-primary" />}
              </button>
            ))
          )}
        </PopoverContent>
      </Popover>
    </div>
  );
}
