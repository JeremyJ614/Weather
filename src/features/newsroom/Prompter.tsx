"use client";

import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  AArrowDown,
  AArrowUp,
  FlipHorizontal2,
  Check,
  ChevronRight,
  Gauge,
  Mic as MicIcon,
  Pause,
  PenLine,
  Play,
  Undo2,
  X,
} from "lucide-react";
import { everyFrame, everyMs } from "@/lib/motion/clock";
import { mmss, SHAPES } from "@/lib/newsroom/show";
import type { Booth } from "./studio/booth";
import { Meter } from "./studio/Meter";
import { Mic } from "./studio/mic";
import { compose } from "./studio/stage";
import { useAwake } from "./studio/useAwake";
import { boardOf } from "./boards";
import { Engine, type Scene } from "./engine";
import { dotsFor } from "./Monitor";
import { change, usePlaying } from "./store";
import type { Tape } from "./tape";
import s from "./Newsroom.module.css";

export type Said = Scene & { words: string };
const SIZES = [24, 30, 36, 44, 54, 66];
const never = () => () => {};
/** Where a recording is: its state, the countdown, and whether this is the last board. */
function useBooth(b?: Booth) {
  const now = useSyncExternalStore(
    b?.listen ?? never,
    () =>
      b ? `${b.state}|${b.left}|${b.last}|${b.waiting}` : "idle|0|false|0",
    () => "idle|0|false|0",
  );
  const [state, left, last, waiting] = now.split("|");
  return [state as Booth["state"], +left, last === "true", +waiting] as const;
}

/**
 * The teleprompter: the whole script moving past a mark at the speed it is timed for, with the
 * show running beside it. It can wait whenever the voice stops, and turn around for glass.
 */
export function Prompter({
  engine,
  tape,
  scenes,
  pace,
  booth,
  onTake,
  onClose,
}: {
  engine: Engine;
  tape: Tape;
  scenes: Said[];
  pace: number;
  /** Set while this is a recording, not a rehearsal. */
  booth?: Booth;
  onTake?: () => void;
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
  const [state, left, last, waiting] = useBooth(booth);
  const [saving, setSaving] = useState(false);
  const keep = () => {
    setSaving(true);
    onTake?.();
  };
  const { w, h } = SHAPES[engine.shape];

  /** Where the mark is, from the top of the view. */
  const mark = () =>
    (view.current?.clientHeight ?? 0) * (booth?.cam ? 0.2 : 0.3);
  const put = useEffectEvent(() => {
    const el = roll.current;
    if (!el || !scenes.length) return;
    const { i, t } = Engine.at(scenes, tape.T);
    const [top, tall] = spots.current[i] ?? [0, 0];
    const k = Math.min(1, t / Math.max(0.1, scenes[i].secs - 0.6));
    el.style.transform = `translateY(${mark() - top - tall * k}px)`;
    if (clock.current)
      clock.current.textContent = `${mmss(booth?.state === "live" ? booth.long : tape.T)} / ${mmss(tape.total)}`;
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
    compose(
      engine,
      c,
      booth ? booth.view(scenes) : scenes,
      tape.T,
      booth?.who(c.height * 1.2) ?? null,
      engine.crew,
    ),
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
      if (key === seen && !booth?.cam) return;
      [since, seen] = [0, key];
      paint(c);
    });
  }, [engine, tape, w, h, booth]);

  useAwake();

  // The script waits for the voice: with the recording's own microphone, or one just for this.
  useEffect(() => {
    if (voice !== "on") return;
    let on = true;
    let mine: Mic | null = null;
    let stop = () => {};
    void (async () => {
      try {
        const mic = booth?.mic ?? (mine = await Mic.open());
        if (!on || !view.current) return mine?.close();
        stop = everyMs(view.current, 60, () => {
          tape.held = mic.quiet;
        });
      } catch {
        if (on) setVoice("no");
      }
    })();
    return () => {
      on = false;
      stop();
      mine?.close();
      tape.held = false;
    };
  }, [voice, tape, booth]);

  // Space, the arrows, or a slide remote move a recording along.
  const press = useEffectEvent((e: KeyboardEvent) => {
    if (booth?.state !== "live") return;
    if ([" ", "ArrowRight", "ArrowDown", "PageDown"].includes(e.key))
      booth.next();
    else if (["ArrowLeft", "ArrowUp", "PageUp"].includes(e.key)) booth.redo();
    else if (e.key === "d") booth.cue();
    else return;
    e.preventDefault();
  });
  useEffect(() => {
    const f = (e: KeyboardEvent) => press(e);
    addEventListener("keydown", f);
    return () => removeEventListener("keydown", f);
  }, []);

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
      aria-label={booth ? "Recording studio" : "Teleprompter"}
      data-live={state === "live" || undefined}
      data-cam={!!booth?.cam || undefined}
      onCancel={(e) => state !== "idle" && e.preventDefault()}
    >
      <div className={s.ptop}>
        <canvas
          ref={screen}
          style={{ aspectRatio: `${w} / ${h}` }}
          aria-hidden
        />
        <div>
          <b ref={clock} />
          {booth?.mic && <Meter mic={booth.mic} />}
        </div>
        <button
          type="button"
          className={s.key}
          disabled={state !== "idle"}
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
          if (state === "count") return;
          if (!booth) tape.pause();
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
        {state === "count" && (
          <b key={left} className={s.count} role="status">
            {left}
          </b>
        )}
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
        {!booth ? (
          <button
            type="button"
            className={s.play}
            aria-label={playing ? "Pause" : "Start"}
            onClick={tape.toggle}
          >
            {playing ? <Pause aria-hidden /> : <Play aria-hidden />}
          </button>
        ) : saving ? (
          <p role="status">Keeping your take…</p>
        ) : state === "live" ? (
          <div className={s.livekeys} data-three={waiting > 0 || undefined}>
            <button type="button" onClick={() => booth.redo()}>
              <Undo2 aria-hidden /> Redo this board
            </button>
            {waiting > 0 && (
              <button type="button" onClick={() => booth.cue()}>
                <PenLine aria-hidden /> Draw it
              </button>
            )}
            {last ? (
              <button type="button" data-main onClick={keep}>
                <Check aria-hidden /> Finish
              </button>
            ) : (
              <button type="button" data-main onClick={() => booth.next()}>
                Next board <ChevronRight aria-hidden />
              </button>
            )}
          </div>
        ) : (
          <button
            type="button"
            className={s.rec}
            aria-label="Record"
            disabled={state === "count"}
            onClick={() => booth.begin(scenes)}
          >
            <i aria-hidden />
          </button>
        )}
        {booth && state === "live" && !last && !saving && (
          <button type="button" className={s.link} onClick={keep}>
            Stop here and keep it
          </button>
        )}
        <div className={s.ptools} hidden={state !== "idle" || saving}>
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
            <MicIcon aria-hidden /> Wait for my voice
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
