"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { Hand, MapPin, RotateCcw } from "lucide-react";
import { Wait } from "@/components/ui/Wait";
import type { Colors } from "@/lib/colors/pick";
import { useOwnColors } from "@/lib/colors/useOwnColors";
import { useUnits } from "@/features/units/store";
import { everyFrame } from "@/lib/motion/clock";
import { wind as speed, windUnit } from "@/lib/units";
import type { Hour } from "@/lib/weather/types";
import { css, paintsOf, pointOf, rgb, windOf, type RGB } from "../scales";
import { exposure, flowOver } from "./flow";
import { groundAt } from "./ground";
import { Table } from "./relief";
import { Streams } from "./streams";
import s from "./WindTable.module.css";

type Reach = ReturnType<typeof exposure>;
const HOURS = 48;

/**
 * Wind Table (upgrade 10.3, owner's pick zzw12:3): the real ground within ten miles as a relief
 * model on a round table, with the forecast wind flowing over and around it. Swiping turns the
 * wind by hand, to see which side the hills shelter; the strip below goes through two days.
 */
export function WindTable({
  hours,
  lat,
  lon,
  tz,
  label,
  colors,
}: {
  hours: Hour[];
  lat: number;
  lon: number;
  tz: string;
  label: string;
  colors?: Colors;
}) {
  const u = useUnits();
  const own = useOwnColors(colors);
  const list = useMemo(() => hours.slice(0, HOURS), [hours]);
  const box = useRef<HTMLDivElement>(null);
  const base = useRef<HTMLCanvasElement>(null);
  const air = useRef<HTMLCanvasElement>(null);
  const pin = useRef<HTMLSpanElement>(null);
  const [i, setI] = useState(0);
  const [mine, setMine] = useState<number | null>(null);
  const [reach, setReach] = useState<Reach | null>(null);
  const [state, setState] = useState<"wait" | "on" | "off">("wait");
  const winds = useMemo(() => list.map((h) => windOf(h.wind)), [list]);
  // Calm hours keep the last direction there was.
  const heading = (k: number) =>
    winds.slice(0, k + 1).findLast((w) => w.from != null)?.from ??
    winds.find((w) => w.from != null)?.from ??
    270;
  const from = mine ?? heading(i);
  const mph = winds[i]?.mph ?? 0;
  const live = useRef({ from, mph });
  const redraw = useRef<() => void>(() => {});
  useEffect(() => {
    live.current = { from, mph };
    redraw.current();
  }, [from, mph]);

  const tools = useRef<Table | null>(null);
  useEffect(() => {
    const el = box.current;
    const [b, a] = [base.current, air.current];
    if (!el || !b || !a) return;
    let on = true;
    const ends: (() => void)[] = [];
    const root = document.documentElement;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const tier = calm ? "low" : (root.dataset.tier ?? "mid");
    const token = (n: string) =>
      getComputedStyle(el).getPropertyValue(n).trim();
    const color = (n: string, def: string): RGB => {
      const v = token(n);
      return rgb(/^#[0-9a-f]{6}$/i.test(v) ? v : def);
    };
    const begin = async () => {
      const ground = await groundAt(lat, lon);
      if (!on) return;
      const flow = flowOver(ground);
      setReach(exposure(flow));
      const w = Math.min(
        tier === "high" ? 860 : 680,
        Math.round(el.clientWidth * Math.min(2, devicePixelRatio || 1)),
      );
      const table = new Table(w, ground);
      tools.current = table;
      const accent = color("--accent", "#f5c86b");
      const metal = color("--metal", "#c9cfda");
      const done = await table.paint(
        b,
        {
          deep: [7, 12, 19],
          mid: [58, 84, 98],
          pale: [214, 224, 226],
          metal,
          accent,
          text: token("--text") || "#eef",
          font: getComputedStyle(el).fontFamily,
        },
        () => on,
      );
      if (!done) return;
      a.width = table.w;
      a.height = table.h;
      const p = pin.current;
      if (p) {
        const [x, y] = table.see(0, 0, table.rise(0, 0));
        p.style.left = `${(x / table.w) * 100}%`;
        p.style.top = `${(y / table.h) * 100}%`;
      }
      const g = a.getContext("2d")!;
      const paints = paintsOf(own);
      const threads = new Streams(
        table,
        flow,
        tier === "high" ? 230 : tier === "mid" ? 140 : 170,
      );
      let [dir, pace] = [live.current.from, live.current.mph];
      const fan = () => {
        // The side the wind comes from glows, with arrows blowing in.
        for (const [half, k] of [
          [30, 0.16],
          [21, 0.28],
          [12, 0.5],
        ]) {
          g.fillStyle = css(accent, k);
          g.beginPath();
          table.loop(g, 1.142, 0, dir - half, dir + half);
          for (let q = dir + half; q >= dir - half; q -= 3) {
            const t = (q * Math.PI) / 180;
            const [x, y] = table.see(Math.sin(t) * 1.018, Math.cos(t) * 1.018);
            g.lineTo(x, y);
          }
          g.fill();
        }
        // And an arrow over the rim shows which way it blows.
        const t = (dir * Math.PI) / 180;
        const [x0, y0] = table.see(
          Math.sin(t) * 1.12,
          Math.cos(t) * 1.12,
          0.05,
        );
        const [x1, y1] = table.see(Math.sin(t) * 0.5, Math.cos(t) * 0.5, 0.05);
        const far = Math.hypot(x1 - x0, y1 - y0) || 1;
        const [ax, ay] = [(x1 - x0) / far, (y1 - y0) / far];
        const l = table.w * 0.105;
        g.lineCap = g.lineJoin = "round";
        for (const [wide, color] of [
          [0.019, "rgb(4 7 14 / 0.75)"],
          [0.009, "#fff"],
        ] as const) {
          g.strokeStyle = color;
          g.lineWidth = table.w * wide;
          g.beginPath();
          g.moveTo(x0, y0);
          g.lineTo(x0 + ax * l, y0 + ay * l);
          for (const side of [-1, 1]) {
            g.moveTo(x0 + ax * l, y0 + ay * l);
            g.lineTo(
              x0 + (ax * 0.62 - ay * side * 0.27) * l,
              y0 + (ay * 0.62 + ax * side * 0.27) * l,
            );
          }
          g.stroke();
        }
      };
      const show = () => {
        g.clearRect(0, 0, a.width, a.height);
        threads.draw(g, pace, paints);
        fan();
      };
      setState("on");
      if (tier === "low") {
        // Still threads: long enough to see where the air goes, redrawn only when it turns.
        const still = () => {
          ({ from: dir, mph: pace } = live.current);
          for (let k = 0; k < 34; k++) threads.step(33, dir, Math.max(6, pace));
          show();
        };
        redraw.current = still;
        still();
        return;
      }
      for (let k = 0; k < 20; k++) threads.step(33, dir, pace);
      ends.push(
        everyFrame(el, (_, ms) => {
          const w2 = live.current;
          let turn = w2.from - dir;
          turn -= Math.round(turn / 360) * 360;
          const k = 1 - Math.exp(-ms / 190);
          dir += turn * k;
          pace += (w2.mph - pace) * k;
          threads.step(ms, dir, pace);
          show();
        }),
      );
    };
    // The model is built once the card is near the screen and the phone has a moment.
    const eye = new IntersectionObserver(
      (es) => {
        if (!es.some((e) => e.isIntersecting)) return;
        eye.disconnect();
        const quiet =
          window.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 200));
        quiet(() => void begin().catch(() => on && setState("off")));
      },
      { rootMargin: "400px" },
    );
    eye.observe(el);
    ends.push(() => eye.disconnect());
    return () => {
      on = false;
      redraw.current = () => {};
      ends.forEach((f) => f());
    };
  }, [lat, lon, own]);

  // Swiping turns the wind; a drag around the rim takes hold of it like a wheel.
  const held = useRef<{ x: number; a: number; rim: boolean } | null>(null);
  const angle = (e: PointerEvent) => {
    const t = tools.current;
    const r = box.current!.getBoundingClientRect();
    if (!t) return { a: 0, r: 0 };
    const [x, z] = t.under(
      ((e.clientX - r.left) / r.width) * t.w,
      ((e.clientY - r.top) / r.height) * t.h,
    );
    return { a: (Math.atan2(x, z) * 180) / Math.PI, r: Math.hypot(x, z) };
  };
  const turn = (e: PointerEvent) => {
    const h = held.current;
    if (!h) return;
    const p = angle(e);
    let by = h.rim ? p.a - h.a : (e.clientX - h.x) * 0.75;
    by -= Math.round(by / 360) * 360;
    h.a = p.a;
    h.x = e.clientX;
    if (by) setMine((((live.current.from + by) % 360) + 360) % 360);
    live.current.from = (((live.current.from + by) % 360) + 360) % 360;
  };

  const time = useMemo(() => {
    const f = new Intl.DateTimeFormat("en-US", {
      weekday: "short",
      hour: "numeric",
      timeZone: tz,
    });
    return (k: number) =>
      k ? f.format(new Date(list[k].start)).replace(",", "") : "Now";
  }, [list, tz]);
  const top = Math.max(20, ...winds.map((w) => w.mph));
  const paints = useMemo(() => paintsOf(own), [own]);
  const share = reach?.all[Math.round(from / 22.5) % 16] ?? 1;
  const off = Math.round((Math.abs(share - 1) * 100) / 5) * 5;
  const name = pointOf(from, true);

  if (state === "off")
    return (
      <p className={s.sad}>
        The shape of the ground didn&apos;t load. It will try again next time.
      </p>
    );
  return (
    <div className={s.wrap}>
      <div className={s.head}>
        <p>
          <b>
            {mph ? `${name[0].toUpperCase()}${name.slice(1)} wind` : "Calm"}
          </b>
          <span>
            {speed(mph, u)} <small>{windUnit(u)}</small>
          </span>
        </p>
        <p className={s.when}>
          {time(i)}
          {mine != null && (
            <button type="button" onClick={() => setMine(null)}>
              <RotateCcw aria-hidden /> Back to the forecast
            </button>
          )}
        </p>
      </div>
      <div
        ref={box}
        className={s.table}
        data-on={state === "on" || undefined}
        data-no-edge
        role="img"
        aria-label={`The land around ${label} with a ${name} wind of ${mph} miles an hour flowing over it`}
        onPointerDown={(e) => {
          if (e.button > 0 || state !== "on") return;
          const p = angle(e);
          held.current = { x: e.clientX, a: p.a, rim: p.r > 0.62 };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={turn}
        onPointerUp={() => (held.current = null)}
        onPointerCancel={() => (held.current = null)}
      >
        {state === "wait" && (
          <div className={s.wait}>
            <Wait as="map" h={210} label="Shaping the land around you" />
          </div>
        )}
        <canvas ref={base} aria-hidden />
        <canvas ref={air} aria-hidden />
        <span ref={pin} className={s.pin} aria-hidden>
          <i />
          <em>
            <MapPin /> {label.split(",")[0]}
          </em>
        </span>
      </div>
      <p className={s.hint}>
        <Hand aria-hidden /> Swipe across the table to turn the wind yourself.
      </p>
      <div className={s.strip}>
        <div className={s.bars} aria-hidden>
          {winds.map((w, k) => (
            <i
              key={k}
              data-at={k === i || undefined}
              style={{
                height: `${10 + 90 * (w.mph / top)}%`,
                background: css(paints.wind(w.mph)),
              }}
            />
          ))}
        </div>
        <input
          type="range"
          min={0}
          max={list.length - 1}
          value={i}
          aria-label="Hour of the forecast"
          aria-valuetext={`${time(i)}, ${name} wind ${mph} miles an hour`}
          onChange={(e) => {
            setI(Number(e.target.value));
            setMine(null);
          }}
        />
        <div className={s.ticks} aria-hidden>
          {[0, 12, 24, 36].map(
            (k) => k < list.length && <span key={k}>{time(k)}</span>,
          )}
        </div>
      </div>
      {reach && (
        <div className={s.spot}>
          <b data-kind={share < 0.9 ? "low" : share > 1.1 ? "high" : "mid"}>
            {share < 0.9 ? "Sheltered" : share > 1.1 ? "Exposed" : "Open"}
          </b>
          <p>
            {off >= 10
              ? `The land makes a ${name} wind about ${off}% ${share < 1 ? "lighter" : "stronger"} at your spot than around it.`
              : `A ${name} wind reaches your spot about as strong as anywhere around it.`}{" "}
            {reach.spread > 0.14 &&
              `It hits you hardest from the ${pointOf(reach.most, true)}; you're best sheltered from the ${pointOf(reach.least, true)}.`}
          </p>
        </div>
      )}
      <p className={s.fine}>
        Hourly wind from the National Weather Service over the real shape of the
        land within 10 miles. An estimate: trees and buildings aren&apos;t in
        it.
      </p>
    </div>
  );
}
