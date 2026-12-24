import { readPicture } from "@/lib/client/pictures";
import {
  daysOf,
  factsOf,
  hourName,
  weekday,
  wetSpells,
  type Day,
  type Fact,
  type Tone,
} from "@/lib/newsroom/story";
import * as say from "@/lib/newsroom/words";
import { moonTexture } from "@/components/sky/MoonSphere";
import { moonView, paintMoon } from "@/lib/sky/moonShade";
import { moonPhase, sunTimes } from "@/lib/weather/astro";
import type { Hour, WeatherBundle } from "@/lib/weather/types";
import {
  alertsAt,
  current,
  forecast,
  recordBooks,
  spcAt,
  type Books,
} from "../data/feeds";
import { cloudLoop, type Loop } from "../data/loops";
import {
  alpha,
  back,
  clear,
  count,
  frontLine,
  glass,
  ground,
  plain,
  rise,
  rr,
  SAFE,
  scrim,
  TAU,
  title,
  txt,
  wide,
  wrap,
} from "../kit/pen";
import { drawSymbol, moon, symbolOf } from "../kit/sky";
import { strap } from "../kit/strap";
import { between, project, spot, type Cam } from "../map/camera";
import { inkAt, tempInk } from "../map/inks";
import { NATION } from "../map/relief";
import {
  board,
  clock,
  dateLine,
  easeIO,
  fly,
  hour24,
  nightAt,
  pop,
  ramp,
  ring,
  stage,
  when,
  ymdOf,
  type Ctx,
  type Frame,
  type Stage,
} from "./kit";

const DAY = 86400_000;
const place = (c: Ctx) => c.place.label.split(",")[0];

/** The map leaning away under the panels: the show never leaves the ground. */
const under = (c: Ctx) => stage(c, "region", { tilt: 27 });
function backdrop(f: Frame, s: Stage, t: number, secs: number, dim = 0.4) {
  ground(f, {
    cam: fly(s, t, secs, 1.5),
    night: nightAt(Date.now(), s.place.lat, s.place.lon),
    dim,
  });
  scrim(f, "top", f.h * 0.5, 0.5);
}
const TONE: Record<Tone, "hot" | "second" | "cold" | "soft" | "accent"> = {
  danger: "hot",
  wet: "second",
  cold: "cold",
  warm: "hot",
  wind: "soft",
  calm: "accent",
};

/* ---------- opening */

type Open = {
  s: Stage;
  sky: Loop | null;
  over: string;
  name: string;
  lead?: Fact;
  hour: number;
  line: string;
};
const opening = board<Open>({
  id: "open",
  name: "Opening",
  about:
    "A dive from space through real clouds to your town, with the show's title",
  group: "show",
  secs: 7,
  heavy: true,
  async load(c) {
    const s = await stage(c, "region", { tilt: 20 });
    const [sky, wx, alerts, spc] = await Promise.all([
      cloudLoop(NATION, 1).catch(() => null),
      forecast(c.place).catch(() => null),
      alertsAt(c.place).catch(() => []),
      spcAt(c.place).catch(() => []),
    ]);
    return {
      s,
      sky,
      over: c.show ? place(c) : "StormSync Weather",
      name: c.show || `${place(c)} forecast`,
      lead: wx
        ? factsOf({
            wx,
            alerts,
            spc: spc.map((d) => ({ day: d.day, cat: d.cat })),
          })[0]
        : undefined,
      hour: hour24(c.now, c.tz),
      line: `${dateLine(c.now, c.tz)}${c.who ? `, with ${c.who}` : ""}`,
    };
  },
  draw(f, d, t, secs) {
    const { g, look } = f;
    const down = easeIO(Math.min(1, t / 3.1));
    const [nx, ny] = [(NATION[0] + NATION[2]) / 2, (NATION[1] + NATION[3]) / 2];
    const rest: Cam = {
      ...d.s.cam,
      ox: f.tall ? 0 : 0.17,
      oy: f.tall ? -0.12 : -0.02,
      span:
        d.s.cam.span * (1 - (0.05 * Math.max(0, t - 3)) / Math.max(4, secs)),
      turn: 2.4 * Math.min(1, t / secs) - 1.2,
    };
    const cam = between(
      {
        x: nx,
        y: ny,
        span: (NATION[2] - NATION[0]) * (f.tall ? 0.6 : 0.94),
        tilt: 0,
        turn: -9,
      },
      rest,
      down,
    );
    ground(f, {
      cam,
      night: nightAt(Date.now(), d.s.place.lat, d.s.place.lon),
      sky: d.sky
        ? { a: d.sky.sheets[0], alpha: 0.96 * (1 - ramp(0.45, 0.95, down)) }
        : null,
    });
    const [mx, my] = spot(d.s.place.lon, d.s.place.lat);
    const [x, y] = project(cam, mx, my, f.w, f.h);
    const on = ramp(2.5, 3.1, t);
    if (f.bare) return;
    if (on > 0) {
      g.save();
      g.globalAlpha *= on;
      ring(f, x, y, t, 1.7);
      clear(f, 10, 0.95);
      g.fillStyle = look.accent;
      g.beginPath();
      g.arc(x, y, 11 * back(on), 0, TAU);
      g.fill();
      txt(f, d.s.place.label.split(",")[0], x, y + 58, 44, look.ink, {
        align: "center",
      });
      plain(f);
      g.restore();
    }
    // The title comes in on the way down.
    if (f.tall) scrim(f, "bottom", f.h * 0.62, 0.92);
    else scrim(f, "left", f.w * 0.66, 0.94);
    const lx = f.tall ? 60 : SAFE.x;
    const base = f.tall ? f.h * 0.6 : 392;
    const lh = f.tall ? 210 : 250;
    const lk = ramp(0.35, 1.05, t);
    if (f.logo && lk > 0) {
      const lw = (lh * f.logo.naturalWidth) / f.logo.naturalHeight;
      g.save();
      g.globalAlpha *= lk;
      g.shadowColor = alpha(look.second, 0.75);
      g.shadowBlur = 60 * f.dots * lk;
      g.imageSmoothingQuality = "high";
      const s = 0.86 + 0.14 * back(lk);
      g.drawImage(f.logo, lx, base - lh * s - 46, lw * s, lh * s);
      g.restore();
    }
    const max = f.tall ? f.w - 120 : 1060;
    rise(
      f,
      d.over.toUpperCase(),
      lx,
      base + 28,
      42,
      look.accent,
      ramp(0.7, 1.25, t),
      {
        space: 7,
        weight: 700,
        max,
      },
    );
    const size = f.tall ? 132 : 168;
    const lines = wrap(f, d.name, size, max, 2, { space: -1 });
    lines.forEach((l, i) =>
      rise(
        f,
        l,
        lx - 5,
        base + 34 + size * 0.88 * (i + 1),
        size,
        look.ink,
        ramp(0.85 + i * 0.14, 1.5 + i * 0.14, t),
        {
          space: -1,
          max,
        },
      ),
    );
    const end = base + 34 + size * 0.88 * lines.length;
    rise(f, d.line, lx, end + 70, 46, look.soft, ramp(1.2, 1.8, t), {
      fam: "body",
      weight: 600,
      max,
    });
    frontLine(f, lx, lx + (f.tall ? 620 : 860), end + 118, ramp(1.1, 2.3, t), {
      size: 19,
      weight: 7,
      warm: d.lead?.tone === "warm",
    });
  },
  words: (d, c) =>
    say.hello({
      who: c.who,
      place: place(c),
      hour: d.hour,
      fact: d.lead,
      show: c.show,
    }),
  fact: (d) => d.line,
});

