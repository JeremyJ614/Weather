"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import {
  Circle,
  Minus,
  MoveUpRight,
  Pencil,
  Play,
  Plus,
  Flashlight,
  Trash2,
  Undo2,
} from "lucide-react";
import { Chip } from "@/components/ui/Chip";
import { everyFrame } from "@/lib/motion/clock";
import { SHAPES, type Item, type Mark } from "@/lib/newsroom/show";
import { boardOf, isMap } from "../boards";
import type { Engine } from "../engine";
import { kept, tidy, timed } from "../kit/marks";
import type { Cam } from "../map/camera";
import { dotsFor } from "../Monitor";
import { edit } from "../store";
import s from "../Newsroom.module.css";

const TOOLS: { id: Mark["kind"]; name: string; Icon: typeof Circle }[] = [
  { id: "arrow", name: "Arrow", Icon: MoveUpRight },
  { id: "ring", name: "Circle", Icon: Circle },
  { id: "pen", name: "Pen", Icon: Pencil },
  { id: "spot", name: "Spotlight", Icon: Flashlight },
];
const INKS = ["The look's color", "White", "Warm"];

/**
 * Drawing on a board the way it is done on air. On a map a mark is stuck to the ground, so it
 * stays on its town while the map moves; it draws itself on time, or when the presenter calls it.
 */
