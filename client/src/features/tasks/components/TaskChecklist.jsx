import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { Input } from '../../../shared/components/ui/input.jsx';
import { Progress } from '../../../shared/components/ui/progress.jsx';

// Each change sends the whole list; the API keeps item ids stable.
export function TaskChecklist({ items = [], onChange }) {
  const [text, setText] = useState('');
  const done = items.filter((i) => i.completed).length;
  const percent = items.length ? Math.round((done / items.length) * 100) : 0;

  const clean = (list) =>
    list.map(({ _id, text: t, completed }) => ({ _id, text: t, completed }));

  function add() {
    const value = text.trim();
    if (!value) return;
    onChange([...clean(items), { text: value, completed: false }]);
    setText('');
  }

  function toggle(id) {
    onChange(
      clean(items).map((i) =>
        i._id === id ? { ...i, completed: !i.completed } : i,
      ),
    );
  }

  function remove(id) {
    onChange(clean(items).filter((i) => i._id !== id));
  }

  return (
    <section aria-label="Checklist">
      <div className="flex items-center justify-between mb-1.5">
        <p className="text-xs font-medium text-muted-foreground">
          Checklist {items.length > 0 && `(${done}/${items.length})`}
        </p>
      </div>

      {items.length > 0 && <Progress value={percent} className="h-1.5 mb-2" />}

      <ul className="space-y-1">
        {items.map((item) => (
          <li key={item._id} className="group flex items-center gap-2">
            <input
              type="checkbox"
              id={`chk-${item._id}`}
              checked={item.completed}
              onChange={() => toggle(item._id)}
              className="h-3.5 w-3.5 accent-primary"
            />
            <label
              htmlFor={`chk-${item._id}`}
              className={`flex-1 text-sm cursor-pointer ${
                item.completed ? 'line-through text-muted-foreground' : ''
              }`}
            >
              {item.text}
            </label>
            <button
              type="button"
              aria-label="Remove item"
              className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive"
              onClick={() => remove(item._id)}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </li>
        ))}
      </ul>

      <div className="flex items-center gap-1.5 mt-2">
        <Input
          value={text}
          maxLength={255}
          placeholder="Add an item…"
          className="h-7 text-xs"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') add();
          }}
        />
        <button
          type="button"
          aria-label="Add item"
          onClick={add}
          disabled={!text.trim()}
          className="text-muted-foreground hover:text-foreground disabled:opacity-40"
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>
    </section>
  );
}