/* ---------- the three things that matter */

type Three = { s: Stage; facts: Fact[] };
const headline = board<Three>({
  id: "headline",
  name: "Three things to know",
  about:
    "Picked from the forecast, the alerts and the storm risk: what matters most today",
  group: "now",
  secs: 9,
  async load(c) {
    const [s, wx, alerts, spc] = await Promise.all([
      under(c),
      forecast(c.place),
      alertsAt(c.place).catch(() => []),
      spcAt(c.place).catch(() => []),
    ]);
    return {
      s,
      facts: factsOf({
        wx,
        alerts,
        spc: spc.map((d) => ({ day: d.day, cat: d.cat })),
      }).slice(0, 3),
    };
  },
  draw(f, d, t, secs) {
    const { g, look } = f;
    backdrop(f, d.s, t, secs);
    title(f, t, {
      over: d.s.place.label.split(",")[0],
      name: "Three things to know",
      when: dateLine(Date.now(), d.s.tz),
    });
    if (f.bare) return;
    const gap = 30;
    const w = f.tall ? f.w - 120 : (f.w - SAFE.x * 2 - gap * 2) / 3;
    const top = f.tall ? 336 : 322;
    const h = f.tall ? (f.h - top - 90 - gap * 2) / 3 : 640;
    d.facts.forEach((x, i) => {
      const k = ramp(0.55 + i * 0.32, 1.2 + i * 0.32, t);
      if (k <= 0) return;
      const px = f.tall ? 60 : SAFE.x + i * (w + gap);
      const py = f.tall ? top + i * (h + gap) : top;
      const tone = look[TONE[x.tone]];
      g.save();
      g.globalAlpha *= k;
      g.translate(0, (1 - pop(k)) * 90);
      glass(f, px, py, w, h, { r: 34, tint: tone });
      // A light along the top in the color of the news.
      const l = g.createLinearGradient(px, 0, px + w, 0);
      l.addColorStop(0, alpha(tone, 0));
      l.addColorStop(0.5, tone);
      l.addColorStop(1, alpha(tone, 0));
      g.fillStyle = l;
      g.shadowColor = tone;
      g.shadowBlur = 24 * f.dots;
      rr(g, px + 40, py - 3, w - 80, 6, 3);
      g.fill();
      g.shadowBlur = 0;
      const pic = f.tall ? Math.min(240, h * 0.62) : 248;
      drawSymbol(
        g,
        symbolOf(
          x.sky?.short ??
            (x.kind === "sun"
              ? "sunny"
              : x.kind === "cloud"
                ? "partly sunny"
                : x.kind === "storm"
                  ? "thunderstorms"
                  : x.kind === "ice"
                    ? "sleet"
                    : x.kind === "wind"
                      ? "windy, partly sunny"
                      : x.kind),
          x.sky?.day ?? true,
        ),
        px + w - pic * 0.54 - 8,
        py + pic * (f.tall ? 0.6 : 0.55),
        pic,
        t + i * 1.3,
        ramp(0.8 + i * 0.32, 1.5 + i * 0.32, t),
      );
      const q = (t - 0.9 - i * 0.32) / 1;
      const num = /^(\d+)(.*)$/.exec(x.big);
      const big = num ? count(+num[1], q) + num[2] : x.big;
      const size = num
        ? f.tall
          ? Math.min(190, h * 0.5)
          : 210
        : f.tall
          ? 92
          : 104;
      const by = f.tall ? py + h * 0.52 : py + (num ? 404 : 400);
      const words = num
        ? [big]
        : wrap(f, big, size, w - (f.tall ? pic + 60 : 76), 2, {});
      words.forEach((s, n) =>
        txt(
          f,
          s,
          px + 36,
          by - (words.length - 1 - n) * size * 0.92,
          size,
          look.ink,
          {
            space: num ? -4 : -0.5,
            max: w - 72,
          },
        ),
      );
      txt(f, x.label, px + 38, by + 66, 52, look.ink, {
        weight: 700,
        max: w - 76,
      });
      const lines = wrap(f, x.line, 35, w - 80, f.tall ? 2 : 3, {
        fam: "body",
      });
      lines.forEach((s, n) =>
        txt(f, s, px + 38, by + 124 + n * 46, 35, look.soft, {
          fam: "body",
          weight: 500,
        }),
      );
      g.restore();
    });
  },
  words: (d) => say.headline(d.facts),
  fact: (d) => `${d.facts[0].big} ${d.facts[0].label}`,
});

/* ---------- hour by hour */

