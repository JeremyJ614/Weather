"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import {
  CloudHail,
  CloudLightning,
  CloudRain,
  Droplets,
  Hand,
  Navigation,
  Snowflake,
  Sunrise,
  Sunset,
  Thermometer,
  ThermometerSnowflake,
  Umbrella,
  Wind,
  type LucideIcon,
} from "lucide-react";
import type { Colors } from "@/lib/colors/pick";
import { useOwnColors } from "@/lib/colors/useOwnColors";
import { useUnits } from "@/features/units/store";
import { kindFor } from "@/features/weather/kinds";
import { skyMoment } from "@/features/sky/moment";
import type { Painter, Tier } from "@/features/sky/paint";
import { everyFrame } from "@/lib/motion/clock";
import { onScreen } from "@/lib/motion/screen";
import { degree, temp, wind } from "@/lib/units";
import { sunTimes } from "@/lib/weather/astro";
import type { Hour } from "@/lib/weather/types";
import { momentsOf, type Moment } from "../moments";
import { paintsOf, windOf } from "../scales";
import { Ring } from "./ring";
import s from "./StormDial.module.css";

const HOUR = 3600_000;
const KNOWN = "sswx-dial";
const ICON: Record<Moment["icon"], LucideIcon> = {
  rain: CloudRain,
  snow: Snowflake,
  ice: CloudHail,
  storm: CloudLightning,
  dry: Umbrella,
  warm: Thermometer,
  cold: ThermometerSnowflake,
  wind: Wind,
  sun: Sunrise,
  moon: Sunset,
};

/**
 * Storm Dial (upgrade 10.3, owner's pick zzw12:0): the coming days on a ring you turn. The needle
 * stays put; the hours, temperatures and rain chances turn under it, the glass shows that hour's
 * sky, and the page's own sky goes along. The buttons spin it to the hours that matter.
 */
