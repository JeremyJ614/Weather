"use client";

import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
} from "react";
import { ChevronLeft, ChevronRight, Dices, Play, Undo2 } from "lucide-react";
import { askTilt, listenTilt } from "@/components/ui/gyro";
import { ratingLabel } from "@/features/replay/archive/types";
import { everyFrame } from "@/lib/motion/clock";
import { fit, lookOf } from "./look";
import { Spirit, type Look } from "./spirit";
import type { Legend } from "./types";
import s from "./Legends.module.css";

const WIDE = 312;
const TALL = 468;

const when = (id: string) =>
  new Date(`${id.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

/** Today's card: an anniversary if there is one, else a new one each day. */
export function ofTheDay(list: Legend[], now: Date): [number, boolean] {
  const md = `-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const same = list
    .map((e, i) => ({ e, i }))
    .filter(({ e }) => e.id.slice(4, 10) === md)
    .sort((a, b) => b.e.lost - a.e.lost)[0];
  if (same) return [same.i, true];
  const day = Math.floor(
    Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86_400_000,
  );
  // Steps through the whole deck before it repeats, and never to the card next door.
  let step = Math.round(list.length * 0.38);
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
  while (gcd(step, list.length) > 1) step++;
  return [(day * step) % list.length, false];
}

/**
 * Storm Legends (upgrade 10.4, owner's pick zzg:1): the famous storms as ghost cards. One card
 * is alive at a time; the others wear a picture of themselves, so a whole deck costs one.
 */
export default function Deck({
  ef,
  onOpen,
}: {
  ef: (k: string) => string;
  onOpen: (id: string) => void;
}) {
  const [list, setList] = useState<Legend[] | null>(null);
  const [gone, setGone] = useState(false);
  useEffect(() => {
    let live = true;
    fetch("/legends/legends.json")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("legends"))))
      .then(
        (l: Legend[]) =>
          live && setList(l.sort((a, b) => b.id.localeCompare(a.id))),
        () => live && setGone(true),
      );
    return () => {
      live = false;
    };
  }, []);
  // The list of events below is whole without it.
  if (gone) return null;
  if (!list) return <div className={s.wait} aria-hidden />;
  return <Cards list={list} ef={ef} onOpen={onOpen} />;
}