type Hours = { s: Stage; list: Hour[]; wx: WeatherBundle };
/** A line through points with no corners and no overshoot sideways. */
function smooth(
  g: CanvasRenderingContext2D,
  p: [number, number][],
  start = true,
) {
  if (start) g.moveTo(p[0][0], p[0][1]);
  for (let i = 0; i < p.length - 1; i++) {
    const [a, b, c, d] = [
      p[Math.max(0, i - 1)],
      p[i],
      p[i + 1],
      p[Math.min(p.length - 1, i + 2)],
    ];
    g.bezierCurveTo(
      b[0] + (c[0] - a[0]) / 6,
      b[1] + (c[1] - a[1]) / 6,
      c[0] - (d[0] - b[0]) / 6,
      c[1] - (d[1] - b[1]) / 6,
      c[0],
      c[1],
    );
  }
}
const hours = board<Hours>({
  id: "hours",
  name: "Hour by hour",
  about: "The next 24 hours: temperature, sky and chance of rain",
  group: "next",
  secs: 10,
  async load(c) {
    const [s, wx, now] = await Promise.all([
      under(c),
      forecast(c.place),
      current(c.place).catch(() => null),
    ]);
    const list = wx.hourly.slice(0, 25);
    // "Now" is what the thermometer says, the same as on Right now.
    if (now?.tempF != null)
      list[0] = { ...list[0], temp: Math.round(now.tempF) };
    return { s, list, wx };
  },
  draw(f, d, t, secs) {
    const { g, look } = f;
    backdrop(f, d.s, t, secs);
    title(f, t, {
      over: d.s.place.label.split(",")[0],
      name: "Hour by hour",
      when: "The next 24 hours",
    });
    if (f.bare) return;
    const px = f.tall ? 50 : SAFE.x;
    const pw = f.w - px * 2;
    const py = f.tall ? 330 : 300;
    const ph = f.tall ? Math.min(1180, f.h - py - 90) : 706;
    const k = ramp(0.5, 1.1, t);
    g.save();
    g.globalAlpha *= k;
    g.translate(0, (1 - pop(k)) * 60);
    glass(f, px, py, pw, ph, { r: 36 });
    const [x0, x1] = [px + 76, px + pw - 76];
    const n = d.list.length;
    const at = (i: number) => x0 + ((x1 - x0) * i) / (n - 1);
    const every = f.tall ? 4 : 3;
    // Night behind the hours it covers.
    g.save();
    rr(g, px, py, pw, ph, 36);
    g.clip();
    const half = (x1 - x0) / (n - 1) / 2;
    d.list.forEach((h, i) => {
      if (h.isDay) return;
      g.fillStyle = "rgba(2,6,18,0.34)";
      g.fillRect(
        i ? at(i) - half : px,
        py,
        i === n - 1 ? px + pw : half * 2 + (i ? 0.7 : 76),
        ph,
      );
    });
    g.restore();
    const temps = d.list.map((h) => h.temp);
    const [lo, hi] = [Math.min(...temps), Math.max(...temps)];
    const [ty, tb] = [py + ph * 0.4, py + ph * 0.66];
    const y = (v: number) => tb - ((v - lo) / Math.max(6, hi - lo)) * (tb - ty);
    const p = d.list.map((h, i): [number, number] => [at(i), y(h.temp)]);
    const go = ramp(0.9, 2.5, t);
    const ink = tempInk();
    const hue = g.createLinearGradient(x0, 0, x1, 0);
    d.list.forEach((h, i) => hue.addColorStop(i / (n - 1), inkAt(ink, h.temp)));
    g.save();
    g.beginPath();
    g.rect(px, py, x0 - px + (x1 - x0) * go + 4, ph);
    g.clip();
    g.save();
    g.globalAlpha *= 0.34;
    g.beginPath();
    smooth(g, p);
    g.lineTo(x1, tb + 60);
    g.lineTo(x0, tb + 60);
    g.closePath();
    g.fillStyle = hue;
    g.fill();
    g.globalAlpha = 1;
    g.clip();
    const fade = g.createLinearGradient(0, ty, 0, tb + 60);
    fade.addColorStop(0, alpha(look.glass, 0));
    fade.addColorStop(1, look.glass);
    g.fillStyle = fade;
    g.fillRect(px, ty - 40, pw, tb + 110 - ty);
    g.restore();
    g.beginPath();
    smooth(g, p);
    g.lineCap = "round";
    g.lineJoin = "round";
    g.lineWidth = 9;
    g.strokeStyle = hue;
    g.shadowColor = "rgba(0,0,0,0.5)";
    g.shadowBlur = 14 * f.dots;
    g.stroke();
    g.shadowBlur = 0;
    g.restore();
    // Its own band below: the chance of rain, bar by bar.
    const [bt, bb] = [py + ph * 0.765, py + ph * 0.9];
    txt(f, "CHANCE OF RAIN OR SNOW", x0 - 34, bt - 22, 23, look.soft, {
      weight: 700,
      space: 2.6,
    });
    g.fillStyle = alpha(look.ink, 0.18);
    g.fillRect(px + 36, bb, pw - 72, 1.5);
    const bw = Math.max(10, ((x1 - x0) / (n - 1)) * 0.62);
    d.list.forEach((h, i) => {
      const q = back(ramp(1.1 + i * 0.04, 1.55 + i * 0.04, t));
      const v = (h.pop ?? 0) / 100;
      const bh = Math.max(3, (bb - bt) * v * q);
      const fill = g.createLinearGradient(0, bb - bh, 0, bb);
      fill.addColorStop(0, look.second);
      fill.addColorStop(1, alpha(look.second, 0.35));
      g.fillStyle = v < 0.05 ? alpha(look.ink, 0.2) : fill;
      rr(g, at(i) - bw / 2, bb - bh, bw, bh, Math.min(6, bh / 2));
      g.fill();
    });
    d.list.forEach((h, i) => {
      if (i % every) return;
      const q = ramp(1 + i * 0.06, 1.5 + i * 0.06, t);
      g.save();
      g.globalAlpha *= q;
      drawSymbol(
        g,
        symbolOf(h.short, h.isDay),
        at(i),
        py + ph * 0.165,
        f.tall ? 132 : 142,
        t + i,
        q,
      );
      clear(f, 8, 0.7);
      txt(f, `${h.temp}°`, at(i) + 5, p[i][1] - 26, 62, look.ink, {
        align: "center",
        space: -1,
      });
      plain(f);
      if ((h.pop ?? 0) >= 15)
        txt(
          f,
          `${h.pop}%`,
          at(i),
          bb - (bb - bt) * ((h.pop ?? 0) / 100) - 10,
          27,
          look.ink,
          { align: "center", weight: 700 },
        );
      txt(
        f,
        i ? hourName(h.start) : "Now",
        at(i),
        py + ph - 26,
        31,
        i ? look.soft : look.accent,
        { align: "center", weight: 700 },
      );
      g.restore();
    });
    g.restore();
  },
  words: (d) => say.hours(d.wx),
  fact: (d) => {
    const wet = wetSpells(d.list)[0];
    return wet
      ? `${wet.peak.pop}% near ${hourName(wet.peak.start)}`
      : "Dry for a day";
  },
});

/* ---------- seven days */