export function Draw({
  engine,
  x,
  secs,
  onClose,
}: {
  engine: Engine;
  x: Item;
  secs: number;
  onClose: () => void;
}) {
  const box = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [tool, setTool] = useState<Mark["kind"]>("arrow");
  const [ink, setInk] = useState<Mark["ink"]>(0);
  const marks = x.marks ?? [];
  const set = (next: Mark[]) =>
    edit(x.key, { marks: next.length ? next : undefined });
  const map = isMap(x.board);
  const { w, h } = SHAPES[engine.shape];
  const b = boardOf(x.board);
  const cued = marks.some((m) => m.at === null);
  /** The moment the board is held at while it is drawn on. */
  const rest = Math.max(1, Math.min(secs - 0.4, 6));
  const cam = useRef<Cam | undefined>(undefined);
  const line = useRef<[number, number][] | null>(null);
  /** When a run-through began, or 0. */
  const run = useRef(0);
  const fresh = useRef(0);

  useEffect(() => {
    const d = box.current;
    if (d && !d.open) d.showModal();
  }, []);
  /** What is being drawn right now, as a mark that is already all there. */
  const live = (): Mark[] => {
    const p = line.current;
    if (!p || p.length < 2) return [];
    const two = tool === "ring" || tool === "spot";
    const pts = two ? [p[0], p[p.length - 1]] : tidy(p, 16);
    return [
      {
        kind: tool,
        ink,
        map: map && !!cam.current,
        at: -9,
        pts: kept(pts, map ? cam.current : undefined, w, h),
      },
    ];
  };
  const paint = useEffectEvent((c: HTMLCanvasElement, now: number) => {
    let t = rest;
    if (run.current) {
      t = (now - run.current) / 1000;
      if (t > secs - 0.1) {
        run.current = 0;
        t = rest;
      }
    }
    const all = run.current
      ? marks
      : [...marks.map((m) => ({ ...m, at: -9 })), ...live()];
    cam.current = engine.board(c, x.board, x.opt, t, secs, all);
  });
  const key = JSON.stringify([marks, x.opt]);
  useEffect(() => {
    fresh.current++;
  }, [key]);
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const [W, H] = dotsFor(c, w, h);
    [c.width, c.height] = [W, H];
    let [since, seen] = [1e9, ""];
    return everyFrame(c, (now, ms) => {
      if ((since += ms) < 31) return;
      const tag = `${fresh.current}|${engine.version}|${line.current?.length ?? ""}`;
      if (tag === seen && !run.current) return;
      [since, seen] = [0, run.current ? "" : tag];
      paint(c, now);
    });
  }, [engine, w, h]);

  const spot = (e: React.PointerEvent<HTMLCanvasElement>): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect();
    return [
      ((e.clientX - r.left) / r.width) * w,
      ((e.clientY - r.top) / r.height) * h,
    ];
  };
  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    run.current = 0;
    line.current = [spot(e)];
  };
  const drag = (e: React.PointerEvent<HTMLCanvasElement>) => {
    line.current?.push(spot(e));
  };
  const up = () => {
    const p = line.current;
    const [a, z] = [p?.[0], p?.[p.length - 1]];
    const [m] = live();
    line.current = null;
    fresh.current++;
    // A tap isn't a mark.
    if (!m || !a || !z || !p) return;
    const wide = Math.max(
      ...p.map((q) => Math.hypot(q[0] - a[0], q[1] - a[1])),
    );
    if (wide < 36) return;
    const last = timed(marks).at(-1)?.at;
    set([
      ...marks,
      {
        ...m,
        at: cued
          ? null
          : +Math.min(secs - 1, last === undefined ? 2.6 : last + 1.5).toFixed(
              1,
            ),
      },
    ]);
  };
  const when = (n: number, by: number) =>
    set(
      marks.map((m, i) =>
        i === n
          ? {
              ...m,
              at: +Math.max(
                0.5,
                Math.min(secs - 1, (m.at ?? 2.6) + by),
              ).toFixed(1),
            }
          : m,
      ),
    );
  return (
    <dialog
      ref={box}
      className={s.draw}
      aria-label={`Draw on ${b?.name}`}
      onClose={onClose}
    >
      <header>
        <h2>Draw on {b?.name}</h2>
        <button
          type="button"
          className={s.small}
          onClick={() => box.current?.close()}
        >
          Done
        </button>
      </header>
      <canvas
        ref={canvas}
        style={{ aspectRatio: `${w} / ${h}` }}
        role="img"
        aria-label="Draw here with a finger or a mouse"
        onPointerDown={down}
        onPointerMove={drag}
        onPointerUp={up}
        onPointerCancel={() => (line.current = null)}
      />
      <div className={s.chips} role="group" aria-label="Tool">
        {TOOLS.map(({ id, name, Icon }) => (
          <Chip
            key={id}
            type="button"
            className="inline-flex items-center gap-1.5"
            pressed={tool === id}
            onClick={() => setTool(id)}
          >
            <Icon className="size-4" aria-hidden /> {name}
          </Chip>
        ))}
      </div>
      <div className={s.inks} role="group" aria-label="Color">
        {INKS.map((name, n) => (
          <button
            key={name}
            type="button"
            aria-pressed={ink === n}
            aria-label={name}
            style={{
              background: [engine.look.accent, "#fff", engine.look.hot][n],
            }}
            onClick={() => setInk(n as Mark["ink"])}
          />
        ))}
        <button
          type="button"
          className={s.small}
          disabled={!marks.length}
          onClick={() => set(marks.slice(0, -1))}
        >
          <Undo2 aria-hidden /> Undo
        </button>
        <button
          type="button"
          className={s.small}
          onClick={() => {
            run.current = performance.now();
          }}
        >
          <Play aria-hidden /> Play it
        </button>
      </div>
      {!!marks.length && (
        <>
          <div className={s.pick} role="group" aria-label="When it draws">
            <span>
              <b>When it draws</b>
              {cued
                ? "When you tap Draw it in the recording studio. With graphics only, one after another"
                : "By itself, at these times"}
            </span>
            <div className={s.chips}>
              <Chip
                type="button"
                pressed={!cued}
                onClick={() => set(timed(marks))}
              >
                By itself
              </Chip>
              <Chip
                type="button"
                pressed={cued}
                onClick={() => set(marks.map((m) => ({ ...m, at: null })))}
              >
                When I say
              </Chip>
            </div>
          </div>
          <ol className={s.marks}>
            {marks.map((m, n) => {
              const T = TOOLS.find((q) => q.id === m.kind)!;
              return (
                <li key={n}>
                  <T.Icon aria-hidden />
                  <span>{T.name}</span>
                  {m.at !== null && (
                    <>
                      <button
                        type="button"
                        aria-label="Sooner"
                        onClick={() => when(n, -0.5)}
                      >
                        <Minus aria-hidden />
                      </button>
                      <b>{m.at.toFixed(1)} s</b>
                      <button
                        type="button"
                        aria-label="Later"
                        onClick={() => when(n, 0.5)}
                      >
                        <Plus aria-hidden />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    aria-label={`Remove the ${T.name.toLowerCase()}`}
                    onClick={() => set(marks.filter((_, q) => q !== n))}
                  >
                    <Trash2 aria-hidden />
                  </button>
                </li>
              );
            })}
          </ol>
        </>
      )}
      <p className={s.note}>
        {map
          ? "What you draw is stuck to the map, so it stays on its town as the map moves."
          : "What you draw stays on this picture's shape."}
      </p>
    </dialog>
  );
}
