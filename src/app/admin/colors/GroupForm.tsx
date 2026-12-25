"use client";

import { useActionState, useEffect, useState } from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import type { Group } from "@/lib/colors/registry";
import { saveGroup } from "./actions";
import { Wait } from "@/components/ui/Wait";
import dynamic from "next/dynamic";
import s from "./Colors.module.css";

// The preview maps load when a group is opened, not with the list.
const Preview = dynamic(() => import("./Preview").then((m) => m.Preview), {
  ssr: false,
  loading: () => <Wait h={320} />,
});

const HEX = /^#[0-9a-f]{6}$/i;

/** One open color group: its live map, then a picker and a hex box per color, and save. */
export function GroupForm({
  group,
  current,
  draft,
  onDraft,
}: {
  group: Group;
  current: Record<string, string>;
  /** What was changed here earlier and not saved. */
  draft?: Record<string, string>;
  onDraft: (vals: Record<string, string> | null) => void;
}) {
  const [vals, set] = useState(
    () =>
      draft ??
      Object.fromEntries(
        group.entries.map((e) => [e.key, current[e.key] ?? e.def]),
      ),
  );
  const setVals = (v: Record<string, string>) => {
    set(v);
    onDraft(
      group.entries.some((e) => (current[e.key] ?? e.def) !== v[e.key])
        ? v
        : null,
    );
  };
  const [state, action, pending] = useActionState(saveGroup, null);
  const changed = group.entries.filter(
    (e) => (current[e.key] ?? e.def) !== vals[e.key],
  ).length;
  // Saved: the page comes back with these colors, so nothing waits any more.
  const saved = !changed && !!draft;
  useEffect(() => {
    if (saved) onDraft(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when a save lands
  }, [saved]);
  return (
    <form action={action} className={s.form}>
      <input type="hidden" name="group" value={group.id} />
      {group.note && <p className={s.note}>{group.note}</p>}
      <Preview group={group} vals={vals} saved={current} />
      {group.entries.map((e) => {
        const v = vals[e.key];
        const ok = HEX.test(v);
        return (
          <div key={e.key} className={s.row}>
            <input
              type="color"
              value={ok ? v : e.def}
              onChange={(ev) => setVals({ ...vals, [e.key]: ev.target.value })}
              aria-label={`${e.label} color`}
            />
            <span className={s.label}>{e.label}</span>
            <input
              className={s.hex}
              name={e.key}
              value={v}
              maxLength={7}
              spellCheck={false}
              aria-invalid={!ok}
              onChange={(ev) => {
                const t = ev.target.value.trim();
                setVals({
                  ...vals,
                  [e.key]: t.startsWith("#") ? t : `#${t}`,
                });
              }}
            />
            <button
              type="button"
              className={s.reset}
              disabled={v.toLowerCase() === e.def.toLowerCase()}
              onClick={() => setVals({ ...vals, [e.key]: e.def })}
              aria-label={`Reset ${e.label} to default`}
              title={`Default ${e.def}`}
            >
              <RotateCcw aria-hidden />
            </button>
          </div>
        );
      })}
      <Button
        type="submit"
        variant="primary"
        disabled={pending || changed === 0}
      >
        {pending
          ? "Saving…"
          : changed
            ? `Save ${changed} change${changed > 1 ? "s" : ""}`
            : "No changes"}
      </Button>
      {state && (
        <p className={state.error ? s.err : s.ok} role="status">
          {state.error ?? state.ok}
        </p>
      )}
    </form>
  );
}