type Week = { s: Stage; days: Day[]; wx: WeatherBundle; best: string | null };
const week = board<Week>({
  id: "week",
  name: "Seven-day forecast",
  about: "Seven days on one curve: highs, lows, sky and chance of rain",
  group: "next",
  secs: 12,
  async load(c) {
    const [s, wx] = await Promise.all([under(c), forecast(c.place)]);
    const days = daysOf(wx.daily).slice(0, 7);
    const best = factsOf({ wx }).find((x) => x.id === "best");
    return {
      s,
      days,
      wx,
      best:
        days.find((d) => best && best.label.startsWith(d.name))?.date ?? null,
    };
  },
  draw(f, d, t, secs) {
    const { g, look } = f;
    backdrop(f, d.s, t, secs, 0.45);
    title(f, t, {
      over: d.s.place.label.split(",")[0],
      name: "Seven-day forecast",
      when: `${when(Date.parse(`${d.days[0].date}T17:00:00Z`), "UTC", { month: "long", day: "numeric" })} to ${when(Date.parse(`${d.days.at(-1)!.date}T17:00:00Z`), "UTC", { month: "long", day: "numeric" })}`,
    });
    if (f.bare) return;
    const ink = tempInk();
    const his = d.days.flatMap((x) => (x.hi !== null ? [x.hi] : []));
    const los = d.days.flatMap((x) => (x.lo !== null ? [x.lo] : []));
    const [top, low] = [Math.max(...his, ...los), Math.min(...his, ...los)];
    if (f.tall) {
      const y0 = 330;
      const gap = 12;
      const rh = (f.h - y0 - 80 - gap * 6) / 7;
      d.days.forEach((x, i) => {
        const k = ramp(0.5 + i * 0.09, 1.05 + i * 0.09, t);
        const y = y0 + i * (rh + gap);
        g.save();
        g.globalAlpha *= k;
        g.translate((1 - pop(k)) * 80, 0);
        glass(f, 50, y, f.w - 100, rh, {
          r: 26,
          edge: x.date === d.best ? look.accent : undefined,
        });
        const mid = y + rh / 2;
        txt(f, x.tag, 82, mid + 6, 54, i ? look.ink : look.accent, {
          max: 170,
        });
        txt(f, x.pop >= 10 ? `${x.pop}%` : "", 82, mid + 46, 32, look.second, {
          weight: 700,
        });
        drawSymbol(
          g,
          symbolOf(x.short, x.hi !== null),
          322,
          mid,
          Math.min(150, rh * 0.98),
          t + i,
          k,
        );
        const [bx, bw] = [520, 370];
        const at = (v: number) =>
          bx + ((v - low) / Math.max(1, top - low)) * bw;
        if (x.lo !== null)
          txt(f, `${x.lo}°`, 494, mid + 18, 52, look.soft, { align: "right" });
        const [a, b] = [x.lo ?? x.hi!, x.hi ?? x.lo!];
        g.fillStyle = alpha(look.ink, 0.14);
        rr(g, bx, mid - 8, bw, 16, 8);
        g.fill();
        const l = g.createLinearGradient(at(a), 0, at(b), 0);
        l.addColorStop(0, inkAt(ink, a));
        l.addColorStop(1, inkAt(ink, b));
        g.fillStyle = l;
        rr(
          g,
          at(a) - 8,
          mid - 8,
          Math.max(
            16,
            (at(b) - at(a)) * pop(ramp(0.9 + i * 0.09, 1.6 + i * 0.09, t)) + 16,
          ),
          16,
          8,
        );
        g.fill();
        if (x.hi !== null)
          txt(f, `${x.hi}°`, f.w - 78, mid + 22, 68, look.ink, {
            align: "right",
          });
        g.restore();
      });
      return;
    }
    const n = d.days.length;
    const gap = 14;
    const x0 = SAFE.x;
    const cw = (f.w - SAFE.x * 2 - gap * (n - 1)) / n;
    const [y0, h] = [292, 712];
    const mid = (i: number) => x0 + i * (cw + gap) + cw / 2;
    const [bt, bb] = [y0 + 442, y0 + 566];
    const at = (v: number) =>
      bb - ((v - low) / Math.max(8, top - low)) * (bb - bt);
    d.days.forEach((x, i) => {
      const k = ramp(0.45 + i * 0.1, 1.05 + i * 0.1, t);
      if (k <= 0) return;
      const px = x0 + i * (cw + gap);
      const star = x.date === d.best;
      g.save();
      g.globalAlpha *= k;
      g.translate(0, (1 - pop(k)) * 110);
      glass(f, px, y0, cw, h, {
        r: 30,
        edge: star ? look.accent : i ? undefined : look.second,
        tint: star ? look.accent : undefined,
      });
      txt(
        f,
        i ? x.name : x.tag,
        mid(i),
        y0 + 62,
        48,
        i ? look.ink : look.second,
        { align: "center", max: cw - 28 },
      );
      txt(
        f,
        when(Date.parse(`${x.date}T17:00:00Z`), "UTC", {
          month: "short",
          day: "numeric",
        }),
        mid(i),
        y0 + 98,
        27,
        look.soft,
        { align: "center", weight: 600, fam: "body" },
      );
      drawSymbol(
        g,
        symbolOf(x.short, x.hi !== null),
        mid(i),
        y0 + 204,
        208,
        t + i * 0.8,
        ramp(0.7 + i * 0.1, 1.35 + i * 0.1, t),
      );
      const lines = wrap(
        f,
        x.short.replace(/ then .*/i, "").replace(/ And /g, " & "),
        27,
        cw - 30,
        2,
        { weight: 600 },
      );
      lines.forEach((s, q) =>
        txt(
          f,
          s,
          mid(i),
          y0 + 322 + q * 30 - (lines.length - 1) * 4,
          27,
          look.soft,
          { align: "center", weight: 600, max: cw - 24 },
        ),
      );
      const wet = x.pop >= 10;
      const py = y0 + h - 34;
      g.save();
      g.globalAlpha *= wet ? 1 : 0.55;
      const label = `${x.pop}%`;
      const lw = wide(f, label, 42);
      const dx = mid(i) - (lw + 34) / 2;
      drop(g, dx + 11, py - 15, 17, wet ? look.second : look.soft);
      txt(f, label, dx + 34, py, 42, look.ink);
      g.restore();
      if (star) {
        const sw = 172;
        g.fillStyle = look.accent;
        rr(g, mid(i) - sw / 2, y0 - 20, sw, 40, 20);
        g.fill();
        txt(f, "BEST DAY", mid(i), y0 + 10, 27, look.glass, {
          align: "center",
          space: 2.2,
        });
      }
      g.restore();
    });
    // The week as one ribbon: warm along the top, cool along the bottom.
    const go = ramp(1.1, 2.5, t);
    if (go <= 0) return;
    const up = d.days.flatMap((x, i): [number, number, number][] =>
      x.hi !== null ? [[mid(i), at(x.hi), x.hi]] : [],
    );
    const dn = d.days.flatMap((x, i): [number, number, number][] =>
      x.lo !== null ? [[mid(i), at(x.lo), x.lo]] : [],
    );
    g.save();
    g.beginPath();
    g.rect(0, 0, x0 + (f.w - x0 * 2) * go, f.h);
    g.clip();
    const both = d.days.filter((x) => x.hi !== null && x.lo !== null).length;
    if (both > 1) {
      const v = g.createLinearGradient(0, bt, 0, bb);
      v.addColorStop(0, inkAt(ink, top));
      v.addColorStop(1, inkAt(ink, low));
      g.save();
      g.globalAlpha *= 0.3;
      g.beginPath();
      smooth(
        g,
        up.map(([a, b]) => [a, b]),
      );
      const rev = dn.map(([a, b]): [number, number] => [a, b]).reverse();
      g.lineTo(rev[0][0], rev[0][1]);
      smooth(g, rev, false);
      g.closePath();
      g.fillStyle = v;
      g.fill();
      g.restore();
    }
    for (const line of [up, dn]) {
      if (line.length < 2) continue;
      const hue = g.createLinearGradient(line[0][0], 0, line.at(-1)![0], 0);
      line.forEach((p, i) =>
        hue.addColorStop(i / (line.length - 1), inkAt(ink, p[2])),
      );
      g.beginPath();
      smooth(
        g,
        line.map(([a, b]) => [a, b]),
      );
      g.lineWidth = 7;
      g.lineCap = "round";
      g.strokeStyle = hue;
      g.shadowColor = "rgba(0,0,0,0.55)";
      g.shadowBlur = 12 * f.dots;
      g.stroke();
      g.shadowBlur = 0;
    }
    g.restore();
    const dot = (
      p: [number, number, number],
      i: number,
      size: number,
      off: number,
      color: string,
    ) => {
      const k = ramp(1.2 + i * 0.13, 1.6 + i * 0.13, t);
      if (k <= 0) return;
      g.save();
      g.globalAlpha *= k;
      g.fillStyle = inkAt(ink, p[2]);
      g.strokeStyle = "#ffffff";
      g.lineWidth = 3;
      g.beginPath();
      g.arc(p[0], p[1], 9 * back(k), 0, TAU);
      g.fill();
      g.stroke();
      clear(f, 10, 0.85);
      txt(
        f,
        `${count(p[2], (t - 1.2 - i * 0.13) / 0.7)}°`,
        p[0] + size * 0.07,
        p[1] + off,
        size,
        color,
        { align: "center", space: -1.5 },
      );
      plain(f);
      g.restore();
    };
    up.forEach((p, i) => dot(p, i, 86, -22, look.ink));
    dn.forEach((p, i) => dot(p, i, 56, 56, look.soft));
  },
  words: (d) => say.week(d.wx),
  fact: (d) => {
    const h = d.days.flatMap((x) => (x.hi !== null ? [x.hi] : []));
    return `Highs from ${Math.min(...h)}° to ${Math.max(...h)}°`;
  },
});
/** A raindrop. */
function drop(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  color: string,
) {
  g.save();
  g.translate(x, y);
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(0, -s * 1.25);
  g.bezierCurveTo(s * 0.2, -s * 0.7, s * 0.82, -s * 0.1, s * 0.82, s * 0.42);
  g.arc(0, s * 0.42, s * 0.82, 0, Math.PI);
  g.bezierCurveTo(-s * 0.82, -s * 0.1, -s * 0.2, -s * 0.7, 0, -s * 1.25);
  g.fill();
  g.fillStyle = "rgba(255,255,255,0.5)";
  g.beginPath();
  g.arc(-s * 0.3, s * 0.42, s * 0.2, 0, TAU);
  g.fill();
  g.restore();
}

