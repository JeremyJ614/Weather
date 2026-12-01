"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { saveAdminLayout } from "./actions";

type G = { id: string; label: string; items: { id: string; label: string }[] };

const btn =
  "grid size-9 place-items-center rounded-lg border border-line disabled:opacity-30";
const field =
  "min-h-9 w-full min-w-0 rounded-lg border border-line bg-bg px-2 text-sm text-text";

/** Arrange mode: reorder the admin pages, move them between sections, add and rename sections. */
export default function ArrangeAdmin({
  initial,
  onDone,
}: {
  initial: G[];
  onDone: () => void;
}) {
  const router = useRouter();
  const [groups, setGroups] = useState<G[]>(initial);
  const [add, setAdd] = useState("");
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const swap = <T,>(a: T[], i: number, j: number) => {
    const c = [...a];
    [c[i], c[j]] = [c[j], c[i]];
    return c;
  };
  const setG = (gi: number, g: Partial<G>) =>
    setGroups(groups.map((x, i) => (i === gi ? { ...x, ...g } : x)));
  const move = (gi: number, ii: number, to: string) => {
    const item = groups[gi].items[ii];
    setGroups(
      groups.map((g, i) =>
        i === gi
          ? { ...g, items: g.items.filter((_, k) => k !== ii) }
          : g.id === to
            ? { ...g, items: [...g.items, item] }
            : g,
      ),
    );
  };
  const save = (reset = false) =>
    start(async () => {
      const r = await saveAdminLayout(
        reset
          ? null
          : {
              groups: groups.map(({ id, label }) => ({ id, label })),
              order: groups.flatMap((g) => g.items.map((x) => x.id)),
              place: Object.fromEntries(
                groups.flatMap((g) => g.items.map((x) => [x.id, g.id])),
              ),
            },
      );
      if (r.error) return setMsg(r.error);
      router.refresh();
      onDone();
    });
  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted">
        Move pages up and down, into another section, rename sections or add
        your own. Everyone with admin access sees this order.
      </p>
      {groups.map((g, gi) => (
        <section key={g.id} className="panel grid gap-2 p-3">
          <div className="flex items-center gap-1.5">
            <input
              value={g.label}
              onChange={(e) => setG(gi, { label: e.target.value })}
              className={`${field} font-semibold`}
              aria-label="Section name"
              maxLength={40}
            />
            <button
              type="button"
              className={btn}
              disabled={gi === 0}
              onClick={() => setGroups(swap(groups, gi, gi - 1))}
              aria-label="Move section up"
            >
              <ArrowUp className="size-4" />
            </button>
            <button
              type="button"
              className={btn}
              disabled={gi === groups.length - 1}
              onClick={() => setGroups(swap(groups, gi, gi + 1))}
              aria-label="Move section down"
            >
              <ArrowDown className="size-4" />
            </button>
            <button
              type="button"
              className={btn}
              disabled={g.items.length > 0 || groups.length < 2}
              onClick={() => setGroups(groups.filter((_, i) => i !== gi))}
              aria-label="Remove this empty section"
            >
              <Trash2 className="size-4" />
            </button>
          </div>
          {g.items.length ? (
            <ul className="grid gap-1.5">
              {g.items.map((x, ii) => (
                <li
                  key={x.id}
                  className="grid grid-cols-[minmax(0,1fr)_auto_auto_minmax(0,8rem)] items-center gap-1.5 text-sm"
                >
                  <span className="truncate">{x.label}</span>
                  <button
                    type="button"
                    className={btn}
                    disabled={ii === 0}
                    onClick={() =>
                      setG(gi, { items: swap(g.items, ii, ii - 1) })
                    }
                    aria-label={`Move ${x.label} up`}
                  >
                    <ArrowUp className="size-4" />
                  </button>
                  <button
                    type="button"
                    className={btn}
                    disabled={ii === g.items.length - 1}
                    onClick={() =>
                      setG(gi, { items: swap(g.items, ii, ii + 1) })
                    }
                    aria-label={`Move ${x.label} down`}
                  >
                    <ArrowDown className="size-4" />
                  </button>
                  <select
                    value={g.id}
                    onChange={(e) => move(gi, ii, e.target.value)}
                    className={field}
                    aria-label={`Section for ${x.label}`}
                  >
                    {groups.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label || "Untitled"}
                      </option>
                    ))}
                  </select>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted">
              Empty: move pages here, or remove it.
            </p>
          )}
        </section>
      ))}
      <div className="flex gap-2">
        <input
          value={add}
          onChange={(e) => setAdd(e.target.value)}
          placeholder="New section name"
          className={field}
          maxLength={40}
        />
        <Button
          type="button"
          disabled={!add.trim()}
          onClick={() => {
            const id = `s-${Date.now().toString(36)}`;
            setGroups([...groups, { id, label: add.trim(), items: [] }]);
            setAdd("");
          }}
        >
          Add section
        </Button>
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        <Button
          type="button"
          variant="primary"
          disabled={pending}
          onClick={() => save()}
        >
          {pending ? "Saving…" : "Save the order"}
        </Button>
        <Button type="button" disabled={pending} onClick={onDone}>
          Cancel
        </Button>
        <Button type="button" disabled={pending} onClick={() => save(true)}>
          Built-in order
        </Button>
      </div>
      {msg && <p className="text-sm text-red-400">{msg}</p>}
    </div>
  );
}
