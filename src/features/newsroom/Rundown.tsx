"use client";

import dynamic from "next/dynamic";
import { useRef, useState, useSyncExternalStore } from "react";
import {
  ArrowDown,
  ArrowUp,
  Copy,
  GripVertical,
  ImagePlus,
  Minus,
  PenLine,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { Chip } from "@/components/ui/Chip";
import { dropPicture, keepPicture } from "@/lib/client/pictures";
import { item, mmss, moved, type Item } from "@/lib/newsroom/show";
import { boardOf } from "./boards";
import { Engine, type Scene } from "./engine";
import { Still } from "./Still";
import { change, edit, useMade } from "./store";
import type { Tape } from "./tape";
import s from "./Newsroom.module.css";

const Draw = dynamic(() => import("./studio/Draw").then((m) => m.Draw), {
  ssr: false,
});

/** The running order. Tap a row to change it, drag the grip (or use the arrows) to move it. */
export function Rundown({
  engine,
  tape,
  scenes,
  items,
}: {
  engine: Engine;
  tape: Tape;
  scenes: Scene[];
  items: Item[];
}) {
  const [open, setOpen] = useState<string | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const drag = useRef<{
    from: number;
    to: number;
    y: number;
    h: number;
  } | null>(null);
  const on = useSyncExternalStore(
    tape.listen,
    () => Engine.at(scenes, tape.T).i,
    () => -1,
  );
  const rows = () => [...(list.current?.children ?? [])] as HTMLElement[];
  const place = (dy: number) => {
    const d = drag.current;
    if (!d) return;
    rows().forEach((r, i) => {
      const by =
        i === d.from
          ? dy
          : i > d.from && i <= d.to
            ? -d.h
            : i < d.from && i >= d.to
              ? d.h
              : 0;
      r.style.transform = by ? `translateY(${by}px)` : "";
    });
  };
  const start = (i: number) => (e: React.PointerEvent<HTMLButtonElement>) => {
    const r = rows()[i];
    if (!r) return;
    setOpen(null);
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { from: i, to: i, y: e.clientY, h: 0 };
    r.dataset.held = "";
    // The open row folds first; its height is read once it has.
    requestAnimationFrame(() => {
      if (drag.current) drag.current.h = r.offsetHeight + 8;
    });
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d?.h) return;
    const dy = e.clientY - d.y;
    d.to = Math.max(
      0,
      Math.min(items.length - 1, d.from + Math.round(dy / d.h)),
    );
    place(dy);
  };
  const drop = () => {
    const d = drag.current;
    drag.current = null;
    rows().forEach((r) => {
      r.style.transform = "";
      delete r.dataset.held;
    });
    if (d && d.to !== d.from) change({ items: moved(items, d.from, d.to) });
  };
  const from = (i: number) =>
    scenes.slice(0, i).reduce((a, x) => a + x.secs, 0);

  return (
    <ol ref={list} className={s.rundown}>
      {items.map((x, i) => (
        <li key={x.key} className={s.row} data-on={on === i || undefined}>
          <div className={s.rowtop}>
            <button
              type="button"
              className={s.grip}
              aria-label={`Move ${boardOf(x.board)?.name}`}
              onPointerDown={start(i)}
              onPointerMove={move}
              onPointerUp={drop}
              onPointerCancel={drop}
            >
              <GripVertical aria-hidden />
            </button>
            <button
              type="button"
              className={s.thumb}
              aria-label={`Show ${boardOf(x.board)?.name} on the monitor`}
              onClick={() =>
                tape.seek(from(i) + Math.min(5.5, (scenes[i]?.secs ?? 6) - 0.2))
              }
            >
              <Still engine={engine} board={x.board} opt={x.opt} wide={256} />
            </button>
            <Row
              engine={engine}
              x={x}
              secs={scenes[i]?.secs ?? 0}
              open={open === x.key}
              onOpen={() => setOpen(open === x.key ? null : x.key)}
            />
          </div>
          {open === x.key && (
            <Editor
              engine={engine}
              x={x}
              i={i}
              n={items.length}
              items={items}
              secs={scenes[i]?.secs ?? 0}
            />
          )}
        </li>
      ))}
    </ol>
  );
}

function Row({
  engine,
  x,
  secs,
  open,
  onOpen,
}: {
  engine: Engine;
  x: Item;
  secs: number;
  open: boolean;
  onOpen: () => void;
}) {
  const m = useMade(engine, x.board, x.opt);
  return (
    <button
      type="button"
      className={s.rowname}
      aria-expanded={open}
      onClick={onOpen}
    >
      <b>{boardOf(x.board)?.name}</b>
      <span data-down={m.state === "down" || undefined}>
        {m.state === "ready"
          ? m.fact || boardOf(x.board)?.about
          : m.state === "down"
            ? m.why || "This one didn't load. Trying again in a moment."
            : m.state === "loading"
              ? "Getting the newest data…"
              : "Waiting its turn"}
      </span>
      <em>{mmss(secs)}</em>
    </button>
  );
}