/* ---------- almanac */

type Almanac = {
  s: Stage;
  books: Books | null;
  rise: number | null;
  set: number | null;
  mins: number;
  more: number;
  now: number;
  moon: HTMLCanvasElement | null;
  phase: number;
  full: number;
  hi: number | null;
  lo: number | null;
};
const PHASES = [
  "New moon",
  "Waxing crescent",
  "First quarter",
  "Waxing gibbous",
  "Full moon",
  "Waning gibbous",
  "Last quarter",
  "Waning crescent",
];
const phaseName = (p: number) => {
  // The four named moments hold for about a day; the stretches between them are the rest.
  const q = [0, 0.25, 0.5, 0.75].find(
    (x) => Math.min(Math.abs(p - x), 1 - Math.abs(p - x)) < 0.02,
  );
  if (q !== undefined) return PHASES[q * 8];
  return PHASES[p < 0.25 ? 1 : p < 0.5 ? 3 : p < 0.75 ? 5 : 7];
};
/** Tonight's real moon, lit and tilted as it is (NASA's maps of it), painted once. */
async function moonPicture(ms: number, size: number) {
  const tex = await moonTexture("hd").catch(() => null);
  if (!tex) return null;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  if (!g) return null;
  const px = g.createImageData(size, size);
  paintMoon(tex, size, moonView(new Date(ms)), px.data);
  // Real moonlight is gray; a studio shows it a stop brighter.
  px.data.forEach((v, i) => {
    if (i % 4 < 3) px.data[i] = v * 1.42;
  });
  g.putImageData(px, 0, 0);
  return c;
}
const almanac = board<Almanac>({
  id: "almanac",
  name: "Almanac",
  about: "Sun, moon, normal highs and lows, and the records for today's date",
  group: "now",
  secs: 9,
  async load(c) {
    const ymd = ymdOf(c.now, c.tz);
    const [s, wx, books, moon] = await Promise.all([
      under(c),
      forecast(c.place).catch(() => null),
      recordBooks(c.place, ymd).catch(() => null),
      moonPicture(c.now, 520),
    ]);
    const noon = new Date(`${ymd}T12:00:00Z`);
    const [a, b] = [
      sunTimes(c.place.lat, c.place.lon, noon),
      sunTimes(c.place.lat, c.place.lon, new Date(noon.getTime() - DAY)),
    ];
    const m = moonPhase(new Date(c.now));
    const d = wx ? daysOf(wx.daily)[0] : null;
    return {
      s,
      books,
      rise: a.rise?.getTime() ?? null,
      set: a.set?.getTime() ?? null,
      mins: a.dayMinutes,
      more: a.dayMinutes - b.dayMinutes,
      now: c.now,
      moon,
      phase: m.phase,
      full: c.now + m.daysToFull * DAY,
      hi: d?.hi ?? null,
      lo: d?.lo ?? null,
    };
  },
  draw(f, d, t, secs) {
    const { g, look } = f;
    backdrop(f, d.s, t, secs, 0.45);
    title(f, t, {
      over: d.s.place.label.split(",")[0],
      name: "Almanac",
      when: dateLine(d.now, d.s.tz),
    });
    if (f.bare) return;
    const boxes: [number, number, number, number][] = f.tall
      ? [
          [50, 330, f.w - 100, (f.h - 440) * 0.42],
          [
            50,
            354 + (f.h - 440) * 0.42,
            (f.w - 124) * 0.55,
            (f.h - 440) * 0.58,
          ],
          [
            74 + (f.w - 124) * 0.55,
            354 + (f.h - 440) * 0.42,
            (f.w - 124) * 0.45,
            (f.h - 440) * 0.58,
          ],
        ]
      : [
          [SAFE.x, 300, 760, 700],
          [SAFE.x + 786, 300, 500, 700],
          [SAFE.x + 1312, 300, 416, 700],
        ];
    const panel = (
      i: number,
      draw: (x: number, y: number, w: number, h: number) => void,
    ) => {
      const k = ramp(0.45 + i * 0.18, 1.1 + i * 0.18, t);
      if (k <= 0) return;
      const [x, y, w, h] = boxes[i];
      g.save();
      g.globalAlpha *= k;
      g.translate(0, (1 - pop(k)) * 80);
      glass(f, x, y, w, h, { r: 34 });
      draw(x, y, w, h);
      g.restore();
    };
    panel(0, (x, y, w, h) => {
      const cx = x + w / 2;
      const r = Math.min(w * 0.4, h * (f.tall ? 0.62 : 0.52));
      const cy = y + h * (f.tall ? 0.8 : 0.725);
      if (!f.tall)
        txt(f, "SUN", cx, y + 56, 27, look.accent, {
          weight: 700,
          space: 3,
          align: "center",
        });
      const along = d.rise && d.set ? (d.now - d.rise) / (d.set - d.rise) : -1;
      const day = along > 0 && along < 1;
      g.save();
      g.beginPath();
      g.arc(cx, cy, r, Math.PI, 0);
      g.closePath();
      const sky = g.createLinearGradient(0, cy - r, 0, cy);
      sky.addColorStop(0, alpha(look.second, 0.28));
      sky.addColorStop(1, alpha(look.hot, 0.22));
      g.fillStyle = sky;
      g.fill();
      g.restore();
      g.strokeStyle = alpha(look.ink, 0.3);
      g.lineWidth = 4;
      g.setLineDash([4, 13]);
      g.lineCap = "round";
      g.beginPath();
      g.arc(cx, cy, r, Math.PI, 0);
      g.stroke();
      g.setLineDash([]);
      const to = pop(ramp(0.9, 2.4, t)) * Math.max(0, Math.min(1, along));
      const lit = g.createLinearGradient(cx - r, 0, cx + r, 0);
      lit.addColorStop(0, look.hot);
      lit.addColorStop(0.5, look.accent);
      lit.addColorStop(1, look.hot);
      g.strokeStyle = lit;
      g.lineWidth = 9;
      g.beginPath();
      g.arc(cx, cy, r, Math.PI, Math.PI + Math.PI * to);
      g.stroke();
      g.fillStyle = alpha(look.ink, 0.4);
      g.fillRect(x + 40, cy, w - 80, 2);
      if (day) {
        const a = Math.PI + Math.PI * to;
        drawSymbol(
          g,
          symbolOf("sunny"),
          cx + Math.cos(a) * r,
          cy + Math.sin(a) * r,
          170,
          t,
          1,
        );
      }
      const len = `${Math.floor(d.mins / 60)} hr ${Math.round(d.mins % 60)} min`;
      txt(f, len, cx, cy - r * 0.4, 84, look.ink, {
        align: "center",
        max: r * 1.5,
      });
      const s = Math.round(Math.abs(d.more) * 60);
      [
        "of daylight",
        `${s >= 60 ? `${Math.floor(s / 60)} min ` : ""}${s % 60} sec ${d.more >= 0 ? "more" : "less"} than yesterday`,
      ].forEach((line, i) =>
        txt(f, line, cx, cy - r * 0.4 + 44 + i * 38, 29, look.soft, {
          align: "center",
          fam: "body",
          weight: 600,
          max: r * 1.3,
        }),
      );
      for (const [n, ms, ax, al] of [
        ["Sunrise", d.rise, x + 44, "left"],
        ["Sunset", d.set, x + w - 44, "right"],
      ] as const) {
        txt(f, n.toUpperCase(), ax, cy + 48, 27, look.accent, {
          align: al,
          weight: 700,
          space: 3,
        });
        txt(f, ms ? clock(ms, d.s.tz) : "None", ax, cy + 108, 62, look.ink, {
          align: al,
        });
      }
    });
    panel(1, (x, y, w, h) => {
      txt(f, "TODAY'S DATE", x + 36, y + 56, 27, look.accent, {
        weight: 700,
        space: 3,
      });
      const b = d.books;
      if (!b) {
        const lines = wrap(
          f,
          "The record books aren't answering right now.",
          34,
          w - 72,
          4,
          { fam: "body" },
        );
        lines.forEach((s, i) =>
          txt(f, s, x + 36, y + 130 + i * 46, 34, look.soft, {
            fam: "body",
            weight: 500,
          }),
        );
        return;
      }
      const ink = tempInk();
      const rows: [string, number | null, string][] = [
        ["Record high", b.record.hi?.[0] ?? null, b.record.hi?.[1] ?? ""],
        ["Forecast high", d.hi, ""],
        ["Normal high", b.normal.hi, ""],
        ["Normal low", b.normal.lo, ""],
        ["Forecast low", d.lo, ""],
        ["Record low", b.record.lo?.[0] ?? null, b.record.lo?.[1] ?? ""],
      ];
      const step = (h - 168) / rows.length;
      rows.forEach(([n, v, note], i) => {
        const q = ramp(1 + i * 0.1, 1.5 + i * 0.1, t);
        const ry = y + 84 + i * step;
        const mine = /Forecast/.test(n);
        g.save();
        g.globalAlpha *= q * (v === null ? 0.4 : 1);
        g.fillStyle = v === null ? look.soft : inkAt(ink, v);
        rr(g, x + 36, ry + 8, 10, (step - 16) * pop(q), 5);
        g.fill();
        txt(
          f,
          n,
          x + 64,
          ry + step / 2 + (note ? -1 : 12),
          34,
          mine ? look.accent : look.ink,
          { weight: 700, max: w - 230 },
        );
        if (note)
          txt(f, `set in ${note}`, x + 64, ry + step / 2 + 30, 25, look.soft, {
            fam: "body",
            weight: 600,
          });
        txt(
          f,
          v === null ? "—" : `${count(v, (t - 1 - i * 0.1) / 0.8)}°`,
          x + w - 34,
          ry + step / 2 + 24,
          74,
          look.ink,
          { align: "right", space: -1 },
        );
        g.restore();
      });
      txt(
        f,
        `${titleCase(b.station)}, since ${b.since}`,
        x + 36,
        y + h - 34,
        24,
        look.soft,
        { fam: "body", weight: 600, max: w - 72 },
      );
    });
    panel(2, (x, y, w, h) => {
      const cx = x + w / 2;
      txt(f, "MOON", cx, y + 56, 27, look.accent, {
        weight: 700,
        space: 3,
        align: "center",
      });
      const k = ramp(1, 1.9, t);
      const s = Math.min(w * 1.5, h * 0.86) * (0.9 + 0.1 * back(k));
      g.save();
      g.globalAlpha *= k;
      g.imageSmoothingQuality = "high";
      if (d.moon) {
        const q = s * 0.56;
        const glow = g.createRadialGradient(
          cx,
          y + h * 0.36,
          q * 0.42,
          cx,
          y + h * 0.36,
          q * 0.86,
        );
        glow.addColorStop(0, "rgba(190,208,255,0.34)");
        glow.addColorStop(1, "rgba(160,190,255,0)");
        g.fillStyle = glow;
        g.fillRect(cx - q, y + h * 0.36 - q, q * 2, q * 2);
        g.drawImage(d.moon, cx - q / 2, y + h * 0.36 - q / 2, q, q);
      } else g.drawImage(moon(d.phase), cx - s / 2, y + h * 0.36 - s / 2, s, s);
      g.restore();
      const lit = Math.round(((1 - Math.cos(d.phase * TAU)) / 2) * 100);
      txt(f, phaseName(d.phase), cx, y + h * 0.71, 50, look.ink, {
        align: "center",
        max: w - 50,
      });
      txt(f, `${lit}% lit`, cx, y + h * 0.71 + 46, 34, look.soft, {
        align: "center",
        fam: "body",
        weight: 600,
      });
      txt(f, "NEXT FULL MOON", cx, y + h - 86, 25, look.soft, {
        align: "center",
        weight: 700,
        space: 2.4,
        max: w - 50,
      });
      txt(
        f,
        when(d.full, d.s.tz, { month: "long", day: "numeric" }),
        cx,
        y + h - 38,
        46,
        look.ink,
        { align: "center", max: w - 50 },
      );
    });
  },
  words(d, c) {
    const b = d.books;
    const out = [
      `The sun ${d.rise && d.rise < c.now ? "came up" : "comes up"} at ${d.rise ? clock(d.rise, c.tz) : "no time today"} and ${d.set && d.set < c.now ? "set" : "sets"} at ${d.set ? clock(d.set, c.tz) : "no time today"}.`,
    ];
    if (b?.normal.hi != null && b.normal.lo != null)
      out.push(
        `A normal high for today is ${b.normal.hi}, with a low of ${b.normal.lo}.`,
      );
    if (b?.record.hi)
      out.push(
        `The record high is ${b.record.hi[0]}, set in ${b.record.hi[1]}.`,
      );
    if (b?.record.lo)
      out.push(
        `The record low is ${b.record.lo[0] < 0 ? `${-b.record.lo[0]} below zero` : b.record.lo[0]}, from ${b.record.lo[1]}.`,
      );
    out.push(`Tonight's moon is a ${phaseName(d.phase).toLowerCase()}.`);
    return out.join(" ");
  },
  fact: (d) =>
    d.books?.record.hi && d.books.record.lo
      ? `Records: ${d.books.record.hi[0]}° and ${d.books.record.lo[0]}°`
      : phaseName(d.phase),
});
const titleCase = (s: string) =>
  s
    .toLowerCase()
    .replace(
      /(^|[\s-])([a-z])/g,
      (_, a: string, b: string) => a + b.toUpperCase(),
    );

