import { pick } from "@/lib/colors/pick";
import { SPC_PALETTES } from "@/lib/colors/spc";
import { daysOf, RISKS } from "@/lib/newsroom/story";
import * as say from "@/lib/newsroom/words";
import { magnitude, KIND, type Report } from "@/lib/warnings/reports";
import { rankOf } from "@/lib/warnings/style";
import {
  alertsAt,
  alertShapes,
  blendAt,
  blendRun,
  current,
  forecast,
  nbmFile,
  observed,
  outlook,
  reports,
  spcAt,
  type Alert,
} from "../data/feeds";
import {
  between as at,
  cloudLoop,
  futureLoop,
  radarLoop,
  typesNow,
  type Loop,
} from "../data/loops";
import {
  glass,
  ground,
  keyBar,
  plain,
  clear,
  SAFE,
  title,
  txt,
  rr,
  TAU,
  alpha,
  back,
  count,
} from "../kit/pen";
import { drawSymbol, symbolOf } from "../kit/sky";
import type { WeatherBundle } from "@/lib/weather/types";
import { project, spot, type Box } from "../map/camera";
import { readField } from "../map/hire";
import { gustInk, inkAt, radarInk, tempInk, totalInk } from "../map/inks";
import { grown, type Overlay, type Sheet } from "../map/relief";
import {
  AREA,
  areaOf,
  board,
  clock,
  dayName,
  dial,
  drawNames,
  drawTags,
  FEET,
  fly,
  hour24,
  hourOf,
  key,
  layOut,
  nightAt,
  pop,
  ramp,
  stage,
  tagsFor,
  touches,
  when,
  ymdOf,
  type Ctx,
  type Frame,
  type Opts,
  type Stage,
  type Tag,
  type Town,
} from "./kit";

const H = 3600_000;
const place = (c: Ctx) => c.place.label.split(",")[0];
/** A map field drawn over the ground, washing in from the west. */
const wash = (t: number, from = 0.7): [number, number] => [
  ramp(from, from + 1.5, t),
  12,
];

/* ---------- loops */

type Moving = {
  s: Stage;
  loop: Loop;
  ink: Uint8Array | null;
  names: Tag[];
  wet: boolean;
  wintry: boolean;
  /** The place's own forecast: the script says when it starts and stops. */
  wx?: WeatherBundle;
};
/** Where a loop is, `t` seconds in: it plays, rests on its last picture, and plays again. */
function playhead(l: Loop, t: number, secs: number, long: number) {
  const run = Math.max(2.6, Math.min(long, secs - 2.2));
  const rest = 1.4;
  const x = Math.max(0, t - 1.2) % (run + rest);
  const k = Math.min(1, x / run);
  const [a, b] = [l.times[0], l.times.at(-1)!];
  return { k, ms: a + (b - a) * k };
}
/** The share of a picture with real rain or snow in it (15 dBZ and up). */
const wetShare = (s: Loop["sheets"][number]) => {
  const px = s.px;
  if (!px) return 0;
  let n = 0;
  for (let i = 0; i < px.length; i += 2 * 97) if (px[i] > 95) n++;
  return n / (px.length / 194);
};
const EDGE: Record<string, number> = {
  local: 1.02,
  region: 1.02,
  wide: 1.02,
  usa: 1,
};

const radar = board<Moving>({
  id: "radar",
  name: "Live radar",
  about: "The last hour of the national radar, rain told from snow and ice",
  group: "now",
  secs: 12,
  heavy: true,
  opts: [AREA],
  async load(c, o, told) {
    const area = areaOf(o);
    const s = await stage(c, area);
    const box = grown(s.view, EDGE[area]);
    const [loop, types] = await Promise.all([
      radarLoop(box, 60, told),
      typesNow(box).catch(() => null),
    ]);
    for (const x of loop.sheets) x.types = types;
    return {
      s,
      loop,
      ink: radarInk(c.colors).px,
      names: tagsFor(s, null, null, { keep: FEET(s) }),
      wet: wetShare(loop.sheets.at(-1)!) > 0.004,
      wintry: !!types,
      wx: await forecast(c.place).catch(() => undefined),
    };
  },
  draw(f, d, t, secs) {
    const cam = fly(d.s, t, secs);
    const { k, ms } = playhead(d.loop, t, secs, 7);
    const q = at(d.loop, ms);
    const ty = d.loop.sheets[0].types;
    ground(f, {
      cam,
      night: nightAt(ms, d.s.place.lat, d.s.place.lon) * 0.9,
      data: {
        ...q,
        ink: d.ink!,
        types: ty ? { a: ty } : null,
        alpha: 0.94,
        gloss: 0.85,
      },
      wash: wash(t, 0.5),
    });
    drawNames(f, cam, d.names, t);
    title(f, t, {
      over: d.s.place.label.split(",")[0],
      name: "Live radar",
      when: d.wet ? "The last hour" : "Quiet right now",
    });
    dial(f, t, {
      ms,
      tz: d.s.tz,
      at: k,
      tag: "Last hour",
      marks: [
        { at: 0, label: "1 hr ago" },
        { at: 1, label: "Now" },
      ],
    });
    radarKey(f, t, d.wintry);
  },
  words: (d, c) =>
    say.radar({ wet: d.wet, wintry: d.wintry, area: place(c), wx: d.wx }),
  fact: (d) => (d.wet ? "Rain or snow on the map" : "Quiet right now"),
});
const inkCache = new WeakMap<object, ReturnType<typeof radarInk>>();
function inkFor(f: Frame, colors?: Ctx["colors"]) {
  let i = inkCache.get(f.look);
  if (!i) inkCache.set(f.look, (i = radarInk(colors)));
  return i;
}
/** Rain, snow and ice, each in its own colors. */
function radarKey(f: Frame, t: number, wintry: boolean) {
  if (f.bare || f.tall) return;
  const ink = inkFor(f);
  const { g, look } = f;
  const k = ramp(0.8, 1.4, t);
  if (k <= 0) return;
  const rows = wintry
    ? [
        ["Rain", 0, 8, 65],
        ["Snow", 1, 6, 45],
        ["Mix & ice", 2, 6, 50],
      ]
    : [["Rain", 0, 8, 70]];
  const w = 430;
  const h = rows.length * 42 + 34;
  const x = f.w - SAFE.x - w;
  const y = f.h - SAFE.bottom - h;
  g.save();
  g.globalAlpha *= k;
  glass(f, x, y, w, h, { r: 24 });
  rows.forEach(([name, row, lo, hi], i) => {
    const by = y + 26 + i * 42;
    txt(f, name as string, x + 26, by + 21, 28, look.ink, { weight: 700 });
    const [bx, bw] = [x + 158, w - 184];
    g.save();
    rr(g, bx, by + 2, bw * pop(ramp(1 + i * 0.12, 1.6 + i * 0.12, t)), 20, 10);
    g.clip();
    for (let n = 0; n < 60; n++) {
      g.fillStyle = inkAt(
        ink,
        (lo as number) + (((hi as number) - (lo as number)) * n) / 59,
        row as number,
      );
      g.fillRect(bx + (bw * n) / 60, by + 2, bw / 60 + 1, 20);
    }
    g.restore();
  });
  g.restore();
}

