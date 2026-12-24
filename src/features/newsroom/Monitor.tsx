"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  Download,
  Frame,
  Maximize,
  Pause,
  Play,
  Share2,
  SkipBack,
  SkipForward,
  Type,
  X,
} from "lucide-react";
import { everyFrame } from "@/lib/motion/clock";
import { mmss, SHAPES } from "@/lib/newsroom/show";
import { saveFile, shareFile } from "@/features/share/only";
import { boardOf, type Opts } from "./boards";
import { Engine, type Scene } from "./engine";
import { usePlaying } from "./store";
import type { Tape } from "./tape";
import s from "./Newsroom.module.css";

export type Look = { board: string; opt: Opts; secs: number } | null;

/** Dots across the picture: sharp on the phone it is on, and never more than it can keep up with. */
export function dotsFor(el: HTMLElement, w: number, h: number) {
  const tier = document.documentElement.dataset.tier;
  const most = tier === "low" ? 720 : tier === "mid" ? 1080 : 1440;
  const wide = Math.min(
    most,
    el.clientWidth * Math.min(2, window.devicePixelRatio || 1),
  );
  const W = Math.max(320, Math.round(wide));
  return [W, Math.round((W * h) / w)] as const;
}

/** The program monitor: the show as it would air, or one board being looked at. */
export function Monitor({
  engine,
  tape,
  scenes,
  look,
  onLook,
  ready,
}: {
  engine: Engine;
  tape: Tape;
  scenes: Scene[];
  look: Look;
  onLook: (l: Look) => void;
  /** How many of the show's boards are made. */
  ready: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const playing = usePlaying(tape);
  const [guides, setGuides] = useState(false);
  const [bare, setBare] = useState(false);
  const [note, setNote] = useState("");
  const [full, setFull] = useState(false);
  const { w, h } = SHAPES[engine.shape];
  const latest = useRef({ scenes, look });
  const less = useRef(1);
  useEffect(() => {
    latest.current = { scenes, look };
  });
  useEffect(() => engine.setBare(bare), [engine, bare]);
  useEffect(() => {
    engine.setBusy(playing || !!look);
    return () => engine.setBusy(false);
  }, [engine, playing, look]);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const size = () => {
      const [w0] = dotsFor(c, w, h);
      const W = Math.round(w0 * less.current);
      const H = Math.round((W * h) / w);
      if (c.width !== W || c.height !== H) [c.width, c.height] = [W, H];
    };
    size();
    const ro = new ResizeObserver(size);
    ro.observe(c);
    let [since, seen, at, from] = [1e9, "", 0, 0];
    let was: Look = null;
    let [cost, n] = [0, 0];
    // A phone that can't keep up gets fewer dots, never fewer pictures.
    const paced = (draw: () => void) => {
      const a = performance.now();
      draw();
      cost += performance.now() - a;
      if (++n < 24) return;
      if (cost / n > 21 && less.current > 0.5) {
        less.current *= 0.8;
        size();
      }
      [cost, n] = [0, 0];
    };
    const stop = everyFrame(c, (now, ms) => {
      since += ms;
      // Thirty pictures a second, the rate television runs at.
      if (since < 31) return;
      const { scenes: list, look: one } = latest.current;
      if (one !== was) [was, from, at] = [one, now, 0];
      if (one) {
        since = 0;
        at = (now - from) / 1000;
        // Plays through, rests on the finished picture, then again.
        const lap = one.secs + 2.5;
        paced(() =>
          engine.board(
            c,
            one.board,
            one.opt,
            Math.min(at % lap, one.secs),
            one.secs,
          ),
        );
        return;
      }
      // Before the show starts, its first board stands finished, like a poster.
      const poster = !tape.T && !tape.playing && list[0];
      const T = poster ? Math.min(5.5, poster.secs - 0.3) : tape.T;
      const key = `${T.toFixed(3)}|${engine.version}|${c.width}|${engine.bare}|${list.length}`;
      if (key === seen) return;
      since = 0;
      seen = key;
      paced(() => engine.show(c, list, T));
    });
    return () => {
      stop();
      ro.disconnect();
    };
  }, [engine, tape, w, h]);

  useEffect(() => {
    const f = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", f);
    return () => document.removeEventListener("fullscreenchange", f);
  }, []);

  const picture = async () => {
    const one = latest.current.look;
    const list = one
      ? [{ key: "one", board: one.board, opt: one.opt, secs: one.secs }]
      : latest.current.scenes;
    const T = one ? one.secs - 0.2 : tape.T;
    const b = await engine.picture(list, T);
    const what = one?.board ?? list[Engine.at(list, T).i]?.board ?? "show";
    return new File([b], `newsroom-${what}-${w}x${h}.png`, {
      type: "image/png",
    });
  };
  const hand = async (share: boolean) => {
    setNote("Making the picture…");
    try {
      const f = await picture();
      if (share) setNote(await shareFile(f));
      else {
        saveFile(f);
        setNote(`Saved at ${w} × ${h}.`);
      }
    } catch {
      setNote("That picture couldn't be made. Try again.");
    }
  };
  const jump = (by: 1 | -1) => {
    const { i, t, from } = Engine.at(scenes, tape.T);
    const to =
      by < 0 && t > 1.2 ? i : Math.max(0, Math.min(scenes.length - 1, i + by));
    let at = by < 0 && to === i ? from : 0;
    if (to !== i) for (let q = 0; q < to; q++) at += scenes[q].secs;
    onLook(null);
    tape.seek(at + 0.001);
  };
  const go = () => {
    onLook(null);
    tape.toggle();
  };
  const missing = scenes.length - ready;

  return (
    <div className={s.deck}>
      <div
        ref={box}
        className={s.screen}
        data-shape={engine.shape}
        data-live={playing || undefined}
      >
        <canvas
          ref={ref}
          width={w / 2}
          height={h / 2}
          style={{ aspectRatio: `${w} / ${h}` }}
          role="img"
          aria-label={
            look ? `${boardOf(look.board)?.name}, preview` : "Program monitor"
          }
        />
        {guides && <i className={s.guides} aria-hidden />}
        <span className={s.tally} data-on={playing || undefined}>
          {look ? "Preview" : playing ? "Playing" : "Program"}
        </span>
        {full && (
          <button
            type="button"
            className={s.leave}
            onClick={() => void document.exitFullscreen()}
          >
            <X aria-hidden /> Close
          </button>
        )}
      </div>
      {look ? (
        <div className={s.lookbar}>
          <b>{boardOf(look.board)?.name}</b>
          <button
            type="button"
            className={s.small}
            onClick={() => onLook(null)}
          >
            Back to the show
          </button>
        </div>
      ) : (
        <>
          <Line scenes={scenes} tape={tape} engine={engine} />
          <div className={s.keys}>
            <button
              type="button"
              className={s.key}
              aria-label="Back one board"
              onClick={() => jump(-1)}
            >
              <SkipBack aria-hidden />
            </button>
            <button
              type="button"
              className={s.play}
              aria-label={playing ? "Pause the show" : "Play the show"}
              disabled={!scenes.length}
              onClick={go}
            >
              {playing ? <Pause aria-hidden /> : <Play aria-hidden />}
            </button>
            <button
              type="button"
              className={s.key}
              aria-label="Next board"
              onClick={() => jump(1)}
            >
              <SkipForward aria-hidden />
            </button>
            <Clock tape={tape} scenes={scenes} />
          </div>
        </>
      )}
      <div className={s.tools}>
        <button
          type="button"
          aria-pressed={guides}
          onClick={() => setGuides((v) => !v)}
        >
          <Frame aria-hidden /> Safe area
        </button>
        <button
          type="button"
          aria-pressed={bare}
          onClick={() => setBare((v) => !v)}
        >
          <Type aria-hidden /> No titles
        </button>
        <button type="button" onClick={() => void hand(false)}>
          <Download aria-hidden /> Save picture
        </button>
        <button type="button" onClick={() => void hand(true)}>
          <Share2 aria-hidden /> Share
        </button>
        <Full box={box} />
      </div>
      <p className={s.note} role="status">
        {note ||
          (missing > 0 && !look
            ? `Getting the newest data: ${ready} of ${scenes.length} boards are ready.`
            : "")}
      </p>
    </div>
  );
}