function Cards({
  list,
  ef,
  onOpen,
}: {
  list: Legend[];
  ef: (k: string) => string;
  onOpen: (id: string) => void;
}) {
  const root = useRef<HTMLElement>(null);
  const rail = useRef<HTMLUListElement>(null);
  const [[today, same]] = useState(() => ofTheDay(list, new Date()));
  const [at, setAt] = useState(today);
  const [turned, setTurned] = useState<string | null>(null);
  const colors = useMemo(() => list.map((e) => ef(e.ef)), [list, ef]);

  const go = useCallback((i: number, smooth = true) => {
    const el = rail.current?.children[i] as HTMLElement | undefined;
    const box = rail.current;
    if (!el || !box) return;
    box.scrollTo({
      left: el.offsetLeft - (box.clientWidth - el.offsetWidth) / 2,
      behavior:
        smooth && !matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "smooth"
          : "instant",
    });
  }, []);
  // Where it is now, for the drawing loop: state would restart it on every swipe.
  const now = useRef({ at: today, back: false });
  useEffect(() => {
    now.current = { at, back: turned === list[at].id };
  }, [at, turned, list]);
  const settle = useEffectEvent((i: number) => {
    if (i !== at) setAt(i);
    if (turned && turned !== list[i].id) setTurned(null);
  });

  useEffect(() => {
    const box = rail.current!;
    go(today, false);
    let raf = 0;
    const where = () => {
      raf = 0;
      const mid = box.scrollLeft + box.clientWidth / 2;
      let best = 0;
      let far = Infinity;
      for (const [i, el] of [...box.children].entries()) {
        const e = el as HTMLElement;
        const d = Math.abs(e.offsetLeft + e.offsetWidth / 2 - mid);
        if (d < far) [far, best] = [d, i];
      }
      settle(best);
    };
    const on = () => (raf ||= requestAnimationFrame(where));
    box.addEventListener("scroll", on, { passive: true });
    return () => {
      box.removeEventListener("scroll", on);
      cancelAnimationFrame(raf);
    };
  }, [go, today]);

  useEffect(() => {
    const box = rail.current!;
    const html = document.documentElement;
    const tier = html.dataset.tier;
    const still =
      tier === "low" || matchMedia("(prefers-reduced-motion: reduce)").matches;
    let sp: Spirit;
    try {
      sp = new Spirit(tier === "high" ? 320 : 240);
    } catch {
      return;
    }
    const metal = getComputedStyle(html).getPropertyValue("--metal").trim();
    const looks: Look[] = [];
    const look = (i: number) =>
      (looks[i] ??= lookOf(list[i], colors[i], metal || "#b9bec9"));
    const dpr = Math.min(devicePixelRatio, tier === "high" ? 1.8 : 1.3);
    sp.size(Math.round(WIDE * dpr), Math.round(TALL * dpr));
    sp.canvas.className = s.live;
    const slot = (i: number) =>
      box.children[i]?.querySelector<HTMLElement>("[data-face]");
    const copy = (i: number) => {
      const c = slot(i)?.querySelector("canvas:not([data-live])");
      if (!(c instanceof HTMLCanvasElement)) return;
      c.width = sp.canvas.width;
      c.height = sp.canvas.height;
      c.getContext("2d")!.drawImage(sp.canvas, 0, 0);
    };
    sp.canvas.dataset.live = "";
    const painted = new Set<number>();
    const lean = { x: 0, y: 0 };
    let goal: { x: number; y: number } | null = null;
    let phone: { x: number; y: number } | null = null;
    let on = -1;
    let t = 0;
    let beat = 0;
    let push = 0;
    let left = box.scrollLeft;

    /** One neighbor's picture at a time, nearest first. */
    const paintNext = () => {
      const { at: c } = now.current;
      for (const d of still ? [0, 1, -1, 2, -2] : [1, -1, 2, -2]) {
        const i = c + d;
        if (i < 0 || i >= list.length || painted.has(i)) continue;
        sp.wear(look(i));
        sp.draw(3, { x: 0, y: 0 });
        copy(i);
        painted.add(i);
        // Far cards hand their picture back.
        for (const k of painted)
          if (Math.abs(k - c) > 5) {
            const old = slot(k)?.querySelector("canvas:not([data-live])");
            if (old instanceof HTMLCanvasElement) old.width = old.height = 0;
            painted.delete(k);
          }
        return true;
      }
      return false;
    };
    const stop = everyFrame(root.current!, (_, ms) => {
      const { at: c, back } = now.current;
      beat++;
      if (still) {
        paintNext();
        return;
      }
      const moved = box.scrollLeft - left;
      left = box.scrollLeft;
      push += (Math.max(-1, Math.min(1, moved / 26)) - push) * 0.2;
      if (on !== c) {
        // The spirit leaves its picture behind and wakes in the next card.
        if (on >= 0) {
          copy(on);
          painted.add(on);
        }
        on = c;
        t = 3;
        slot(c)?.append(sp.canvas);
      }
      // Between two frames of the live one, a neighbor gets its picture.
      if (beat % 6 === 0 && Math.abs(moved) < 1 && paintNext()) return;
      if (back) return;
      t += ms / 1000;
      const to = goal ?? phone ?? { x: 0, y: 0 };
      const k = 1 - Math.exp(-ms / 130);
      const sway = goal ? 0 : 0.16;
      lean.x +=
        (Math.max(-1, Math.min(1, to.x + push + Math.sin(t * 0.7) * sway)) -
          lean.x) *
        k;
      lean.y += (to.y + Math.sin(t * 0.53 + 1) * sway * 0.7 - lean.y) * k;
      if (tier !== "high" && beat % 2) return;
      sp.wear(look(c));
      sp.draw(t, lean);
      const card = slot(c)?.closest<HTMLElement>("[data-tilt]");
      if (card)
        card.style.transform = `rotateX(${(-lean.y * 9).toFixed(2)}deg) rotateY(${(lean.x * 13).toFixed(2)}deg)`;
    });
    const move = (e: PointerEvent) => {
      const el = (e.target as Element).closest?.("[data-tilt]");
      if (!el || el !== slot(on)?.closest("[data-tilt]")) return (goal = null);
      const r = el.getBoundingClientRect();
      goal = {
        x: Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1)),
        y: Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height) * 2 - 1)),
      };
      return goal;
    };
    const off = () => (goal = null);
    let deaf = () => {};
    if (!still) {
      box.addEventListener("pointermove", move, { passive: true });
      box.addEventListener("pointerleave", off);
      box.addEventListener("pointercancel", off);
      box.addEventListener("pointerup", off);
      if (matchMedia("(pointer: coarse)").matches)
        deaf = listenTilt(box, (v) => (phone = v));
    }
    return () => {
      stop();
      deaf();
      box.removeEventListener("pointermove", move);
      box.removeEventListener("pointerleave", off);
      box.removeEventListener("pointercancel", off);
      box.removeEventListener("pointerup", off);
      sp.free();
    };
  }, [list, colors]);

  const e = list[at];
  return (
    <section ref={root} className={s.deck} aria-label="Storm Legends">
      <header className={s.head}>
        <h2>Storm Legends</h2>
        <button
          type="button"
          onClick={() => {
            let i = at;
            while (i === at) i = Math.floor(Math.random() * list.length);
            go(i);
          }}
        >
          <Dices className="size-4" aria-hidden />
          Shuffle
        </button>
      </header>
      <ul ref={rail} className={s.rail}>
        {list.map((x, i) => (
          <Slot
            key={x.id}
            e={x}
            color={colors[i]}
            ribbon={
              i === today
                ? same
                  ? `On this day in ${x.id.slice(0, 4)}`
                  : "Legend of the day"
                : ""
            }
            near={Math.abs(i - at) < 4}
            here={i === at}
            back={turned === x.id}
            onTurn={() => {
              void askTilt();
              if (i !== at) go(i);
              else setTurned(turned === x.id ? null : x.id);
            }}
            onOpen={() => onOpen(x.id)}
          />
        ))}
      </ul>
      <div className={s.scrub}>
        <button
          type="button"
          aria-label="Previous legend"
          disabled={!at}
          onClick={() => go(at - 1)}
        >
          <ChevronLeft aria-hidden />
        </button>
        <div className={s.line}>
          <div aria-hidden>
            {list.map((x, i) => (
              <i
                key={x.id}
                style={{ background: colors[i] }}
                data-on={i === at || undefined}
              />
            ))}
          </div>
          <input
            type="range"
            min={0}
            max={list.length - 1}
            value={at}
            onChange={(v) => go(Number(v.target.value))}
            aria-label="Pick a legend"
            aria-valuetext={`${e.name}, ${when(e.id)}`}
          />
        </div>
        <button
          type="button"
          aria-label="Next legend"
          disabled={at === list.length - 1}
          onClick={() => go(at + 1)}
        >
          <ChevronRight aria-hidden />
        </button>
      </div>
    </section>
  );
}