const clouds = board<Moving>({
  id: "clouds",
  name: "Satellite",
  about: "Real clouds from NOAA's GOES satellite, moving",
  group: "now",
  secs: 11,
  heavy: true,
  opts: [{ ...AREA, start: "wide" }],
  async load(c, o, told) {
    const area = areaOf(o);
    const s = await stage(c, area);
    const loop = await cloudLoop(grown(s.view, EDGE[area]), 9, told);
    return {
      s,
      loop,
      ink: null,
      names: tagsFor(s, null, null, { most: 11, keep: FEET(s) }),
      wet: false,
      wintry: false,
    };
  },
  draw(f, d, t, secs) {
    const cam = fly(d.s, t, secs);
    const { k, ms } = playhead(d.loop, t, secs, 6.5);
    ground(f, {
      cam,
      night: nightAt(ms, d.s.place.lat, d.s.place.lon),
      sky: { ...at(d.loop, ms), alpha: 0.97 * ramp(0.2, 1.1, t) },
    });
    drawNames(f, cam, d.names, t);
    title(f, t, {
      over: "Satellite",
      name: "From 22,300 miles up",
      when: "NOAA GOES-East, true color",
    });
    dial(f, t, {
      ms,
      tz: d.s.tz,
      at: k,
      tag: "Clouds in motion",
      marks: [
        { at: 0, label: clock(d.loop.times[0], d.s.tz) },
        { at: 1, label: clock(d.loop.times.at(-1)!, d.s.tz) },
      ],
    });
  },
  words: (_, c) =>
    `Here's the view from space. Watch how the clouds are moving toward ${place(c)}.`,
  fact: (d) => `Newest picture ${clock(d.loop.times.at(-1)!, d.s.tz)}`,
});

type Ahead = Moving & { hours: number; cycle: string };
const future = board<Ahead>({
  id: "future",
  name: "Futurecast",
  about: "What radar should look like, hour by hour, from NOAA's HRRR model",
  group: "next",
  secs: 15,
  heavy: true,
  opts: [
    AREA,
    {
      id: "hours",
      label: "How far ahead",
      choices: [
        { id: "12", name: "12 hours" },
        { id: "24", name: "24 hours" },
        { id: "36", name: "36 hours" },
      ],
      start: "24",
    },
  ],
  async load(c, o, told) {
    const area = areaOf(o);
    const s = await stage(c, area);
    const hours = +(o.hours ?? 24);
    const loop = await futureLoop(grown(s.view, EDGE[area]), hours, told);
    return {
      s,
      loop,
      ink: radarInk(c.colors).px,
      names: tagsFor(s, null, null, { keep: FEET(s, true) }),
      wet: loop.sheets.some((x) => wetShare(x) > 0.004),
      wintry: loop.wintry,
      wx: await forecast(c.place).catch(() => undefined),
      hours,
      cycle: loop.cycle,
    };
  },
  draw(f, d, t, secs) {
    const cam = fly(d.s, t, secs);
    const { k, ms } = playhead(d.loop, t, secs, 11);
    const q = at(d.loop, ms);
    ground(f, {
      cam,
      night: nightAt(ms, d.s.place.lat, d.s.place.lon) * 0.9,
      data: {
        ...q,
        ink: d.ink!,
        types: q.a.types ? { a: q.a.types, b: q.b?.types } : null,
        alpha: 0.93,
        gloss: 0.8,
      },
      wash: wash(t, 0.5),
    });
    drawNames(f, cam, d.names, t);
    title(f, t, {
      over: `Next ${d.hours} hours`,
      name: "Futurecast",
      when: "How the rain and snow should move",
    });
    const [a, b] = [d.loop.times[0], d.loop.times.at(-1)!];
    const marks: { at: number; label: string }[] = [];
    for (const ms of d.loop.times) {
      const h = hour24(ms, d.s.tz);
      if (h % (d.hours > 18 ? 6 : 3) === 0)
        marks.push({
          at: (ms - a) / (b - a),
          label:
            h === 0
              ? when(ms, d.s.tz, { weekday: "short" })
              : hourOf(ms, d.s.tz),
        });
    }
    dial(f, t, { ms, tz: d.s.tz, at: k, tag: "Forecast", marks, long: true });
    radarKey(f, t, d.wintry);
  },
  words: (d) => say.future({ wintry: d.wintry, hours: d.hours, wx: d.wx }),
  fact: (d) =>
    d.wet
      ? `Moving weather in the next ${d.hours} hours`
      : `Dry for ${d.hours} hours`,
});

/* ---------- one field on the map */

type Field = {
  s: Stage;
  data: Overlay;
  tags: Tag[];
  over: string;
  name: string;
  when: string;
  /** The day it is about, for the words. */
  day?: string;
  here: number | null;
  most?: { name: string; v: number };
  least?: { name: string; v: number };
  warm?: boolean;
  bar?: Parameters<typeof keyBar>[4];
};
const FW = 1280;
const points = (towns: Town[]) =>
  towns.map((t): [number, number] => [t.lat, t.lon]);
