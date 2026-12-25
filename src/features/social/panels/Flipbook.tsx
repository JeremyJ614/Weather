"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { everyMs } from "@/lib/motion/clock";
import type { Flip } from "../flip";
import s from "./Panels.module.css";

/** The quick preview over the live page: it plays while it is still being drawn, start to end card. */
export default function Flipbook({
  flip,
  ready,
  onClose,
  onMake,
  makeLabel,
}: {
  flip: Flip | null;
  /** Every frame is in. */
  ready: boolean;
  onClose: () => void;
  onMake: () => void;
  makeLabel: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const [at, setAt] = useState(0);
  const [held, setHeld] = useState(false);
  const n = flip?.frames.length ?? 0;
  const i = n ? at % n : 0;
  useEffect(() => {
    const el = box.current;
    if (!el || n < 2 || held) return;
    // About two seconds a turn, whatever the number of frames; the last one stays a moment.
    let rest = 0;
    return everyMs(el, Math.max(90, 1900 / n), () =>
      setAt((x) => {
        if (ready && x % n === n - 1 && rest++ < 4) return x;
        rest = 0;
        return (x + 1) % n;
      }),
    );
  }, [n, held, ready]);
  useEffect(() => {
    const f = flip?.frames[i];
    const c = cv.current;
    if (!f || !c) return;
    if (c.width !== f.width || c.height !== f.height) {
      c.width = f.width;
      c.height = f.height;
    }
    c.getContext("2d")!.drawImage(f, 0, 0);
  }, [flip, i]);
  return (
    <div className={s.flip} ref={box} role="group" aria-label="Quick preview">
      <canvas ref={cv} data-on={n ? "" : undefined} />
      {!n && <p className={s.wait}>Drawing a quick look…</p>}
      <header>
        <span>Quick preview, softer than the real file</span>
        <button type="button" onClick={onClose} aria-label="Close the preview">
          <X size={18} aria-hidden />
        </button>
      </header>
      <footer>
        <div className={s.reel}>
          {flip?.frames.map((_, j) => (
            <button
              key={j}
              type="button"
              aria-label={`Moment ${j + 1} of ${n}`}
              aria-current={j === i ? "true" : undefined}
              data-end={j >= flip.story && flip.story > 0 ? "" : undefined}
              onClick={() => {
                setHeld(true);
                setAt(j);
              }}
            >
              <i />
            </button>
          ))}
        </div>
        <div className={s.flipGo}>
          {held && (
            <button type="button" onClick={() => setHeld(false)}>
              Play
            </button>
          )}
          <button type="button" className={s.lit} onClick={onMake}>
            {makeLabel}
          </button>
        </div>
      </footer>
    </div>
  );
}
