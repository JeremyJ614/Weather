"use client";

import { useEffect, useState } from "react";
import { minutesLeft, type RenderJob } from "@/lib/social/jobs";
import s from "./Social.module.css";

const STATUS: Record<RenderJob["status"], string> = {
  queued: "Starting",
  working: "Making it",
  done: "Ready",
  failed: "Didn't finish",
  expired: "Expired",
};

/** Past this a start has been lost: the list asks again by itself and offers to make it here. */
const SLOW_START_MS = 30_000;

/** A job the server hasn't picked up yet: a bar that moves and a clock, so it never looks stuck. */
function Starting({ at, onHere }: { at: string; onHere: () => void }) {
  // Unknown until this device's own clock has ticked: the server's reading would never match it.
  const [ms, setMs] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setMs(Math.max(0, Date.now() - Date.parse(at)));
    const first = setTimeout(tick, 0);
    const t = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [at]);
  const slow = (ms ?? 0) > SLOW_START_MS;
  return (
    <>
      <div className={`${s.bar} ${s.starting}`} role="status">
        <i />
        <span>
          {slow
            ? "The server is slow to answer. Asking again"
            : "Starting the server"}
          {ms === null ? "" : ` · ${Math.round(ms / 1000)} s`}
        </span>
      </div>
      {slow && (
        <div className={s.pills}>
          <button type="button" onClick={onHere}>
            Make it on this device now
          </button>
        </div>
      )}
    </>
  );
}

type On = (j: RenderJob) => void;

/** Clips a server is making or has made (the ones of a posting pack are told in its own card). */
export default function ServerJobs({
  jobs,
  clock,
  nameOf,
  onFetch,
  onKeep,
  onAgain,
  onHere,
  onDrop,
}: {
  jobs: RenderJob[];
  clock: number;
  nameOf: (scene: string) => string | undefined;
  onFetch: On;
  onKeep: On;
  onAgain: On;
  onHere: On;
  onDrop: On;
}) {
  return (
    <div className={`panel ${s.jobs}`}>
      <h3>On the server</h3>
      <ul>
        {jobs.map((j) => {
          const left = minutesLeft(j, clock);
          return (
            <li key={j.id} data-status={j.status}>
              <div className={s.jobHead}>
                <span>
                  <b>{j.label || nameOf(j.scene)}</b>
                  <small>
                    {j.kind === "gif" ? "GIF" : "Video"} · {j.secs} s
                    {j.w && j.h ? ` · ${j.w}×${j.h}` : ""}
                    {j.bytes ? ` · ${(j.bytes / 1048576).toFixed(1)} MB` : ""}
                  </small>
                </span>
                <em className={s.chip}>{STATUS[j.status]}</em>
              </div>
              {j.status === "queued" && (
                <Starting at={j.created_at} onHere={() => onHere(j)} />
              )}
              {j.status === "working" && (
                <div
                  className={s.bar}
                  role="progressbar"
                  aria-label={`${j.label} progress`}
                  aria-valuenow={Math.round(j.progress * 100)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <i style={{ transform: `scaleX(${j.progress})` }} />
                  <span>{j.note || "Making it"}</span>
                </div>
              )}
              {j.status === "failed" && <p className={s.note}>{j.error}</p>}
              {j.status === "done" && j.kept && (
                <p className={s.hint}>Kept until you remove it.</p>
              )}
              {left != null && !j.kept && (
                <p className={s.hint}>
                  Ready for {left} more minute{left === 1 ? "" : "s"}.
                </p>
              )}
              <div className={s.pills}>
                {j.status === "done" && (
                  <button type="button" onClick={() => onFetch(j)}>
                    Download
                  </button>
                )}
                {j.status === "done" && (
                  <button
                    type="button"
                    aria-pressed={j.kept}
                    onClick={() => onKeep(j)}
                  >
                    {j.kept ? "Kept" : "Keep for later"}
                  </button>
                )}
                {(j.status === "failed" || j.status === "expired") && (
                  <button type="button" onClick={() => onAgain(j)}>
                    Make it again
                  </button>
                )}
                <button type="button" onClick={() => onDrop(j)}>
                  Remove
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