const sizeOf = (b: Box) => Math.round((FW * (b[3] - b[1])) / (b[2] - b[0]));
function ends(tags: Tag[]) {
  const v = tags.filter((t) => t.v !== null && !t.town.main);
  if (!v.length) return {};
  const most = v.reduce((a, b) => (b.v! > a.v! ? b : a));
  const least = v.reduce((a, b) => (b.v! < a.v! ? b : a));
  return {
    most: { name: most.town.name, v: most.v! },
    least: { name: least.town.name, v: least.v! },
  };
}
function drawField(f: Frame, d: Field, t: number, secs: number, alphaOf = 0.8) {
  const cam = fly(d.s, t, secs);
  ground(f, {
    cam,
    data: { ...d.data, alpha: alphaOf, gloss: d.data.gloss ?? 0.25 },
    wash: wash(t),
  });
  drawTags(f, cam, d.tags, t);
  title(f, t, { over: d.over, name: d.name, when: d.when, warm: d.warm });
  if (d.bar && !f.tall)
    keyBar(f, f.w - SAFE.x - 494, f.h - SAFE.bottom - 66, 468, {
      ...d.bar,
      k: ramp(0.9, 1.7, t),
    });
}

/** The next highs and lows, soonest first, each with the moment its window ends (UTC). */
export function turns(now: number, tz: string) {
  const out: {
    which: "high" | "low";
    end: number;
    name: string;
    day: number;
  }[] = [];
  const day = 86400_000;
  const base = Math.floor(now / day) * day;
  for (let i = 0; i < 4; i++) {
    // Highs are for the twelve hours ending at 00Z, lows at 12Z.
    out.push({ which: "low", end: base + i * day + 12 * H, name: "", day: 0 });
    out.push({ which: "high", end: base + (i + 1) * day, name: "", day: 0 });
  }
  const today = ymdOf(now, tz);
  return out
    .filter((x) => x.end - (x.which === "high" ? 3 : 5) * H > now)
    .map((x) => {
      const on = ymdOf(x.which === "high" ? x.end - 6 * H : x.end - 13 * H, tz);
      const d = Math.round((Date.parse(on) - Date.parse(today)) / day);
      const wd = when(x.end - (x.which === "high" ? 6 : 13) * H, tz, {
        weekday: "long",
      });
      return {
        ...x,
        day: d,
        name:
          x.which === "high"
            ? d <= 0
              ? "Today"
              : d === 1
                ? "Tomorrow"
                : wd
            : d <= 0
              ? "Tonight"
              : d === 1
                ? "Tomorrow night"
                : `${wd} night`,
      };
    })
    .slice(0, 4);
}
const temps = board<Field & { which: "high" | "low" }>({
  id: "temps",
  name: "Highs & lows",
  about: "The next highs or lows for every town, from NOAA's National Blend",
  group: "next",
  secs: 9,
  heavy: true,
  opts: [
    AREA,
    {
      id: "turn",
      label: "Which",
      choices: [
        { id: "0", name: "The next one" },
        { id: "1", name: "The one after" },
        { id: "2", name: "Two after" },
      ],
      start: "0",
    },
  ],
  async load(c, o) {
    const s = await stage(c, areaOf(o));
    const turn = turns(c.now, c.tz)[+(o.turn ?? 0)];
    const ink = tempInk(c.colors);
    const box = grown(s.view, 1.02);
    const [file, wx] = await Promise.all([
      blendAt(turn.end),
      forecast(c.place).catch(() => null),
    ]);
    const r = await readField({
      from: [
        [
          file.url,
          turn.which === "high"
            ? ":TMAX:2 m above ground:\\d+-\\d+ hour max fcst:$"
            : ":TMIN:2 m above ground:\\d+-\\d+ hour min fcst:$",
        ],
      ],
      box,
      w: FW,
      h: sizeOf(box),
      to: [1.8, -459.67],
      range: ink.range,
      points: points(s.towns),
    });
    // The show's own town says what the National Weather Service forecast says, like the seven-day.
    const days = wx ? daysOf(wx.daily) : [];
    const d = days.find(
      (x) =>
        x.date === ymdOf(turn.end - (turn.which === "high" ? 6 : 13) * H, c.tz),
    );
    const own = turn.which === "high" ? d?.hi : d?.lo;
    if (own != null) r.values[0] = own;
    const tags = tagsFor(s, r.values, (v) => ({
      big: `${Math.round(v)}°`,
      color: inkAt(ink, v),
    }));
    const vals = tags.map((x) => x.v!);
    const [lo, hi] = [
      Math.floor((Math.min(...vals) - 12) / 10) * 10,
      Math.ceil((Math.max(...vals) + 12) / 10) * 10,
    ];
    return {
      s,
      which: turn.which,
      data: { a: { ...r, box }, ink: ink.px, alpha: 0.8, gloss: 0.12 },
      tags,
      over: turn.which === "high" ? "Highs" : "Lows",
      name: turn.name,
      when: `${dayName(turn.end - (turn.which === "high" ? 6 : 13) * H, c.tz)}, ${when(turn.end - (turn.which === "high" ? 6 : 13) * H, c.tz, { month: "long", day: "numeric" })}`,
      here: r.values[0],
      ...ends(tags),
      warm: turn.which === "high",
      bar: {
        name: "Temperature",
        ink: ink.px,
        range: ink.range,
        show: [lo, hi],
        marks: ink.marks.filter(
          (m) => m.at >= lo && m.at <= hi && (hi - lo <= 60 || m.at % 20 === 0),
        ),
        k: 1,
      },
    };
  },
  draw: (f, d, t, secs) => drawField(f, d, t, secs),
  words: (d, c) =>
    say.temps({
      which: d.which,
      when: d.name
        .toLowerCase()
        .replace(
          /^(mon|tues|wednes|thurs|fri|satur|sun)day/,
          (x) => x[0].toUpperCase() + x.slice(1),
        ),
      place: place(c),
      here: d.here,
      most: d.most,
      least: d.least,
    }),
  fact: (d) => `${d.name}: ${Math.round(d.here ?? 0)}° here`,
});

