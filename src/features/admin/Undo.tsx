"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import s from "./Admin.module.css";

type Job = { label: string; run: () => void; back: () => void };

/**
 * Five seconds to change your mind, in place of an "Are you sure?" (upgrade 11.1). The change is
 * sent when they are over, when another one follows, or when the page is left inside the app.
 */
export function useUndo() {
  const [job, setJob] = useState<(Job & { n: number }) | null>(null);
  const now = useRef<Job | null>(null);
  const timer = useRef(0);
  const send = useCallback(() => {
    clearTimeout(timer.current);
    const j = now.current;
    now.current = null;
    j?.run();
  }, []);
  const later = useCallback(
    (label: string, run: () => void, back: () => void) => {
      send();
      now.current = { label, run, back };
      setJob((was) => ({ label, run, back, n: (was?.n ?? 0) + 1 }));
      timer.current = window.setTimeout(() => {
        send();
        setJob(null);
      }, 5000);
    },
    [send],
  );
  useEffect(() => send, [send]);
  const bar = job && (
    <div key={job.n} className={s.undo} role="status">
      <span>{job.label}</span>
      <button
        type="button"
        onClick={() => {
          clearTimeout(timer.current);
          now.current = null;
          job.back();
          setJob(null);
        }}
      >
        Undo
      </button>
    </div>
  );
  return { later, bar };
}