/** Everything one board on the show can change. */
function Editor({
  engine,
  x,
  i,
  n,
  items,
  secs,
}: {
  engine: Engine;
  x: Item;
  i: number;
  n: number;
  items: Item[];
  secs: number;
}) {
  const b = boardOf(x.board);
  const m = useMade(engine, x.board, x.opt);
  const file = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState("");
  const [drawing, setDrawing] = useState(false);
  if (!b) return null;
  const set = (id: string, v: string) =>
    edit(x.key, { opt: { ...x.opt, [id]: v } });
  const pick = async (f: File | undefined) => {
    if (!f) return;
    setErr("");
    try {
      const old = x.opt.picture;
      const id = await keepPicture(f);
      set("picture", id);
      if (old && !items.some((q) => q.key !== x.key && q.opt.picture === old))
        void dropPicture(old).catch(() => {});
    } catch {
      setErr("That picture couldn't be kept on this phone. Try a smaller one.");
    }
  };
  return (
    <div className={s.editor}>
      {b.opts?.map((o) => (
        <div key={o.id} className={s.field}>
          <span>{o.label}</span>
          <div className={s.chips} role="group" aria-label={o.label}>
            {o.choices.map((c) => (
              <Chip
                key={c.id}
                type="button"
                pressed={(x.opt[o.id] ?? o.start) === c.id}
                onClick={() => set(o.id, c.id)}
              >
                {c.name}
              </Chip>
            ))}
          </div>
        </div>
      ))}
      {x.board === "photo" && (
        <div className={s.field}>
          <span>Your picture</span>
          <input
            ref={file}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => void pick(e.target.files?.[0])}
          />
          <button
            type="button"
            className={s.small}
            onClick={() => file.current?.click()}
          >
            <ImagePlus aria-hidden />{" "}
            {x.opt.picture ? "Choose another" : "Choose a picture"}
          </button>
          {err && <p className={s.err}>{err}</p>}
        </div>
      )}
      {(x.board === "photo" || x.board === "note") && (
        <label className={s.field}>
          <span>Title</span>
          <input
            className={s.input}
            value={x.opt.title ?? ""}
            maxLength={60}
            placeholder={
              x.board === "photo" ? "Where it was taken" : "What it is about"
            }
            onChange={(e) => set("title", e.target.value)}
          />
        </label>
      )}
      {x.board === "photo" && (
        <label className={s.field}>
          <span>Line under it</span>
          <input
            className={s.input}
            value={x.opt.line ?? ""}
            maxLength={90}
            placeholder="Who took it, and when"
            onChange={(e) => set("line", e.target.value)}
          />
        </label>
      )}
      {x.board === "note" && (
        <label className={s.field}>
          <span>Your points, one on each line</span>
          <textarea
            className={s.input}
            rows={4}
            value={x.opt.lines ?? ""}
            maxLength={600}
            onChange={(e) => set("lines", e.target.value)}
          />
        </label>
      )}
      <div className={s.field}>
        <span>Time on air</span>
        <div className={s.step}>
          <button
            type="button"
            aria-label="One second less"
            onClick={() =>
              edit(x.key, { secs: Math.max(3, Math.round(secs) - 1) })
            }
          >
            <Minus aria-hidden />
          </button>
          <b>
            {x.secs
              ? `${x.secs} seconds`
              : `${secs} seconds, as long as the words take`}
          </b>
          <button
            type="button"
            aria-label="One second more"
            onClick={() =>
              edit(x.key, { secs: Math.min(60, Math.round(secs) + 1) })
            }
          >
            <Plus aria-hidden />
          </button>
          {x.secs !== null && (
            <button
              type="button"
              aria-label="Follow the words again"
              onClick={() => edit(x.key, { secs: null })}
            >
              <RotateCcw aria-hidden />
            </button>
          )}
        </div>
      </div>
      <button
        type="button"
        className={s.small}
        disabled={m.state !== "ready"}
        onClick={() => setDrawing(true)}
      >
        <PenLine aria-hidden />{" "}
        {x.marks?.length
          ? `Drawn on it: ${x.marks.length}. Change it`
          : "Draw on this board"}
      </button>
      {drawing && (
        <Draw
          engine={engine}
          x={x}
          secs={secs}
          onClose={() => setDrawing(false)}
        />
      )}
      <Words x={x} written={m.words} />
      <div className={s.acts}>
        <button
          type="button"
          disabled={!i}
          onClick={() => change({ items: moved(items, i, i - 1) })}
        >
          <ArrowUp aria-hidden /> Up
        </button>
        <button
          type="button"
          disabled={i === n - 1}
          onClick={() => change({ items: moved(items, i, i + 1) })}
        >
          <ArrowDown aria-hidden /> Down
        </button>
        <button
          type="button"
          onClick={() =>
            change({
              items: [
                ...items.slice(0, i + 1),
                { ...item(x.board, x.opt), secs: x.secs, script: x.script },
                ...items.slice(i + 1),
              ],
            })
          }
        >
          <Copy aria-hidden /> Copy
        </button>
        <button
          type="button"
          onClick={() =>
            change({ items: items.filter((q) => q.key !== x.key) })
          }
        >
          <Trash2 aria-hidden /> Take off
        </button>
      </div>
    </div>
  );
}

/** What is said over a board: written from its data, and the owner's to change. */
export function Words({
  x,
  written,
  big,
}: {
  x: Item;
  written: string;
  big?: boolean;
}) {
  const own = x.script !== null;
  return (
    <label className={s.field}>
      <span>
        {big ? boardOf(x.board)?.name : "What you say"}
        {own && (
          <button
            type="button"
            className={s.link}
            onClick={() => edit(x.key, { script: null })}
          >
            Use the written words
          </button>
        )}
      </span>
      <textarea
        className={s.input}
        rows={Math.max(2, Math.ceil((x.script ?? written).length / 42))}
        value={x.script ?? written}
        maxLength={2000}
        placeholder={written ? "" : "The words come with the data."}
        onChange={(e) =>
          edit(x.key, {
            script: e.target.value === written ? null : e.target.value,
          })
        }
      />
    </label>
  );
}