/** The hour out of the next day when something is at its worst, from the place's own forecast. */
async function worst(c: Ctx, which: "cold" | "hot" | "wind") {
  const wx = await forecast(c.place);
  const next = wx.hourly
    .filter((h) => Date.parse(h.start) > c.now + H)
    .slice(0, 26);
  const val = (h: (typeof next)[number]) =>
    which === "wind" ? +(/(\d+)(?!.*\d)/.exec(h.wind)?.[1] ?? 0) : h.temp;
  const top = next.reduce((a, b) =>
    which === "cold" ? (val(b) < val(a) ? b : a) : val(b) > val(a) ? b : a,
  );
  return Math.round(Date.parse(top.start) / H) * H;
}
const feels = board<Field & { cold: boolean }>({
  id: "feels",
  name: "Feels like",
  about: "Wind chill or heat index at the worst hour of the next day",
  group: "next",
  secs: 9,
  heavy: true,
  opts: [AREA],
  async load(c, o) {
    const s = await stage(c, areaOf(o));
    const wx = await forecast(c.place);
    const cold = Math.min(...wx.hourly.slice(0, 26).map((h) => h.temp)) < 60;
    const ms = await worst(c, cold ? "cold" : "hot");
    const ink = tempInk(c.colors);
    const box = grown(s.view, 1.02);
    const file = await blendAt(ms, "core", 1);
    const r = await readField({
      from: [[file.url, ":APTMP:2 m above ground:\\d+ hour fcst:$"]],
      box,
      w: FW,
      h: sizeOf(box),
      to: [1.8, -459.67],
      range: ink.range,
      points: points(s.towns),
    });
    const tags = tagsFor(s, r.values, (v) => ({
      big: `${Math.round(v)}°`,
      color: inkAt(ink, v),
    }));
    const h = hour24(ms, c.tz);
    const part =
      h < 5
        ? "overnight"
        : h < 12
          ? "morning"
          : h < 17
            ? "afternoon"
            : "evening";
    return {
      s,
      cold,
      data: { a: { ...r, box }, ink: ink.px, alpha: 0.8, gloss: 0.12 },
      tags,
      over: cold ? "Wind chill" : "Heat index",
      name: "Feels like",
      when: `${dayName(ms, c.tz)} ${part}, ${hourOf(ms, c.tz)}`,
      here: r.values[0],
      ...ends(tags),
      warm: !cold,
    };
  },
  draw: (f, d, t, secs) => drawField(f, d, t, secs),
  words: (d, c) =>
    say.temps({
      which: "feels",
      when: d.when.replace(/, /, " at "),
      place: place(c),
      here: d.here,
      most: d.most,
      least: d.least,
    }),
  fact: (d) => `${Math.round(d.here ?? 0)}° ${d.when}`,
});
const wind = board<Field>({
  id: "wind",
  name: "Wind gusts",
  about: "The strongest gusts at the windiest hour of the next day",
  group: "next",
  secs: 9,
  heavy: true,
  opts: [AREA],
  async load(c, o) {
    const s = await stage(c, areaOf(o));
    const ms = await worst(c, "wind");
    const ink = gustInk(c.colors);
    const box = grown(s.view, 1.02);
    const file = await blendAt(ms, "core", 1);
    const r = await readField({
      from: [[file.url, ":GUST:10 m above ground:\\d+ hour fcst:$"]],
      box,
      w: FW,
      h: sizeOf(box),
      to: [2.23694, 0],
      range: ink.range,
      least: 8,
      points: points(s.towns),
    });
    const tags = tagsFor(s, r.values, (v) => ({
      big: `${Math.round(v)}`,
      color: inkAt(ink, v),
    }));
    return {
      s,
      data: { a: { ...r, box }, ink: ink.px, alpha: 0.85, gloss: 0.3 },
      tags,
      over: "Miles an hour",
      name: "Wind gusts",
      day: dayName(ms, c.tz),
      when: `${dayName(ms, c.tz)}, ${hourOf(ms, c.tz)}, the windiest hour`,
      here: r.values[0],
      ...ends(tags),
      bar: {
        name: "Gusts, mph",
        ink: ink.px,
        range: ink.range,
        show: [0, 70],
        marks: [10, 20, 30, 40, 50, 60].map((v) => ({
          at: v,
          label: String(v),
        })),
        k: 1,
      },
    };
  },
  draw: (f, d, t, secs) => drawField(f, d, t, secs, 0.86),
  words: (d, c) =>
    say.wind({
      when: d.day ?? "",
      place: place(c),
      here: d.here,
      most: d.most,
    }),
  fact: (d) => `Gusts near ${Math.round(d.here ?? 0)} mph here`,
});

type Total = Field & {
  kind: "rain" | "snow";
  top: number;
  scale: ReturnType<typeof totalInk>;
};
const inches = (v: number, kind: "rain" | "snow") =>
  kind === "snow"
    ? v < 0.1
      ? "0"
      : v < 1
        ? "<1"
        : String(Math.round(v))
    : v < 0.01
      ? "0"
      : v < 0.1
        ? "<.1"
        : v.toFixed(v < 10 ? 1 : 0).replace(/^0/, "");