/* ---------- your own */

type Photo = { pic: ImageBitmap | null; name: string; line: string; s: Stage };
const photo = board<Photo>({
  id: "photo",
  name: "Your picture",
  about: "A photo of yours with a title: storm shots, viewer pictures, damage",
  group: "show",
  secs: 7,
  async load(c, o) {
    const s = await under(c);
    const b = o.picture
      ? await readPicture(o.picture).catch(() => undefined)
      : undefined;
    return {
      pic: b ? await createImageBitmap(b) : null,
      name: o.title ?? "",
      line: o.line ?? "",
      s,
    };
  },
  draw(f, d, t, secs) {
    const { g, look } = f;
    if (!d.pic) {
      backdrop(f, d.s, t, secs);
      title(f, t, {
        over: "Your picture",
        name: "Choose a picture",
        when: "Tap this scene in the rundown, then Choose a picture",
      });
      return;
    }
    // The whole picture is always shown; a soft copy of itself fills the rest.
    const p = d.pic;
    const cover = Math.max(f.w / p.width, f.h / p.height);
    g.save();
    g.imageSmoothingQuality = "high";
    const slow = 1.03 + 0.07 * (t / Math.max(3, secs));
    const [cw, ch] = [p.width * cover * slow, p.height * cover * slow];
    const fits = Math.min(f.w / p.width, f.h / p.height) / cover > 0.72;
    if (fits) {
      g.drawImage(p, (f.w - cw) / 2, (f.h - ch) / 2, cw, ch);
      f.frost.fresh();
    } else {
      g.drawImage(p, (f.w - cw) / 2, (f.h - ch) / 2, cw, ch);
      f.frost.fresh();
      g.drawImage(f.frost.take(), 0, 0, f.w, f.h);
      g.fillStyle = "rgba(0,0,0,0.35)";
      g.fillRect(0, 0, f.w, f.h);
      const s =
        Math.min(f.w / p.width, f.h / p.height) * (0.94 + 0.04 * (t / secs));
      g.shadowColor = "rgba(0,0,0,0.7)";
      g.shadowBlur = 60 * f.dots;
      g.drawImage(
        p,
        (f.w - p.width * s) / 2,
        (f.h - p.height * s) / 2,
        p.width * s,
        p.height * s,
      );
    }
    g.restore();
    if (f.bare || (!d.name && !d.line)) return;
    scrim(f, "bottom", f.h * 0.42, 0.85);
    const x = f.tall ? 60 : SAFE.x;
    const y = f.h - (f.tall ? 200 : 170);
    const max = f.w - x * 2;
    rise(f, d.name, x, y, f.tall ? 92 : 104, look.ink, ramp(0.4, 1, t), {
      max,
    });
    rise(f, d.line, x, y + 58, 40, look.soft, ramp(0.6, 1.2, t), {
      fam: "body",
      weight: 600,
      max,
    });
    frontLine(f, x, x + 520, y + 96, ramp(0.6, 1.5, t));
  },
  words: (d) => [d.name && `${d.name}.`, d.line].filter(Boolean).join(" "),
  fact: (d) => (d.pic ? d.name || "Ready" : "No picture chosen yet"),
});
type Note = { s: Stage; name: string; lines: string[] };
const note = board<Note>({
  id: "note",
  name: "Your own words",
  about:
    "A title and up to six lines you type: safety tips, closings, a shout-out",
  group: "show",
  secs: 9,
  async load(c, o) {
    return {
      s: await under(c),
      name: o.title || "Before you go",
      lines: (o.lines ?? "")
        .split("\n")
        .map((x) => x.trim())
        .filter(Boolean)
        .slice(0, 6),
    };
  },
  draw(f, d, t, secs) {
    const { g, look } = f;
    backdrop(f, d.s, t, secs);
    title(f, t, {
      over: d.s.place.label.split(",")[0],
      name: d.name,
      when: dateLine(Date.now(), d.s.tz),
    });
    if (f.bare) return;
    const n = Math.max(1, d.lines.length);
    const x = f.tall ? 50 : SAFE.x;
    const w = f.tall ? f.w - 100 : 1240;
    const y0 = 326;
    const h = Math.min(f.tall ? 190 : 128, (f.h - y0 - 80) / n - 16);
    d.lines.forEach((s, i) => {
      const k = ramp(0.55 + i * 0.22, 1.1 + i * 0.22, t);
      if (k <= 0) return;
      const y = y0 + i * (h + 16);
      g.save();
      g.globalAlpha *= k;
      g.translate((1 - pop(k)) * -80, 0);
      glass(f, x, y, w, h, { r: 26 });
      g.fillStyle = look.accent;
      g.beginPath();
      g.arc(x + h / 2, y + h / 2, h * 0.27 * back(k), 0, TAU);
      g.fill();
      txt(
        f,
        String(i + 1),
        x + h / 2,
        y + h / 2 + h * 0.16,
        h * 0.44,
        look.glass,
        { align: "center" },
      );
      const lines = wrap(f, s, 44, w - h - 40, 2, { weight: 700 });
      lines.forEach((l, q) =>
        txt(
          f,
          l,
          x + h + 4,
          y + h / 2 + 15 + (q - (lines.length - 1) / 2) * 48,
          44,
          look.ink,
          { weight: 700, max: w - h - 40 },
        ),
      );
      g.restore();
    });
  },
  words: (d) =>
    d.lines.length
      ? `${d.name}: ${d.lines.map((l) => l.replace(/[.!?]?$/, ".")).join(" ")}`
      : "",
  fact: (d) =>
    d.lines.length ? `${d.lines.length} lines` : "Nothing typed yet",
});