export function StormDial({
  hours,
  lat,
  lon,
  tz,
  colors,
}: {
  hours: Hour[];
  lat: number;
  lon: number;
  tz: string;
  colors?: Colors;
}) {
  const u = useUnits();
  const own = useOwnColors(colors);
  const dial = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const glass = useRef<HTMLDivElement>(null);
  const grip = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const [opened] = useState(() => Date.now());
  const go = useRef<(hour: number) => void>(() => {});
  const hand = useRef<{
    down: (e: PointerEvent) => void;
    move: (e: PointerEvent) => void;
    up: () => void;
  } | null>(null);
  const t0 = Date.parse(hours[0].start);
  const moments = useMemo(() => {
    // Never behind the forecast's own first hour, so a page left open stays right.
    const now = Math.max(opened, t0);
    const suns = [0, 1].map((d) => {
      const day = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(
        new Date(now + d * 24 * HOUR),
      );
      return sunTimes(lat, lon, new Date(`${day}T12:00:00Z`));
    });
    return momentsOf(hours, suns, now);
  }, [hours, lat, lon, tz, t0, opened]);
  const clock = useMemo(() => {
    const time = new Intl.DateTimeFormat("en-US", {
      hour: "numeric",
      timeZone: tz,
    });
    const exact = new Intl.DateTimeFormat("en-US", {
      hour: "numeric",
      minute: "2-digit",
      timeZone: tz,
    });
    const day = new Intl.DateTimeFormat("en-US", {
      weekday: "short",
      timeZone: tz,
    });
    return { time, exact, day };
  }, [tz]);

  useEffect(() => {
    const el = dial.current;
    const c = canvas.current;
    const box = glass.current;
    if (!el || !c || !box) return;
    const root = document.documentElement;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const tier = calm ? "low" : ((root.dataset.tier as Tier) ?? "mid");
    const token = (n: string) =>
      getComputedStyle(el).getPropertyValue(n).trim();
    const ring = new Ring(c, hours, tz, paintsOf(own), u, {
      text: token("--text"),
      accent: token("--accent"),
      dim: token("--muted"),
      font: getComputedStyle(el).fontFamily,
    });
    const say = (k: string) =>
      el.querySelector<HTMLElement>(`[data-say="${k}"]`);
    const start = Math.min(1, Math.max(0, (Date.now() - t0) / HOUR));
    const last = hours.length - 1;
    let [sel, goal, vel] = [start, start, 0];
    let held: { a: number; r: number; x: number; t: number } | null = null;
    let sky: Painter | null = null;
    let [skyAt, told, click] = [0, -1, Math.round(start)];
    let stop: (() => void) | null = null;
    const isNow = () => sel < start + 0.45;

    const words = () => {
      const i = Math.min(last, Math.max(0, Math.round(sel)));
      const h = hours[i];
      const now = isNow();
      const lo = Math.min(last - 1, Math.max(0, Math.floor(sel)));
      const f =
        hours[lo].temp + (hours[lo + 1].temp - hours[lo].temp) * (sel - lo);
      const put = (k: string, v: string) => {
        const n = say(k);
        if (n && n.textContent !== v) n.textContent = v;
      };
      put("temp", `${temp(f, u)}`);
      if (told === (now ? -2 : i)) return;
      told = now ? -2 : i;
      const d = new Date(h.start);
      const w = windOf(h.wind);
      put(
        "when",
        now ? "Now" : `${clock.day.format(d)} ${clock.time.format(d)}`,
      );
      put("what", h.short);
      put("pop", `${h.pop ?? 0}%`);
      put(
        "wind",
        `${w.from == null ? "" : `${h.wind.split(" ")[0]} `}${wind(w.mph, u)}`,
      );
      const arrow = say("arrow");
      if (arrow) {
        arrow.style.transform = `rotate(${(w.from ?? 0) + 135}deg)`;
        arrow.style.visibility = w.from == null ? "hidden" : "";
      }
      el.setAttribute("aria-valuenow", String(i));
      el.setAttribute(
        "aria-valuetext",
        `${now ? "Now" : `${clock.day.format(d)} ${clock.time.format(d)}`}, ${temp(h.temp, u)} degrees, ${h.short}, rain chance ${h.pop ?? 0} percent, wind ${h.wind}`,
      );
      setAt(now ? 0 : i);
    };
    const paint = (rest: boolean) => {
      ring.draw(sel);
      if (grip.current)
        grip.current.style.transform = `rotate(${-sel * 15}deg)`;
      words();
      const t = performance.now();
      if (rest || t - skyAt > (tier === "low" ? 260 : 75)) {
        skyAt = t;
        // A pull past either end stretches the ring a little; the hour read stays inside the list.
        const h = hours[Math.max(0, Math.min(last, Math.round(sel)))];
        const when = t0 + sel * HOUR;
        sky?.show(
          {
            at: when,
            lat,
            lon,
            kind: kindFor(h.short, h.isDay),
            wind: windOf(h.wind).mph,
          },
          !rest,
        );
        skyMoment.set(isNow() ? null : when, !rest);
      }
    };
    const frame = (_: number, ms: number) => {
      const dt = Math.min(0.04, ms / 1000);
      if (!held) {
        // A heavy ring on a good bearing: it glides, then settles into the hour.
        for (let n = 0; n < 2; n++) {
          vel += ((goal - sel) * 90 - vel * 17) * (dt / 2);
          sel += vel * (dt / 2);
        }
        if (Math.abs(goal - sel) < 0.004 && Math.abs(vel) < 0.02) {
          [sel, vel] = [goal, 0];
          stop?.();
          stop = null;
          paint(true);
          return;
        }
      }
      const c2 = Math.round(sel);
      if (held && c2 !== click) navigator.vibrate?.(4);
      click = c2;
      paint(false);
    };
    const run = () => {
      stop ??= everyFrame(el, frame);
    };
    const aim = (h: number) => {
      const near = Math.min(last, Math.max(start, h));
      goal = near < start + 0.5 ? start : near;
      run();
    };
    go.current = aim;

    const polar = (e: { clientX: number; clientY: number }) => {
      const b = el.getBoundingClientRect();
      const [x, y] = [
        e.clientX - b.left - b.width / 2,
        e.clientY - b.top - b.height / 2,
      ];
      return { a: Math.atan2(y, x), r: Math.hypot(x, y) / (b.width / 2) };
    };
    hand.current = {
      down(e) {
        if (e.button > 0) return;
        const p = polar(e);
        if (p.r > 1.02) return;
        held = { ...p, x: e.clientX, t: e.timeStamp };
        vel = 0;
        el.setPointerCapture(e.pointerId);
        el.dataset.held = "";
        run();
      },
      move(e) {
        if (!held) return;
        const p = polar(e);
        // On the glass a sideways swipe turns it; on the ring it follows the finger around.
        let d = p.a - held.a;
        d -= Math.round(d / (Math.PI * 2)) * Math.PI * 2;
        const by =
          held.r < 0.4 ? (held.x - e.clientX) / 26 : (-d / (Math.PI * 2)) * 24;
        const past = sel < start ? start - sel : sel > last ? sel - last : 0;
        sel += by / (1 + past * 3);
        sel = Math.min(last + 0.9, Math.max(start - 0.9, sel));
        const dt = Math.max(8, e.timeStamp - held.t) / 1000;
        vel = vel * 0.6 + (by / dt) * 0.4;
        held = { ...p, r: held.r, x: e.clientX, t: e.timeStamp };
      },
      up() {
        if (!held) return;
        held = null;
        delete el.dataset.held;
        vel = Math.max(-34, Math.min(34, vel));
        aim(Math.round(sel + vel * 0.22));
        if (Math.abs(goal - start) > 0.5) remember();
      },
    };

    const ends: (() => void)[] = [() => stop?.()];
    const ro = new ResizeObserver(() => ring.fit() && paint(!stop));
    ro.observe(el);
    ends.push(() => ro.disconnect());
    let shown = false;
    ends.push(
      onScreen(el, (on) => {
        sky?.rest(!on);
        if (!on) {
          // Gone from sight: the page's own sky goes back to the present.
          if (shown) skyMoment.set(null);
          return;
        }
        if (!shown) {
          shown = true;
          void import("@/features/sky/paint").then((m) => {
            if (!el.isConnected) return;
            sky = new m.Painter(box, tier);
            paint(true);
            box.dataset.on = "";
          });
          // The first time ever, it turns a little by itself to show that it can.
          if (tier !== "low" && !remembered()) {
            const t = [
              setTimeout(() => !held && aim(start + 3), 1500),
              setTimeout(() => !held && sel > start && aim(start), 2300),
            ];
            ends.push(() => t.forEach(clearTimeout));
          }
        } else if (!isNow()) skyMoment.set(t0 + sel * HOUR);
      }),
    );
    return () => {
      ends.forEach((f) => f());
      skyMoment.set(null);
      hand.current = null;
      box.replaceChildren();
      delete box.dataset.on;
    };
  }, [hours, t0, lat, lon, tz, own, u, clock]);

  const hourOf = (m: Moment) => (m.at - t0) / HOUR;
  return (
    <div className={s.wrap}>
      <div
        ref={dial}
        className={s.dial}
        role="slider"
        tabIndex={0}
        aria-label="Storm Dial: turn it to see any hour"
        aria-valuemin={0}
        aria-valuemax={hours.length - 1}
        aria-valuenow={0}
        data-no-edge
        onPointerDown={(e) => hand.current?.down(e)}
        onPointerMove={(e) => hand.current?.move(e)}
        onPointerUp={() => hand.current?.up()}
        onPointerCancel={() => hand.current?.up()}
        onKeyDown={(e) => {
          const by = {
            ArrowRight: 1,
            ArrowUp: 1,
            ArrowLeft: -1,
            ArrowDown: -1,
            PageUp: 6,
            PageDown: -6,
            Home: -999,
            End: 999,
          }[e.key];
          if (!by) return;
          e.preventDefault();
          go.current(at + by);
        }}
      >
        <div className={s.metal} aria-hidden />
        <div ref={grip} className={s.grip} aria-hidden />
        <div className={s.well} aria-hidden />
        <canvas ref={canvas} className={s.ring} aria-hidden />
        <div className={s.glass}>
          <div ref={glass} className={s.sky} aria-hidden />
          <div className={s.read} aria-hidden>
            <p data-say="when" className={s.when} />
            <p className={s.temp}>
              <span data-say="temp" />
              <sup>{degree(u)}</sup>
            </p>
            <p data-say="what" className={s.what} />
            <p className={s.more}>
              <span>
                <Droplets /> <b data-say="pop" />
              </span>
              <span>
                <i data-say="arrow">
                  <Navigation />
                </i>
                <b data-say="wind" />
              </span>
            </p>
          </div>
          <div className={s.gloss} aria-hidden />
        </div>
        <div className={s.needle} aria-hidden />
      </div>
      <div className={s.side}>
        <p className={s.hint}>
          <Hand aria-hidden /> Turn the ring to see any hour. Each full turn is
          a day.
        </p>
        <div className={s.jumps} role="group" aria-label="Spin to">
          <button
            type="button"
            aria-pressed={at === 0}
            onClick={() => go.current(0)}
          >
            <i className={s.dot} aria-hidden /> Now
          </button>
          {moments.map((m) => {
            const Icon = ICON[m.icon];
            const h = Math.round(hourOf(m));
            const sun = m.id === "rise" || m.id === "set";
            const d = new Date(m.at);
            return (
              <button
                key={m.id}
                type="button"
                aria-pressed={at === h && at > 0}
                onClick={() => {
                  remember();
                  go.current(sun ? hourOf(m) : h);
                }}
              >
                <Icon aria-hidden /> {m.label}
                <b>{(sun ? clock.exact : clock.time).format(d)}</b>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

const remembered = () => {
  try {
    return !!localStorage.getItem(KNOWN);
  } catch {
    return true;
  }
};
const remember = () => {
  try {
    localStorage.setItem(KNOWN, "1");
  } catch {}
};
