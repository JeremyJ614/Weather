"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { recount } from "@/features/admin/count";
import { ManyBar, SelectButton, Tick, useMany } from "@/features/admin/Many";
import { Swipe } from "@/features/admin/Swipe";
import { useUndo } from "@/features/admin/Undo";
import { clearErrors } from "./actions";
import s from "../inbox/Inbox.module.css";

export type ErrorRow = {
  fingerprint: string;
  message: string;
  page: string;
  device: string | null;
  stack: string | null;
  count: number;
  first: string;
  last: string;
};

/** The error inbox: slide one to copy it or mark it fixed, hold one to clear several. */
export function ErrorList({ rows }: { rows: ErrorRow[] }) {
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const [say, setSay] = useState("");
  const { later, bar } = useUndo();
  const list = rows.filter((r) => !gone.has(r.fingerprint));
  const many = useMany(list.map((r) => r.fingerprint));
  const clear = (ids: string[]) => {
    setGone(new Set([...gone, ...ids]));
    const back = () =>
      setGone((g) => new Set([...g].filter((id) => !ids.includes(id))));
    later(
      ids.length === 1 ? "Marked fixed" : `${ids.length} marked fixed`,
      () =>
        void clearErrors(ids)
          .catch(() => ({ error: "Couldn't clear. Try again." }))
          .then((r) => {
            if (r.error) {
              back();
              setSay(r.error);
            } else recount();
          }),
      back,
    );
    many.stop();
  };
  const copy = async (r: ErrorRow) => {
    try {
      await navigator.clipboard.writeText(
        `${r.message}\n${r.page} · ${r.device ?? "unknown device"} · ×${r.count}\n${r.stack ?? ""}`,
      );
      setSay("Copied.");
    } catch {
      setSay("Couldn't copy. Open the error and hold its text.");
    }
  };
  if (!list.length)
    return <>{bar || <p className="text-muted">No errors reported.</p>}</>;
  return (
    <>
      <div className={s.head}>
        <p role="status">{say || "Slide an error for its buttons."}</p>
        <SelectButton many={many} />
      </div>
      <ul className={s.list}>
        {list.map((r) => (
          <li key={r.fingerprint}>
            <Swipe
              picking={many.on}
              onHold={() => many.start(r.fingerprint)}
              acts={[
                {
                  id: "copy",
                  label: "Copy",
                  icon: <Copy aria-hidden />,
                  run: () => void copy(r),
                },
                {
                  id: "fixed",
                  label: "Fixed",
                  icon: <Check aria-hidden />,
                  run: () => clear([r.fingerprint]),
                },
              ]}
            >
              {many.on ? (
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={many.has(r.fingerprint)}
                  className={s.pick}
                  onClick={() => many.toggle(r.fingerprint)}
                >
                  <Tick on={many.has(r.fingerprint)} />
                  <span>
                    <b>{r.message}</b>
                    <small>{r.page}</small>
                  </span>
                </button>
              ) : (
                <details>
                  <summary>
                    <span>
                      <b>{r.message}</b>
                    </span>
                    <small>
                      ×{r.count} · {r.page} · {r.last}
                    </small>
                  </summary>
                  <div className={s.inside}>
                    <p>{r.message}</p>
                    <small className="text-muted">
                      {r.device ?? "Unknown device"} · first seen {r.first}
                    </small>
                    {r.stack && (
                      <pre className="mono overflow-x-auto text-xs whitespace-pre-wrap text-muted">
                        {r.stack}
                      </pre>
                    )}
                  </div>
                </details>
              )}
            </Swipe>
          </li>
        ))}
      </ul>
      <ManyBar many={many} one="error">
        <button type="button" onClick={() => clear(many.ids)}>
          <Check aria-hidden />
          Fixed
        </button>
      </ManyBar>
      {bar}
    </>
  );
}