async function total(c: Ctx, o: Opts, kind: "rain" | "snow"): Promise<Total> {
  const s = await stage(c, areaOf(o));
  const days = +(o.days ?? 2);
  const box = grown(s.view, 1.02);
  const part = kind === "rain" ? "qmd" : "core";
  const run = await blendRun(part, days * 24);
  const end = run + days * 24 * H;
  const from: [string, string][] =
    kind === "rain"
      ? [
          [
            nbmFile(run, days * 24, "qmd"),
            `:APCP:surface:0-${days} day acc fcst:$`,
          ],
        ]
      : Array.from({ length: days * 4 }, (_, i) => {
          const b = (i + 1) * 6;
          return [
            nbmFile(run, b, "core"),
            `:ASNOW:surface:${b - 6}-${b} hour acc fcst:$`,
          ];
        });
  const range = totalInk(kind, 1, c.colors).range;
  const r = await readField({
    from,
    box,
    w: FW,
    h: sizeOf(box),
    // Rain comes in millimeters, snow in meters.
    to: [kind === "rain" ? 1 / 25.4 : 39.3701, 0],
    range,
    least: kind === "rain" ? 0.01 : 0.1,
    points: points(s.towns),
  });
  const top = Math.max(0, r.top);
  const ink = totalInk(kind, top, c.colors);
  const tags = tagsFor(s, r.values, (v) => ({
    big: inches(v, kind) + (inches(v, kind) === "0" ? "" : '"'),
    color: v < 0.01 ? undefined : inkAt(ink, v),
    quiet: v < 0.01,
  }));
  return {
    s,
    kind,
    top,
    scale: ink,
    data: { a: { ...r, box }, ink: ink.px, alpha: 0.88, gloss: 0.5 },
    tags,
    over: kind === "rain" ? "Rain & melted snow, inches" : "Snow, inches",
    name: kind === "rain" ? "Rain totals" : "Snow totals",
    when: `Through ${dayName(end, c.tz)}, ${hourOf(end, c.tz)}`,
    here: r.values[0],
    ...ends(tags),
  };
}
const DAYS = {
  id: "days",
  label: "How long",
  choices: [
    { id: "1", name: "1 day" },
    { id: "2", name: "2 days" },
    { id: "3", name: "3 days" },
  ],
  start: "2",
} as const;
const drawTotal = (f: Frame, d: Total, t: number, secs: number) => {
  drawField(f, d, t, secs, 0.88);
  if (f.tall || f.bare) return;
  const ink = d.scale;
  const steps = ink.steps;
  const { g, look } = f;
  const k = ramp(0.9, 1.6, t);
  const w = Math.max(360, steps.length * 58 + 52);
  const x = f.w - SAFE.x - w;
  const y = f.h - SAFE.bottom - 104;
  g.save();
  g.globalAlpha *= k;
  glass(f, x, y, w, 104, { r: 22 });
  steps.forEach((v, i) => {
    const cx = x + 26 + ((w - 52) * i) / steps.length;
    const cw = (w - 52) / steps.length;
    g.fillStyle = inkAt(ink, v * 1.02);
    const q = back(ramp(1 + i * 0.05, 1.3 + i * 0.05, t));
    g.fillRect(cx, y + 26 + 24 * (1 - q), cw - 3, 24 * q);
    txt(
      f,
      v < 1 ? String(v).replace(/^0/, "") : String(v),
      cx + (cw - 3) / 2,
      y + 82,
      25,
      look.ink,
      {
        align: "center",
        weight: 700,
      },
    );
  });
  g.restore();
};
const rain = board<Total>({
  id: "rain",
  name: "Rain totals",
  about: "How much rain adds up over the next days",
  group: "next",
  secs: 9,
  heavy: true,
  opts: [AREA, DAYS],
  load: (c, o) => total(c, o, "rain"),
  draw: drawTotal,
  words: (d, c) =>
    say.total({
      kind: "rain",
      when: d.when
        .toLowerCase()
        .replace(/through (\w)/, (_, x) => `through ${x.toUpperCase()}`)
        .replace(/,.*/, ""),
      place: place(c),
      here: d.here,
      most: d.most,
    }),
  fact: (d) =>
    `${inches(d.here ?? 0, "rain")} in here, ${d.top.toFixed(1)} in at most`,
});
const snow = board<Total>({
  id: "snow",
  name: "Snow totals",
  about: "How much snow adds up over the next days",
  group: "next",
  secs: 9,
  heavy: true,
  opts: [AREA, DAYS],
  load: (c, o) => total(c, o, "snow"),
  draw: drawTotal,
  words: (d, c) =>
    say.total({
      kind: "snow",
      when: d.when
        .toLowerCase()
        .replace(/through (\w)/, (_, x) => `through ${x.toUpperCase()}`)
        .replace(/,.*/, ""),
      place: place(c),
      here: d.here,
      most: d.most,
    }),
  fact: (d) =>
    d.top < 0.1
      ? "No snow on this map"
      : `${inches(d.here ?? 0, "snow")} in here, ${Math.round(d.top)} in at most`,
});

/* ---------- right now */