function Slot({
  e,
  color,
  ribbon,
  near,
  here,
  back,
  onTurn,
  onOpen,
}: {
  e: Legend;
  color: string;
  ribbon: string;
  /** Close enough to be worth its picture and its back. */
  near: boolean;
  here: boolean;
  back: boolean;
  onTurn: () => void;
  onOpen: () => void;
}) {
  const rating = ratingLabel(e.ef, e.scale);
  return (
    <li
      className={s.slot}
      style={{ "--ef": color } as React.CSSProperties}
      data-here={here || undefined}
    >
      <div className={s.tilt} data-tilt>
        <div className={s.both} data-back={back || undefined}>
          <button
            type="button"
            className={s.front}
            onClick={onTurn}
            inert={back}
            aria-label={`${e.name}, ${when(e.id)}, ${rating}. ${here ? "Turn it over for the story" : "Bring it to the front"}`}
          >
            <span data-face className={s.face}>
              <canvas aria-hidden />
            </span>
            {ribbon && <span className={s.ribbon}>{ribbon}</span>}
            <span className={s.seal}>{rating}</span>
            <span className={s.plate}>
              <small>{when(e.id)}</small>
              <b data-long={e.name.length > 21 || undefined}>{e.name}</b>
              <i>{e.region}</i>
              <span className={s.figs}>
                <span>
                  <b>{Math.round(e.path.mi)}</b> mile path
                </span>
                <span>
                  <b>{e.count}</b> {e.count === 1 ? "tornado" : "tornadoes"}
                </span>
                {e.lost > 0 && (
                  <span>
                    <b>{e.lost}</b> lives lost
                  </span>
                )}
              </span>
            </span>
          </button>
          {near && <Story e={e} back={back} onTurn={onTurn} onOpen={onOpen} />}
        </div>
      </div>
    </li>
  );
}

/** The back: the story, the figures that matter, and the path on the ground. */
function Story({
  e,
  back,
  onTurn,
  onOpen,
}: {
  e: Legend;
  back: boolean;
  onTurn: () => void;
  onOpen: () => void;
}) {
  const map = useMemo(() => {
    const { tracks, miles } = fit(e.tracks, 0.12);
    const line = (t: number[]) =>
      t
        .map((v, i) =>
          i % 2
            ? ((1 - v) * 100).toFixed(1)
            : `${i ? "L" : "M"}${(v * 100).toFixed(1)} `,
        )
        .join("");
    const bar =
      [1, 2, 5, 10, 20, 50, 100].findLast((m) => m < miles * 0.32) ?? 1;
    return { d: tracks.map(line), bar, wide: (bar / miles) * 100 };
  }, [e]);
  const named = ratingLabel(e.path.ef, e.scale);
  return (
    <div className={s.back} inert={!back}>
      <header>
        <b>{e.name}</b>
        <button type="button" onClick={onTurn} aria-label="Turn it back over">
          <Undo2 aria-hidden />
        </button>
      </header>
      <div className={s.scroll}>
        <figure>
          <svg viewBox="0 0 100 100" aria-hidden>
            {map.d.slice(1).map((d, i) => (
              <path key={i} d={d} />
            ))}
            <path d={map.d[0]} data-main pathLength={1} />
            <g transform="translate(5 95)">
              <path d={`M0 -2V0H${map.wide.toFixed(1)}V-2`} />
            </g>
          </svg>
          <figcaption>
            <span>{map.bar === 1 ? "1 mile" : `${map.bar} miles`}</span>
            <b>{e.path.name}</b>
            {named}, {e.path.mi} miles long
            {e.path.yd > 0 &&
              `, up to ${e.path.yd.toLocaleString("en-US")} yards wide`}
            {e.path.built && " (path rebuilt from documented damage)"}
          </figcaption>
        </figure>
        <p>{e.text}</p>
        {e.facts.length > 0 && (
          <dl>
            {e.facts.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
      <footer>
        <button type="button" onClick={onOpen}>
          <Play className="size-4" aria-hidden />
          Watch it happen
        </button>
      </footer>
    </div>
  );
}