/* ---------- closing */

type Bye = { s: Stage; site: string; best?: Fact; name: string };
const closing = board<Bye>({
  id: "close",
  name: "Closing",
  about: "Pulls back up over the country with your logo and where to find you",
  group: "show",
  secs: 6,
  async load(c) {
    const [s, wx] = await Promise.all([
      stage(c, "region", { tilt: 20 }),
      forecast(c.place).catch(() => null),
    ]);
    return {
      s,
      site: c.site,
      best: wx ? factsOf({ wx }).find((x) => x.id === "best") : undefined,
      name: c.who,
    };
  },
  draw(f, d, t, secs) {
    const { g, look } = f;
    const [nx, ny] = [(NATION[0] + NATION[2]) / 2, (NATION[1] + NATION[3]) / 2];
    const cam = between(
      { ...d.s.cam, ox: 0, oy: 0 },
      {
        x: nx,
        y: ny,
        span: (NATION[2] - NATION[0]) * (f.tall ? 0.55 : 0.9),
        tilt: 0,
        turn: 6,
      },
      easeIO(Math.min(1, t / Math.max(4.5, secs))) * 0.86,
    );
    ground(f, {
      cam,
      night: Math.max(0.55, nightAt(Date.now(), d.s.place.lat, d.s.place.lon)),
      dim: 0.3,
    });
    if (f.bare) return;
    const k = ramp(0.25, 0.95, t);
    const cx = f.w / 2;
    const cy = f.h * 0.44;
    const lh = f.tall ? 420 : 400;
    if (f.logo) {
      const s = lh * (0.88 + 0.12 * back(k));
      const w = (s * f.logo.naturalWidth) / f.logo.naturalHeight;
      g.save();
      g.globalAlpha *= k;
      g.shadowColor = alpha(look.second, 0.85);
      g.shadowBlur = (90 + 20 * Math.sin(t * 2)) * f.dots;
      g.imageSmoothingQuality = "high";
      g.drawImage(f.logo, cx - w / 2, cy - s / 2 - 40, w, s);
      g.restore();
    }
    const half = 330;
    frontLine(f, cx - half, cx + half, cy + lh / 2 + 18, ramp(0.6, 1.6, t), {
      size: 17,
      weight: 6,
    });
    clear(f, 14, 0.8);
    rise(
      f,
      d.name || "Stay weather-ready",
      cx,
      cy + lh / 2 + 120,
      88,
      look.ink,
      ramp(0.8, 1.4, t),
      { align: "center", max: f.w - 160 },
    );
    if (d.site)
      rise(f, d.site, cx, cy + lh / 2 + 178, 44, look.accent, ramp(1, 1.6, t), {
        align: "center",
        weight: 700,
        space: 1.5,
        max: f.w - 160,
      });
    plain(f);
  },
  words: (d, c) => say.bye({ who: c.who, site: c.site, best: d.best }),
  fact: () => "Logo, name and site",
});