type Now = {
  s: Stage;
  tags: Tag[];
  c: Awaited<ReturnType<typeof current>>;
  short: string;
  isDay: boolean;
  ink: ReturnType<typeof tempInk>;
};
const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const now = board<Now>({
  id: "now",
  name: "Right now",
  about: "Live conditions here and at airports around you",
  group: "now",
  secs: 9,
  opts: [AREA],
  async load(c, o) {
    const area = areaOf(o);
    const s = await stage(c, area, { left: c.tall ? 0 : 640 });
    const [obs, cur, wx] = await Promise.all([
      observed(s.states),
      current(c.place),
      forecast(c.place),
    ]);
    const ink = tempInk(c.colors);
    // Each measurement is named for the nearest town people know.
    const near = s.towns.slice(1, 260);
    const used = new Set<string>();
    const rows = obs.flatMap((ob) => {
      let best: Town | null = null;
      let far = area === "local" ? 0.13 : 0.24;
      for (const t of near) {
        const d = Math.hypot(t.lat - ob.lat, (t.lon - ob.lon) * 0.8);
        if (d < far) [best, far] = [t, d];
      }
      if (!best || used.has(best.name)) return [];
      used.add(best.name);
      return [{ town: { ...best, lat: ob.lat, lon: ob.lon }, v: ob.temp }];
    });
    rows.sort((a, b) => b.town.pop - a.town.pop);
    const list = [
      ...(cur.tempF !== null ? [{ town: s.towns[0], v: cur.tempF }] : []),
      ...rows,
    ];
    const tags = tagsFor(
      { ...s, towns: list.map((x) => x.town) },
      list.map((x) => x.v),
      (v) => ({ big: `${Math.round(v)}°`, color: inkAt(ink, v) }),
      {
        keep: c.tall
          ? [{ x: 0, y: c.h - 700, w: c.w, h: 700 }]
          : [{ x: 0, y: 0, w: 740, h: c.h }],
        most: 14,
      },
    );
    return {
      s,
      tags,
      c: cur,
      short: wx.hourly[0]?.short ?? "",
      isDay: wx.hourly[0]?.isDay ?? true,
      ink,
    };
  },
  draw(f, d, t, secs) {
    const { g, look } = f;
    const cam = fly(d.s, t, secs, 1.9);
    ground(f, {
      cam,
      night: nightAt(Date.now(), d.s.place.lat, d.s.place.lon),
    });
    drawTags(f, cam, d.tags, t, { size: 70 });
    title(f, t, {
      over: d.s.place.label.split(",")[0],
      name: "Right now",
      when: d.c.observed
        ? `Measured at ${clock(Date.parse(d.c.observed), d.s.tz)}`
        : "Live conditions",
    });
    if (f.bare) return;
    const c = d.c;
    const x = f.tall ? 60 : SAFE.x;
    const w = f.tall ? f.w - 120 : 560;
    const y = f.tall ? f.h - 720 : 306;
    const h = f.tall ? 620 : 700;
    const k = ramp(0.55, 1.15, t);
    const slide = f.tall ? 0 : (1 - pop(k)) * -70;
    g.save();
    g.globalAlpha *= k;
    g.translate(slide, f.tall ? (1 - pop(k)) * 70 : 0);
    glass(f, x, y, w, h, { r: 34 });
    drawSymbol(
      g,
      symbolOf(d.short, d.isDay),
      x + w - 142,
      y + 140,
      226,
      t,
      ramp(0.8, 1.4, t),
    );
    if (c.tempF !== null) {
      txt(
        f,
        `${count(c.tempF, (t - 0.8) / 1.1)}°`,
        x + 34,
        y + 226,
        238,
        look.ink,
        { space: -6 },
      );
    }
    txt(f, d.short, x + 40, y + 282, 42, look.ink, {
      weight: 700,
      max: w - 80,
    });
    if (c.feelsF !== null)
      txt(
        f,
        `Feels like ${Math.round(c.feelsF)}°`,
        x + 40,
        y + 328,
        34,
        look.soft,
        {
          fam: "body",
          weight: 600,
        },
      );
    const rows: [string, string][] = [
      [
        "Wind",
        c.windMph
          ? `${c.windDir !== null ? `${COMPASS[Math.round(c.windDir / 45) % 8]} ` : ""}${Math.round(c.windMph)} mph`
          : "Calm",
      ],
      ["Gusts", c.gustMph ? `${Math.round(c.gustMph)} mph` : "None"],
      ["Humidity", c.rh !== null ? `${Math.round(c.rh)}%` : "—"],
      ["Dew point", c.dewF !== null ? `${Math.round(c.dewF)}°` : "—"],
      [
        "Pressure",
        c.pressureMb !== null
          ? `${(c.pressureMb * 0.02953).toFixed(2)} in`
          : "—",
      ],
      c.trend
        ? [
            "Trend",
            c.trend.change > 0.5
              ? "Rising"
              : c.trend.change < -0.5
                ? "Falling"
                : "Steady",
          ]
        : ["Sky", d.short],
    ];
    rows.forEach(([a, b], i) => {
      const q = ramp(1.1 + i * 0.07, 1.6 + i * 0.07, t);
      const cw = (w - 80) / 2;
      const rx = x + 40 + (i % 2) * cw;
      const ry = y + 388 + Math.floor(i / 2) * 92;
      g.save();
      g.globalAlpha *= q;
      g.fillStyle = alpha(look.ink, 0.14);
      if (i % 2 === 0) g.fillRect(x + 40, ry - 28, w - 80, 1.5);
      txt(f, a.toUpperCase(), rx, ry + 2, 23, look.soft, {
        weight: 700,
        space: 2.4,
      });
      txt(f, b, rx, ry + 45, 45, look.ink, { max: cw - 16 });
      g.restore();
    });
    g.restore();
  },
  words(d, c) {
    const v = d.tags.filter((t) => t.v !== null && !t.town.main);
    const warm = v.length ? v.reduce((a, b) => (b.v! > a.v! ? b : a)) : null;
    const cool = v.length ? v.reduce((a, b) => (b.v! < a.v! ? b : a)) : null;
    const r = (n: number | null) => (n === null ? null : Math.round(n));
    return say.rightNow({
      place: place(c),
      temp: r(d.c.tempF),
      feels: r(d.c.feelsF),
      wind: r(d.c.windMph),
      gust: r(d.c.gustMph),
      warm: warm
        ? { name: warm.town.name, temp: Math.round(warm.v!) }
        : undefined,
      cool: cool
        ? { name: cool.town.name, temp: Math.round(cool.v!) }
        : undefined,
    });
  },
  fact: (d) =>
    d.c.tempF !== null
      ? `${Math.round(d.c.tempF)}° and ${d.short.toLowerCase()}`
      : d.short,
});

/* ---------- alerts, risk, reports */

