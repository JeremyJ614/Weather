"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import {
  AArrowDown,
  AArrowUp,
  FlipHorizontal2,
  Gauge,
  Mic,
  Pause,
  Play,
  X,
} from "lucide-react";
import { everyFrame, everyMs } from "@/lib/motion/clock";
import { mmss, SHAPES } from "@/lib/newsroom/show";
import { boardOf } from "./boards";
import { Engine, type Scene } from "./engine";
import { dotsFor } from "./Monitor";
import { change, usePlaying } from "./store";
import type { Tape } from "./tape";
import s from "./Newsroom.module.css";

export type Said = Scene & { words: string };
const SIZES = [24, 30, 36, 44, 54, 66];

/**
 * The teleprompter: the whole script moving past a mark at the speed it is timed for, with the
 * show running beside it. It can wait whenever the voice stops, and turn around for glass.
 */
export function Prompter({
  engine,
  tape,
  scenes,
  pace,
  onClose,
}: {
  engine: Engine;
  tape: Tape;
  scenes: Said[];
  pace: number;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const screen = useRef<HTMLCanvasElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const roll = useRef<HTMLDivElement>(null);
  const clock = useRef<HTMLElement>(null);
  const spots = useRef<[top: number, tall: number][]>([]);
  const [size, setSize] = useState(2);
  const [flip, setFlip] = useState(false);
  const [voice, setVoice] = useState<"off" | "on" | "no">("off");
  const playing = usePlaying(tape);
  const { w, h } = SHAPES[engine.shape];

  /** Where the mark is, from the top of the view. */
  const mark = () => (view.current?.clientHeight ?? 0) * 0.3;
  const put = useEffectEvent(() => {
    const el = roll.current;
    if (!el || !scenes.length) return;
    const { i, t } = Engine.at(scenes, tape.T);
    const [top, tall] = spots.current[i] ?? [0, 0];
    const k = Math.min(1, t / Math.max(0.1, scenes[i].secs - 0.6));
    el.style.transform = `translateY(${mark() - top - tall * k}px)`;
    if (clock.current)
      clock.current.textContent = `${mmss(tape.T)} / ${mmss(tape.total)}`;
  });
  const measure = useEffectEvent(() => {
    const el = roll.current;
    if (!el) return;
    spots.current = [...el.children].map((p) => {
      const q = p as HTMLElement;
      return [q.offsetTop, q.offsetHeight];
    });
    put();
  });

  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
    return () => {
      tape.held = false;
    };
  }, [tape]);
  useEffect(() => {
    const el = roll.current;
    if (!el) return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(el);
    if (view.current) ro.observe(view.current);
    return () => ro.disconnect();
  }, []);
  useEffect(() => tape.listen(() => put()), [tape]);

  const paint = useEffectEvent((c: HTMLCanvasElement) =>
    engine.show(c, scenes, tape.T),
  );
  useEffect(() => {
    const c = screen.current;
    if (!c) return;
    const [W, H] = dotsFor(c, w, h);
    [c.width, c.height] = [W, H];
    let [since, seen] = [1e9, ""];
    return everyFrame(c, (_, ms) => {
      since += ms;
      if (since < 48) return;
      const key = `${tape.T.toFixed(2)}|${engine.version}`;
      if (key === seen) return;
      [since, seen] = [0, key];
      paint(c);
    });
  }, [engine, tape, w, h]);

  // A presenter's phone must not go to sleep mid-sentence.
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let on = true;
    const ask = () =>
      void navigator.wakeLock
        ?.request("screen")
        .then((l) => {
          if (on) lock = l;
          else void l.release();
        })
        .catch(() => {});
    const back = () => !document.hidden && ask();
    ask();
    document.addEventListener("visibilitychange", back);
    return () => {
      on = false;
      document.removeEventListener("visibilitychange", back);
      void lock?.release().catch(() => {});
    };
  }, []);

  useEffect(() => {
    if (voice !== "on") return;
    let on = true;
    let undo = () => {};
    void (async () => {
      try {
        const mic = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true },
        });
        if (!on || !view.current)
          return mic.getTracks().forEach((t) => t.stop());
        const ac = new AudioContext();
        const ear = ac.createAnalyser();
        ear.fftSize = 1024;
        ac.createMediaStreamSource(mic).connect(ear);
        const buf = new Float32Array(ear.fftSize);
        let [floor, heard] = [0.004, performance.now()];
        const stop = everyMs(view.current, 60, () => {
          ear.getFloatTimeDomainData(buf);
          let sum = 0;
          for (const v of buf) sum += v * v;
          const loud = Math.sqrt(sum / buf.length);
          // The room's own hum is learned slowly; a voice stands well above it.
          floor = loud < floor ? loud * 0.3 + floor * 0.7 : floor * 1.004;
          const now = performance.now();
          if (loud > Math.max(0.01, floor * 2.8)) heard = now;
          tape.held = now - heard > 650;
        });
        undo = () => {
          stop();
          mic.getTracks().forEach((t) => t.stop());
          void ac.close();
        };
      } catch {
        if (on) setVoice("no");
      }
    })();
    return () => {
      on = false;
      undo();
      tape.held = false;
    };
  }, [voice, tape]);

  // Dragging the words moves the show with them.
  const grab = useRef<{ y: number; top: number } | null>(null);
  const seekTo = (top: number) => {
    let from = 0;
    for (let i = 0; i < scenes.length; i++) {
      const [a, tall] = spots.current[i] ?? [0, 1];
      const next = spots.current[i + 1]?.[0] ?? Infinity;
      if (top < next) {
        const k = Math.max(0, Math.min(1, (top - a) / Math.max(1, tall)));
        return tape.seek(from + k * (scenes[i].secs - 0.6));
      }
      from += scenes[i].secs;
    }
  };

  return (
    <dialog
      ref={dialog}
      className={s.prompter}
      onClose={onClose}
      aria-label="Teleprompter"
    >
      <div className={s.ptop}>
        <canvas
          ref={screen}
          style={{ aspectRatio: `${w} / ${h}` }}
          aria-hidden
        />
        <b ref={clock} />
        <button
          type="button"
          className={s.key}
          aria-label="Close the teleprompter"
          onClick={() => dialog.current?.close()}
        >
          <X aria-hidden />
        </button>
      </div>
      <div
        ref={view}
        className={s.pview}
        data-flip={flip || undefined}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          tape.pause();
          const { i, t } = Engine.at(scenes, tape.T);
          const [top, tall] = spots.current[i] ?? [0, 0];
          grab.current = {
            y: e.clientY,
            top:
              top +
              tall *
                Math.min(1, t / Math.max(0.1, (scenes[i]?.secs ?? 1) - 0.6)),
          };
        }}
        onPointerMove={(e) =>
          grab.current && seekTo(grab.current.top + grab.current.y - e.clientY)
        }
        onPointerUp={() => (grab.current = null)}
        onPointerCancel={() => (grab.current = null)}
      >
        <i className={s.mark} aria-hidden />
        <div ref={roll} className={s.roll} style={{ fontSize: SIZES[size] }}>
          {scenes.map((x) => (
            <p key={x.key}>
              <small>{boardOf(x.board)?.name}</small>
              {x.words || "…"}
            </p>
          ))}
        </div>
      </div>
      <div className={s.pkeys}>
        <button
          type="button"
          className={s.play}
          aria-label={playing ? "Pause" : "Start"}
          onClick={tape.toggle}
        >
          {playing ? <Pause aria-hidden /> : <Play aria-hidden />}
        </button>
        <div className={s.ptools}>
          <button
            type="button"
            aria-label="Slower"
            onClick={() => change({ pace: Math.max(90, pace - 10) })}
          >
            <Gauge aria-hidden /> −
          </button>
          <output>{pace} words a minute</output>
          <button
            type="button"
            aria-label="Faster"
            onClick={() => change({ pace: Math.min(220, pace + 10) })}
          >
            <Gauge aria-hidden /> +
          </button>
          <button
            type="button"
            aria-label="Smaller words"
            disabled={!size}
            onClick={() => setSize((v) => Math.max(0, v - 1))}
          >
            <AArrowDown aria-hidden />
          </button>
          <button
            type="button"
            aria-label="Bigger words"
            disabled={size === SIZES.length - 1}
            onClick={() => setSize((v) => Math.min(SIZES.length - 1, v + 1))}
          >
            <AArrowUp aria-hidden />
          </button>
          <button
            type="button"
            aria-pressed={flip}
            onClick={() => setFlip((v) => !v)}
          >
            <FlipHorizontal2 aria-hidden /> Mirror
          </button>
          <button
            type="button"
            aria-pressed={voice === "on"}
            onClick={() => setVoice((v) => (v === "on" ? "off" : "on"))}
          >
            <Mic aria-hidden /> Wait for my voice
          </button>
        </div>
        {voice === "no" && (
          <p role="status">
            The microphone is off for this site. Allow it in your browser, then
            tap again.
          </p>
        )}
      </div>
    </dialog>
  );
}