/* ---------- the presenter */

type Talk = { s: Stage; name: string; role: string; lead?: Fact };
const talk = board<Talk>({
  id: "talk",
  name: "Just you",
  about:
    "You, full screen, with your name. Without a camera, your name over the map",
  group: "show",
  secs: 7,
  async load(c) {
    const [s, wx, alerts] = await Promise.all([
      stage(c, "region", { tilt: 34 }),
      forecast(c.place).catch(() => null),
      alertsAt(c.place).catch(() => []),
    ]);
    return {
      s,
      name: c.who || c.show || "StormSync Weather",
      role: c.who ? c.role : place(c),
      lead: wx ? factsOf({ wx, alerts })[0] : undefined,
    };
  },
  draw(f, d, t, secs) {
    ground(f, {
      cam: fly(d.s, t, secs, 1.5),
      night: nightAt(Date.now(), d.s.place.lat, d.s.place.lon),
      dim: 0.12,
    });
    if (f.bare) return;
    const end = secs - 0.6;
    strap(f, d.name, d.role, ramp(0.7, 1.4, t) * (1 - ramp(end, end + 0.4, t)));
  },
  words: (d) => say.talk({ fact: d.lead }),
  fact: (d) => d.name,
});

export const PANELS = [
  opening,
  talk,
  headline,
  hours,
  week,
  almanac,
  photo,
  note,
  closing,
];
export { weekday };