type Alerts = {
  s: Stage;
  sheet: Sheet;
  rows: { color: string; label: string; note?: string }[];
  here: Alert[];
  names: Tag[];
  count: number;
};
const until = (iso: string, tz: string, now: number) => {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  return ymdOf(ms, tz) === ymdOf(now, tz)
    ? clock(ms, tz)
    : `${hourOf(ms, tz)} ${dayName(ms, tz)}`;
};
const alertsBoard = board<Alerts>({
  id: "alerts",
  name: "Watches & warnings",
  about: "Every National Weather Service alert in effect, and what covers you",
  group: "risk",
  secs: 9,
  opts: [AREA],
  async load(c, o) {
    const area = areaOf(o);
    const s = await stage(c, area);
    const [shapes, here] = await Promise.all([
      alertShapes(),
      alertsAt(c.place).catch(() => [] as Alert[]),
    ]);
    const seen = shapes.filter((x) => touches(x.geometry, s.view));
    const kinds = new Map<string, { color: string; n: number }>();
    for (const x of seen) {
      const e = x.properties.event ?? "";
      const k = kinds.get(e) ?? { color: x.properties.fill, n: 0 };
      k.n++;
      kinds.set(e, k);
    }
    const rows = [...kinds]
      .sort((a, b) => rankOf(a[0]) - rankOf(b[0]))
      .slice(0, c.tall ? 5 : 7)
      .map(([label, k]) => ({ color: k.color, label }));
    return {
      s,
      sheet: layOut(
        grown(s.view, 1.02),
        seen.map((x) => ({
          geometry: x.geometry,
          fill: x.properties.fill,
          a: /warning/i.test(x.properties.event ?? "") ? 0.66 : 0.5,
        })),
      ),
      rows,
      here,
      names: tagsFor(s, null, null, {
        keep: c.tall
          ? FEET(s)
          : [
              { x: 0, y: c.h - 330, w: 770, h: 330 },
              { x: c.w - 610, y: c.h - 130 - rows.length * 50, w: 610, h: 500 },
            ],
      }),
      count: seen.length,
    };
  },
  draw(f, d, t, secs) {
    const cam = fly(d.s, t, secs);
    const { g, look } = f;
    const beat = 0.93 + 0.07 * Math.sin(t * 2.4);
    ground(f, {
      cam,
      night: 0.12,
      dim: 0.1,
      sheet: { ...d.sheet, alpha: ramp(0.6, 1.5, t) * beat },
    });
    drawNames(f, cam, d.names, t);
    title(f, t, {
      over: "National Weather Service",
      name: d.count ? "Alerts in effect" : "No alerts",
      when: `As of ${clock(Date.now(), d.s.tz)}`,
    });
    key(f, t, d.rows, {
      w: 480,
      x: f.tall ? 60 : undefined,
      y: f.tall ? f.h - 210 - d.rows.length * 50 : undefined,
    });
    if (f.bare || f.tall) return;
    const list = d.here.slice(0, 3);
    const w = 640;
    const h = list.length ? 74 + list.length * 84 : 128;
    const x = SAFE.x;
    const y = f.h - SAFE.bottom - h;
    const k = ramp(0.9, 1.5, t);
    g.save();
    g.globalAlpha *= k;
    g.translate(0, (1 - pop(k)) * 50);
    glass(f, x, y, w, h, { r: 28, edge: list.length ? look.hot : look.second });
    txt(
      f,
      d.s.place.label.split(",")[0].toUpperCase(),
      x + 32,
      y + 48,
      27,
      look.accent,
      {
        weight: 700,
        space: 3,
        max: w - 64,
      },
    );
    if (!list.length)
      txt(f, "Nothing in effect here", x + 32, y + 98, 42, look.ink, {
        max: w - 64,
      });
    list.forEach((a, i) => {
      const ry = y + 66 + i * 84;
      txt(f, a.event, x + 32, ry + 38, 42, look.ink, { max: w - 64 });
      txt(
        f,
        `Until ${until(a.expires, d.s.tz, Date.now())}`,
        x + 32,
        ry + 68,
        27,
        look.soft,
        {
          fam: "body",
          weight: 600,
          max: w - 64,
        },
      );
    });
    g.restore();
  },
  words: (d, c) =>
    say.alerts({
      place: place(c),
      here: d.here.map((a) => ({
        event: a.event,
        until: until(a.expires, c.tz, c.now),
      })),
      count: d.count,
    }),
  fact: (d) =>
    d.here.length
      ? `${d.here[0].event} here`
      : d.count
        ? `${d.count} on the map, none here`
        : "Nothing in effect",
});

type Risk = {
  s: Stage;
  sheet: Sheet;
  names: Tag[];
  day: number;
  here: number;
  top: number;
  colors: string[];
  date: string;
};
const severe = board<Risk>({
  id: "severe",
  name: "Severe storm risk",
  about: "The Storm Prediction Center's outlook, and your level out of 5",
  group: "risk",
  secs: 10,
  opts: [
    { ...AREA, start: "wide" },
    {
      id: "day",
      label: "Day",
      choices: [
        { id: "1", name: "Today" },
        { id: "2", name: "Tomorrow" },
        { id: "3", name: "The day after" },
      ],
      start: "1",
    },
  ],
  async load(c, o) {
    const day = +(o.day ?? 1);
    const s = await stage(c, areaOf({ area: o.area ?? "wide" }));
    const [shapes, at] = await Promise.all([outlook(day), spcAt(c.place)]);
    const seen = shapes.filter((x) => touches(x.geometry, s.view));
    // The step counts "none" as 0 and plain thunderstorms as 1.
    const here = (at.find((d) => d.day === day)?.step ?? 0) - 1;
    const ms = c.now + (day - 1) * 24 * H;
    return {
      s,
      sheet: layOut(
        grown(s.view, 1.02),
        seen.map((x) => ({
          geometry: x.geometry,
          fill: x.properties.fill,
          a: 0.52 + (x.properties.level ?? 0) * 0.05,
        })),
      ),
      names: tagsFor(s, null, null, {
        keep: c.tall ? [] : [{ x: c.w - 440, y: 200, w: 440, h: c.h }],
      }),
      day,
      here,
      top: Math.max(-1, ...seen.map((x) => x.properties.level ?? 0)),
      colors: SPC_PALETTES.cat.map((l, i) =>
        pick(c.colors, `spc:cat:${i}`, l.color),
      ),
      date: when(ms, c.tz, { weekday: "long", month: "long", day: "numeric" }),
    };
  },
  draw(f, d, t, secs) {
    const cam = fly(d.s, t, secs);
    const { g, look } = f;
    ground(f, {
      cam,
      night: 0.12,
      sheet: { ...d.sheet, alpha: ramp(0.6, 1.6, t) },
    });
    drawNames(f, cam, d.names, t);
    title(f, t, {
      over:
        d.day === 1
          ? "Today"
          : d.day === 2
            ? "Tomorrow"
            : "The day after tomorrow",
      name: d.top < 1 ? "No severe storms" : "Severe storm risk",
      when: d.date,
    });
    if (f.bare) return;
    // The scale: five steps, the place's own lit up.
    const bw = f.tall ? (f.w - 120) / 5 - 10 : 330;
    const bh = f.tall ? 84 : 92;
    const k0 = ramp(0.8, 1.4, t);
    g.save();
    g.globalAlpha *= k0;
    const px = f.tall ? 60 : f.w - SAFE.x - bw - 40;
    const py = f.tall ? f.h - 260 : 330;
    if (!f.tall)
      glass(
        f,
        px - 24,
        py - 66,
        bw + 64,
        5 * (bh + 12) + (d.here < 1 ? 106 : 78),
        { r: 30 },
      );
    txt(
      f,
      `RISK IN ${d.s.place.label.split(",")[0].toUpperCase()}`,
      f.tall ? px : px + 6,
      py - 20,
      25,
      look.accent,
      {
        weight: 700,
        space: 2,
        max: f.tall ? f.w - 120 : bw + 24,
      },
    );
    for (let i = 5; i >= 1; i--) {
      const n = f.tall ? i - 1 : 5 - i;
      const q = back(ramp(1 + (5 - i) * 0.08, 1.45 + (5 - i) * 0.08, t));
      const x = px + (f.tall ? n * (bw + 10) : 0);
      const y = py + (f.tall ? 0 : n * (bh + 12));
      const on = d.here === i;
      g.save();
      g.globalAlpha *= on ? 1 : 0.5;
      if (on) {
        g.shadowColor = d.colors[i];
        g.shadowBlur = (26 + 12 * Math.sin(t * 3)) * f.dots;
      }
      rr(g, x, y, bw * Math.max(0.02, q), bh, 18);
      g.fillStyle = d.colors[i];
      g.fill();
      g.shadowBlur = 0;
      g.fillStyle = "rgba(4,8,16,0.32)";
      g.fill();
      if (on) {
        g.strokeStyle = "#ffffff";
        g.lineWidth = 4;
        g.stroke();
      }
      g.restore();
      clear(f, 8, 0.8);
      txt(f, String(i), x + 26, y + bh - 24, 66, look.ink);
      if (!f.tall)
        txt(f, RISKS[i], x + 80, y + bh / 2 + 13, 40, look.ink, {
          max: bw - 104,
          weight: 700,
        });
      plain(f);
    }
    if (d.here < 1 && !f.tall)
      txt(
        f,
        d.here === 0 ? "Thunder possible, not severe" : "None here",
        px + 6,
        py + 5 * (bh + 12) + 14,
        29,
        look.soft,
        {
          fam: "body",
          weight: 600,
          max: bw + 20,
        },
      );
    g.restore();
  },
  words: (d, c) =>
    say.severe({
      day: d.day,
      here:
        d.here >= 0
          ? ["TSTM", "MRGL", "SLGT", "ENH", "MDT", "HIGH"][d.here]
          : null,
      top: d.top,
      place: place(c),
    }),
  fact: (d) =>
    d.here > 0
      ? `Level ${d.here} of 5 here`
      : d.top > 0
        ? `Up to level ${d.top}, not here`
        : "No severe risk",
});

