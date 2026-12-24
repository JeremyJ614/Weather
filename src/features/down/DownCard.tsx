"use client";

import { useEffect, useState, type ReactNode } from "react";
import { History, RotateCw } from "lucide-react";
import {
  missing,
  onAnswer,
  savedCopy,
  watchAnswers,
  type Answer,
} from "@/lib/client/answers";
import { startAgain, type Old } from "./restart";
import s from "./Down.module.css";

const clock = (t: number) => {
  const d = new Date(t);
  const today = d.toDateString() === new Date().toDateString();
  return d.toLocaleString("en-US", {
    ...(today ? {} : { month: "short", day: "numeric" }),
    hour: "numeric",
    minute: "2-digit",
  });
};
const every = (sec: number) =>
  sec < 90 ? `${sec} seconds` : `${Math.round(sec / 60)} minutes`;

/** A dish calling out, and nobody calling back yet. */
function Dish() {
  return (
    <svg className={s.dish} viewBox="0 0 72 72" aria-hidden>
      <g className={s.arcs}>
        <path d="M44 22a9 9 0 0 1 9 9" />
        <path d="M44 14a17 17 0 0 1 17 17" />
        <path d="M44 6a25 25 0 0 1 25 25" />
      </g>
      <path
        className={s.bowl}
        d="M15 20c-6 12-3 26 8 34s25 7 33-2c-10 1-20-3-28-11s-13-15-13-21Z"
      />
      <path className={s.arm} d="M32 40 43 31" />
      <circle className={s.horn} cx="44" cy="30" r="3.4" />
      <path className={s.leg} d="m26 55-6 12h26l-7-10" />
    </svg>
  );
}

/**
 * The one card for a source that isn't answering (upgrade 8.3): who is down, what that means on
 * this page, since when, and two ways on: ask again, or see the last good copy this phone kept.
 */
export function DownCard({
  who,
  many,
  note,
  path,
  retry,
  poll,
  slim,
}: {
  /** "The Weather Service alert feed". */
  who: string;
  /** For a plural `who`: "aren't" instead of "isn't". */
  many?: boolean;
  /** What is missing here because of it. */
  note?: ReactNode;
  /** Which of the app's own calls feeds this part, for the times and the saved copy. */
  path?: string;
  /** Asks again. Without one, the page's parts start over. */
  retry?: () => void;
  /** Seconds between the page's own tries, when it keeps trying by itself. */
  poll?: number;
  /** One short row, for inside a map or a small card. */
  slim?: boolean;
}) {
  const [a, setA] = useState<Answer | null>(null);
  const [saved, setSaved] = useState<number | null>(null);
  const [off, setOff] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    const read = () => {
      const now = missing(path, Date.now());
      setOff(!navigator.onLine);
      setA(now && { ...now });
      if (now?.url) void savedCopy(now.url).then((t) => live && setSaved(t));
    };
    watchAnswers();
    const t = setTimeout(read, 60);
    const stop = onAnswer(read);
    const back = () => {
      setOff(false);
      (retry ?? startAgain)();
    };
    addEventListener("offline", read);
    addEventListener("online", back);
    return () => {
      live = false;
      clearTimeout(t);
      stop();
      removeEventListener("offline", read);
      removeEventListener("online", back);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `retry` is usually written in place
  }, [path]);

  useEffect(() => {
    if (!busy) return;
    const t = setTimeout(() => setBusy(false), 2200);
    return () => clearTimeout(t);
  }, [busy]);

  const ask = () => {
    setBusy(true);
    if (retry) retry();
    else startAgain();
  };
  const showLast = () => {
    if (!saved || !a?.url) return;
    navigator.serviceWorker?.controller?.postMessage({
      type: "sswx-show-last",
      path: new URL(a.url, location.href).pathname,
    });
    startAgain({ who, at: saved });
  };
  const title = off
    ? "You're offline"
    : `${who} ${many ? "aren't" : "isn't"} answering`;

  return (
    <div
      className={slim ? `${s.down} ${s.slim}` : s.down}
      role="status"
      data-busy={busy || undefined}
    >
      <Dish />
      <div className={s.words}>
        <b>{title}</b>
        {off ? (
          <p>This fills in by itself when your connection is back.</p>
        ) : (
          note && <p>{note}</p>
        )}
        {!off && (a?.bad || a?.ok || poll) && (
          <small>
            {a?.bad && <span>Quiet since {clock(a.bad)}</span>}
            {a?.ok && <span>Last answered {clock(a.ok)}</span>}
            {poll && <span>Asking again every {every(poll)}</span>}
          </small>
        )}
      </div>
      <div className={s.ways}>
        <button type="button" onClick={ask} disabled={busy}>
          <RotateCw aria-hidden /> {busy ? "Asking…" : "Try now"}
        </button>
        {saved && !slim && (
          <button type="button" className={s.quiet} onClick={showLast}>
            <History aria-hidden /> Show the {clock(saved)} copy
          </button>
        )}
      </div>
    </div>
  );
}

/** Over a page showing its last good copy because the person asked to see it. */
export function OldStrip({ who, at }: Old) {
  return (
    <p className={s.old} role="status">
      <History aria-hidden />
      <span>
        <b>From {clock(at)}.</b> {who} hasn&apos;t answered since.
      </span>
      <button type="button" onClick={() => startAgain()}>
        Try for new
      </button>
    </p>
  );
}