const canFill = () => () => {};
/** Fills the screen with the clean picture, for a second display or a screen recorder. */
function Full({ box }: { box: React.RefObject<HTMLDivElement | null> }) {
  const can = useSyncExternalStore(
    canFill,
    () => !!document.fullscreenEnabled,
    () => false,
  );
  if (!can) return null;
  return (
    <button
      type="button"
      onClick={() => void box.current?.requestFullscreen().catch(() => {})}
    >
      <Maximize aria-hidden /> Full screen
    </button>
  );
}

function Clock({ tape, scenes }: { tape: Tape; scenes: Scene[] }) {
  const at = useSyncExternalStore(
    tape.listen,
    () => mmss(tape.T),
    () => "0:00",
  );
  const all = useSyncExternalStore(
    tape.listen,
    () => mmss(tape.total),
    () => "0:00",
  );
  const i = useSyncExternalStore(
    tape.listen,
    () => Engine.at(scenes, tape.T).i,
    () => 0,
  );
  return (
    <span className={s.clock}>
      <span>
        <b>{at}</b> / {all}
      </span>
      {scenes[i] && <span>{boardOf(scenes[i].board)?.name}</span>}
    </span>
  );
}

/** The running order as a strip: every board as wide as it is long, and a head to drag. */
function Line({
  scenes,
  tape,
  engine,
}: {
  scenes: Scene[];
  tape: Tape;
  engine: Engine;
}) {
  const head = useRef<HTMLElement>(null);
  const range = useRef<HTMLInputElement>(null);
  const on = useSyncExternalStore(
    tape.listen,
    () => Engine.at(scenes, tape.T).i,
    () => 0,
  );
  const total = useSyncExternalStore(
    tape.listen,
    () => tape.total,
    () => 0,
  );
  useEffect(() => {
    const move = () => {
      const k = tape.total ? tape.T / tape.total : 0;
      if (head.current)
        head.current.style.transform = `translateX(${k * 100}%)`;
      if (range.current && document.activeElement !== range.current)
        range.current.value = String(tape.T);
    };
    move();
    return tape.listen(move);
  }, [tape]);
  return (
    <div className={s.line}>
      <div className={s.segs} aria-hidden>
        {scenes.map((x, i) => (
          <span
            key={x.key}
            style={{ flexGrow: x.secs }}
            data-on={i === on || undefined}
            data-state={engine.get(x.board, x.opt).state}
          >
            <em>{boardOf(x.board)?.name}</em>
          </span>
        ))}
      </div>
      <i ref={head} className={s.head} aria-hidden />
      <input
        ref={range}
        type="range"
        min={0}
        max={total || 1}
        step={0.05}
        defaultValue={0}
        aria-label="Time in the show"
        onChange={(e) => tape.seek(+e.target.value)}
      />
    </div>
  );
}