type Seen = {
  s: Stage;
  list: (Report & { mx: number; my: number })[];
  rows: { color: string; label: string; note: string }[];
  top: string;
  best: { mag: number; city: string } | null;
  names: Tag[];
};
const reportsBoard = board<Seen>({
  id: "reports",
  name: "Storm reports",
  about: "What storms really did in the last 24 hours, as reported",
  group: "risk",
  secs: 9,
  opts: [{ ...AREA, start: "wide" }],
  async load(c, o) {
    const s = await stage(c, areaOf({ area: o.area ?? "wide" }));
    const all = await reports(24);
    const list = all.flatMap((r) => {
      // Rain totals and other notes aren't storm damage.
      if (r.kind === "other") return [];
      const [mx, my] = spot(r.lon, r.lat);
      return mx > s.view[0] &&
        mx < s.view[2] &&
        my > s.view[1] &&
        my < s.view[3]
        ? [{ ...r, mx, my }]
        : [];
    });
    const by = new Map<Report["kind"], number>();
    for (const r of list) by.set(r.kind, (by.get(r.kind) ?? 0) + 1);
    const order = [
      "tornado",
      "funnel",
      "hail",
      "wind",
      "flood",
      "snow",
      "lightning",
      "fire",
    ];
    const rows = [...by]
      .sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]))
      .slice(0, 6)
      .map(([k, n]) => ({
        color: pick(c.colors, `report:${k}`, KIND[k].color),
        label: KIND[k].label,
        note: String(n),
      }));
    const best = list
      .filter((r) => r.kind === "wind" && (r.mag ?? 0) > 0)
      .sort((a, b) => b.mag! - a.mag!)[0];
    return {
      s,
      list: list.slice(0, 420),
      rows,
      top: best ? `Top gust ${magnitude(best)}, ${best.city}, ${best.st}` : "",
      best: best ? { mag: Math.round(best.mag!), city: best.city } : null,
      names: tagsFor(s, null, null, { most: 9 }),
    };
  },
  draw(f, d, t, secs) {
    const cam = fly(d.s, t, secs);
    const { g } = f;
    ground(f, { cam, night: 0.4, dim: 0.1 });
    d.list.forEach((r, i) => {
      const q = back(
        ramp(
          0.9 + (i / d.list.length) * 1.4,
          1.3 + (i / d.list.length) * 1.4,
          t,
        ),
      );
      if (q <= 0) return;
      const [x, y] = project(cam, r.mx, r.my, f.w, f.h);
      const c =
        d.rows.find((k) => k.label === KIND[r.kind].label)?.color ??
        KIND[r.kind].color;
      const s = (r.kind === "tornado" ? 20 : 12) * q;
      g.fillStyle = c;
      g.strokeStyle = "rgba(0,0,0,0.65)";
      g.lineWidth = 2.5;
      g.beginPath();
      if (r.kind === "tornado" || r.kind === "funnel") {
        g.moveTo(x - s, y - s * 0.8);
        g.lineTo(x + s, y - s * 0.8);
        g.lineTo(x, y + s);
        g.closePath();
      } else g.arc(x, y, s, 0, TAU);
      g.fill();
      g.stroke();
    });
    drawNames(f, cam, d.names, t);
    title(f, t, {
      over: "The last 24 hours",
      name: d.list.length ? "Storm reports" : "No storm reports",
      when: d.top || `As of ${clock(Date.now(), d.s.tz)}`,
    });
    key(f, t, d.rows, {
      w: 380,
      x: f.tall ? 60 : undefined,
      y: f.tall ? f.h - 210 - d.rows.length * 50 : undefined,
    });
  },
  words(d) {
    if (!d.list.length)
      return "No storm damage has been reported on this map in the last 24 hours.";
    const list = d.rows
      .slice(0, 3)
      .map(
        (r) =>
          `${r.note} ${+r.note === 1 ? "report" : "reports"} of ${r.label.toLowerCase().replace("&", "and")}`,
      )
      .join(", ");
    return `Here's what storms did in the last 24 hours: ${list}.${d.best ? ` The strongest gust was ${d.best.mag} miles an hour, ${say.nearSaid(d.best.city)}.` : ""}`;
  },
  fact: (d) =>
    `${d.list.length} report${d.list.length === 1 ? "" : "s"} on the map`,
});

export const MAPS = [
  now,
  radar,
  clouds,
  alertsBoard,
  severe,
  reportsBoard,
  future,
  temps,
  feels,
  wind,
  rain,
  snow,
];
