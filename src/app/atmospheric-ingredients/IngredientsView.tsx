"use client";

import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import {
  Check,
  ChevronDown,
  CircleDashed,
  MapPin,
  Minus,
  Pause,
  Play,
} from "lucide-react";
import { CountUp } from "@/features/dashboard/widgets/CountUp";
import { usePlaces } from "@/features/location/usePlaces";
import {
  capeLevel,
  dewLevel,
  liLevel,
  shearLevel,
  srhLevel,
  stpLevel,
  swti,
  threatLevel,
  type Pastel,
} from "@/lib/ingredients/calc";
import {
  checks,
  GUIDE,
  onMeter,
  STATE_TONE,
  verdict,
} from "@/lib/ingredients/story";
import { Hodo } from "./Hodo";
import { StormEngine } from "./StormEngine";
import s from "./Ing.module.css";
import { InfoScrub } from "@/components/charts/InfoScrub";

const Terrain3D = dynamic(
  () => import("@/components/charts/Terrain3D").then((m) => m.Terrain3D),
  { ssr: false, loading: () => <div className="h-[280px]" /> },
);

export type Hour = {
  time: string;
  cape: number;
  li: number;
  dew: number;
  srh: number;
  shear: number;
  stp: number;
  swti: number;
  pop: number;
  tornado: string;
  hail: string;
  wind: string;
  winds: [number, number][];
  move: [number, number];
  lapse: number | null;
  base: number | null;
  frz: number | null;
  cin: number | null;
  prob: { tornado: number; hail: number; wind: number };
};
type Data = {
  tz: string;
  hours: Hour[];
  models: { name: string; cape: number }[];
  sun?: { date: string; rise: string; set: string }[];
};

const when = (t: string) =>
  new Date(`${t}:00`).toLocaleString("en-US", {
    weekday: "short",
    hour: "numeric",
  });

function Spark({ vals, color }: { vals: number[]; color: string }) {
  if (vals.length < 2) return null;
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const pts = vals
    .map(
      (v, i) =>
        `${(i / (vals.length - 1)) * 100},${28 - ((v - lo) / Math.max(1e-6, hi - lo)) * 24}`,
    )
    .join(" ");
  return (
    <svg
      viewBox="0 0 100 30"
      preserveAspectRatio="none"
      className={s.spark}
      aria-hidden
    >
      <polyline points={pts} stroke={color} />
    </svg>
  );
}

const UNIT: Record<string, string> = {
  cape: "J/kg",
  shear: "kt",
  srh: "m²/s²",
};

function Chart({
  hours,
  a,
  b,
  sel,
  onSel,
}: {
  hours: Hour[];
  a: { key: keyof Hour; label: string; color: string };
  b: { key: keyof Hour; label: string; color: string };
  sel: number;
  onSel: (i: number) => void;
}) {
  const W = 340;
  const H = 120;
  const ys = (k: keyof Hour) => {
    const v = hours.map((h) => Number(h[k]));
    const hi = Math.max(1, ...v);
    return v.map((x) => H - 14 - (x / hi) * (H - 26));
  };
  const line = (k: keyof Hour) =>
    ys(k)
      .map(
        (y, i) =>
          `${i ? "L" : "M"} ${(8 + (i / (hours.length - 1)) * (W - 16)).toFixed(1)} ${y.toFixed(1)}`,
      )
      .join(" ");
  const fmt = (k: keyof Hour, v: number) =>
    k === "stp"
      ? v.toFixed(1)
      : `${Math.round(v).toLocaleString()} ${UNIT[k as string] ?? ""}`.trim();
  const x = 8 + (sel / Math.max(1, hours.length - 1)) * (W - 16);
  return (
    <figure className={s.chart}>
      <figcaption>
        <span style={{ color: a.color }}>{a.label}</span> ·{" "}
        <span style={{ color: b.color }}>{b.label}</span>
      </figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="group"
        aria-label={`${a.label} and ${b.label}, next 72 hours`}
      >
        <line x1={x} x2={x} y1="6" y2={H - 12} className={s.cursor} />
        <path d={line(a.key)} stroke={a.color} className={s.chartLine} />
        <path
          d={line(b.key)}
          stroke={b.color}
          className={s.chartLine}
          strokeDasharray="5 4"
        />
        <InfoScrub
          label={`${a.label} and ${b.label}`}
          x0={8}
          x1={W - 8}
          top={12}
          bottom={H - 14}
          width={W}
          height={H}
          start={sel}
          onIndex={onSel}
          title={(i) => when(hours[i].time)}
          series={[a, b].map((m) => ({
            key: String(m.key),
            label: m.label,
            color: m.color,
            y: ys(m.key),
            text: hours.map((h) => fmt(m.key, Number(h[m.key]))),
          }))}
        />
      </svg>
    </figure>
  );
}

/** Atmospheric Ingredients for the active place: VIP's module, redesigned. */
export function IngredientsView({ tones }: { tones: Record<Pastel, string> }) {
  const { active } = usePlaces();
  const key = active ? `${active.lat},${active.lon}` : "";
  const [res, setRes] = useState<{ key: string; data: Data | null } | null>(
    null,
  );
  const [sel, setSel] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [open, setOpen] = useState<string | null>("cape");
  useEffect(() => {
    if (!active) return;
    let live = true;
    const k = `${active.lat},${active.lon}`;
    fetch(`/api/ingredients?lat=${active.lat}&lon=${active.lon}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => live && setRes({ key: k, data: d }))
      .catch(() => live && setRes({ key: k, data: null }));
    return () => {
      live = false;
    };
  }, [active]);
  const data = res?.key === key ? res.data : undefined;
  const hours = useMemo(() => data?.hours ?? [], [data]);

  // Play walks the 72 hours; it stops at the end, or when an hour is picked by hand.
  useEffect(() => {
    if (!playing || !hours.length) return;
    const t = setInterval(
      () =>
        setSel((x) => {
          if (x + 1 >= hours.length) {
            setPlaying(false);
            return x;
          }
          return x + 1;
        }),
      260,
    );
    return () => clearInterval(t);
  }, [playing, hours.length]);
  const engine = useMemo(() => {
    const x = hours[Math.min(sel, hours.length - 1)];
    return x
      ? {
          cape: x.cape,
          srh: x.srh,
          shear: x.shear,
          dew: x.dew,
          score: x.swti,
          color: tones[threatLevel(x.swti).tone],
          spin: tones.rose,
        }
      : null;
  }, [hours, sel, tones]);

  if (!active)
    return (
      <p className={s.empty}>Save a place to see its storm ingredients.</p>
    );
  if (data === undefined)
    return <div className={s.skeleton} aria-label="Loading" />;
  if (!data || !hours.length)
    return (
      <p className={s.empty}>
        The model feed isn&apos;t answering right now. Try again in a minute.
      </p>
    );

  const i = Math.min(sel, hours.length - 1);
  const h = hours[i];
  const t = swti({
    cape: h.cape,
    srh: h.srh,
    shear: h.shear,
    li: h.li,
    dew: h.dew,
  });
  const lvl = threatLevel(h.swti);
  const ring = 2 * Math.PI * 52;
  const peak = hours.reduce((a, b, j) => (b.swti > hours[a].swti ? j : a), 0);
  const ft = (m: number) =>
    `${(Math.round((m * 3.281) / 100) * 100).toLocaleString()}`;
  const ingredients: {
    key: string;
    label: string;
    v: string;
    unit: string;
    raw: number;
    tone: Pastel;
    get: (x: Hour) => number | null;
    show: (n: number) => string;
  }[] = [
    {
      key: "cape",
      label: "Fuel (CAPE)",
      raw: h.cape,
      unit: "J/kg",
      tone: capeLevel(h.cape).tone,
      get: (x: Hour) => x.cape,
      show: (n: number) => n.toLocaleString(),
    },
    {
      key: "shear",
      label: "Wind shear, 0 to 6 km",
      raw: h.shear,
      unit: "kt",
      tone: shearLevel(h.shear).tone,
      get: (x: Hour) => x.shear,
      show: String,
    },
    {
      key: "srh",
      label: "Spin (SRH), 0 to 3 km",
      raw: h.srh,
      unit: "m²/s²",
      tone: srhLevel(h.srh).tone,
      get: (x: Hour) => x.srh,
      show: String,
    },
    {
      key: "dew",
      label: "Dew point",
      raw: h.dew,
      unit: "°F",
      tone: dewLevel(h.dew).tone,
      get: (x: Hour) => x.dew,
      show: (n: number) => String(Math.round(n * 1.8 + 32)),
    },
    {
      key: "li",
      label: "Lifted index",
      raw: h.li,
      unit: "°C",
      tone: liLevel(h.li).tone,
      get: (x: Hour) => x.li,
      show: String,
    },
    {
      key: "stp",
      label: "Tornado parameter (STP)",
      raw: h.stp,
      unit: "",
      tone: stpLevel(h.stp).tone,
      get: (x: Hour) => x.stp,
      show: (n: number) => n.toFixed(1),
    },
    ...(h.cin != null
      ? [
          {
            key: "cin",
            label: "The lid (CIN)",
            raw: h.cin,
            unit: "J/kg",
            tone: (h.cin < 50
              ? "yellow"
              : h.cin < 125
                ? "lime"
                : "mint") as Pastel,
            get: (x: Hour) => x.cin,
            show: String,
          },
        ]
      : []),
    ...(h.lapse != null
      ? [
          {
            key: "lapse",
            label: "Lapse rate, 700 to 500 mb",
            raw: h.lapse,
            unit: "°C/km",
            tone: (h.lapse >= 8
              ? "coral"
              : h.lapse >= 7
                ? "peach"
                : h.lapse >= 6.5
                  ? "yellow"
                  : "mint") as Pastel,
            get: (x: Hour) => x.lapse,
            show: (n: number) => n.toFixed(1),
          },
        ]
      : []),
    ...(h.base != null
      ? [
          {
            key: "base",
            label: "Cloud base",
            raw: h.base,
            unit: "ft",
            tone: (h.base < 1000
              ? "peach"
              : h.base < 2000
                ? "yellow"
                : "mint") as Pastel,
            get: (x: Hour) => x.base,
            show: ft,
          },
        ]
      : []),
    ...(h.frz != null
      ? [
          {
            key: "frz",
            label: "Freezing level",
            raw: h.frz,
            unit: "ft",
            tone: (h.frz < 2500
              ? "sky"
              : h.frz < 3500
                ? "lime"
                : "mint") as Pastel,
            get: (x: Hour) => x.frz,
            show: ft,
          },
        ]
      : []),
  ].map((x) => ({ ...x, v: x.show(x.raw) }));
  const list = checks(h);
  const ready = list.filter((x) => x.state === "ready").length;
  // Each day's best shot: its top hour, and what that hour is missing.
  const days = [...new Set(hours.map((x) => x.time.slice(0, 10)))].map((d) => {
    const at = hours.reduce(
      (a, x, j) =>
        x.time.startsWith(d) && (a < 0 || x.swti > hours[a].swti) ? j : a,
      -1,
    );
    const x = hours[at];
    return {
      d,
      at,
      x,
      lv: threatLevel(x.swti),
      gone: checks(x)
        .filter((y) => y.state === "missing")
        .map((y) => y.label.toLowerCase()),
    };
  });
  const night = (time: string) => {
    const day = data.sun?.find((x) => x.date === time.slice(0, 10));
    return day ? time < day.rise || time > day.set : false;
  };
  const agree = (() => {
    const v = data.models.map((m) => m.cape);
    if (v.length < 2) return null;
    const mean = v.reduce((a, b) => a + b, 0) / v.length;
    const spread = (Math.max(...v) - Math.min(...v)) / Math.max(mean, 1);
    return spread < 0.35
      ? { label: "High", tone: "mint" as Pastel }
      : spread < 0.7
        ? { label: "Moderate", tone: "yellow" as Pastel }
        : { label: "Low", tone: "coral" as Pastel };
  })();
  const mMax = Math.max(500, ...data.models.map((m) => m.cape));

  const pickAt = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const j = Math.round(((e.clientX - r.left) / r.width) * (hours.length - 1));
    setPlaying(false);
    setSel(Math.max(0, Math.min(hours.length - 1, j)));
  };

  return (
    <div className={s.wrap} style={{ ["--tone" as string]: tones[lvl.tone] }}>
      <section className={s.hero}>
        <p className="eyebrow">
          <MapPin className="mr-1 inline size-3.5" aria-hidden /> {active.label}{" "}
          · {when(h.time)}
        </p>
        <div className={s.stage}>
          {engine && (
            <StormEngine
              v={engine}
              label={`Storm engine: a column of rising air with ${h.cape} joules of fuel, ${h.shear} knots of shear and ${h.srh} of spin`}
            />
          )}
          <div className={s.gauge}>
            <svg viewBox="0 0 120 120" aria-hidden>
              <circle cx="60" cy="60" r="52" className={s.track} />
              <circle
                cx="60"
                cy="60"
                r="52"
                className={s.arc}
                strokeDasharray={`${(ring * h.swti) / 100} ${ring}`}
              />
            </svg>
            <div className={s.read}>
              <b>
                <CountUp value={h.swti} ms={500} />
              </b>
              <span className={s.unit}>of 100</span>
            </div>
          </div>
          <dl className={s.key}>
            <div>
              <dt>Rising</dt>
              <dd>{capeLevel(h.cape).label}</dd>
            </div>
            <div>
              <dt>Turning</dt>
              <dd>{srhLevel(h.srh).label}</dd>
            </div>
            <div>
              <dt>Leaning</dt>
              <dd>{shearLevel(h.shear).label}</dd>
            </div>
          </dl>
        </div>
        <p className={s.level}>{lvl.level}</p>
        <p className={s.verdict}>{verdict(h, h.swti)}</p>
      </section>

      <section className={s.strip}>
        <div className={s.stripHead}>
          <button
            type="button"
            className={s.play}
            aria-label={playing ? "Pause" : "Play the next 72 hours"}
            onClick={() => {
              if (!playing && i >= hours.length - 1) setSel(0);
              setPlaying(!playing);
            }}
          >
            {playing ? <Pause aria-hidden /> : <Play aria-hidden />}
          </button>
          <p className="eyebrow">Next 72 hours</p>
          <button
            onClick={() => {
              setPlaying(false);
              setSel(peak);
            }}
            className={s.peakBtn}
          >
            Peak {hours[peak].swti} · {when(hours[peak].time)}
          </button>
        </div>
        <svg
          viewBox={`0 0 ${hours.length * 5} 64`}
          preserveAspectRatio="none"
          className={s.bars}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            pickAt(e);
          }}
          onPointerMove={(e) => e.buttons && pickAt(e)}
          role="slider"
          aria-label="Hour"
          aria-valuemin={0}
          aria-valuemax={hours.length - 1}
          aria-valuenow={i}
          aria-valuetext={when(h.time)}
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight")
              setSel(Math.min(hours.length - 1, i + 1));
            if (e.key === "ArrowLeft") setSel(Math.max(0, i - 1));
          }}
        >
          {hours.map((x, j) =>
            night(x.time) ? (
              <rect
                key={`n${j}`}
                x={j * 5}
                y="0"
                width="5.05"
                height="64"
                className={s.night}
              />
            ) : null,
          )}
          {hours.map((x, j) => (
            <rect
              key={j}
              x={j * 5 + 0.6}
              y={62 - Math.max(2, (x.swti / 100) * 60)}
              width="3.8"
              height={Math.max(2, (x.swti / 100) * 60)}
              fill={tones[threatLevel(x.swti).tone]}
              opacity={j === i ? 1 : 0.55}
              rx="1"
            />
          ))}
          <rect x={i * 5} y="0" width="5" height="64" className={s.selBar} />
        </svg>
        <div className={s.ticks}>
          {hours
            .map((x, j) => ({ x, j }))
            .filter(({ x }) => x.time.endsWith("T00:00"))
            .map(({ x, j }) => (
              <span key={j} style={{ left: `${(j / hours.length) * 100}%` }}>
                {new Date(`${x.time}:00`).toLocaleDateString("en-US", {
                  weekday: "short",
                })}
              </span>
            ))}
        </div>
      </section>

      <section className={s.days} aria-label="Each day's best chance">
        {days.map((d) => (
          <button
            key={d.d}
            type="button"
            aria-pressed={
              when(h.time).slice(0, 3) === when(d.x.time).slice(0, 3)
            }
            onClick={() => {
              setPlaying(false);
              setSel(d.at);
            }}
            style={{ ["--c" as string]: tones[d.lv.tone] }}
          >
            <small>
              {new Date(`${d.d}T12:00:00`).toLocaleDateString("en-US", {
                weekday: "short",
              })}
            </small>
            <b>{d.x.swti}</b>
            <span>{d.lv.level}</span>
            <em>
              {new Date(`${d.x.time}:00`).toLocaleTimeString("en-US", {
                hour: "numeric",
              })}
            </em>
          </button>
        ))}
      </section>

      <section className={s.panel}>
        <div className={s.stripHead}>
          <p className="eyebrow">What a storm needs</p>
          <span className={s.count}>{ready} of 5 ready</span>
        </div>
        <ul className={s.checks}>
          {list.map((x) => (
            <li
              key={x.key}
              data-state={x.state}
              style={{ ["--c" as string]: tones[STATE_TONE[x.state]] }}
            >
              <i>
                {x.state === "ready" ? (
                  <Check aria-hidden />
                ) : x.state === "close" ? (
                  <CircleDashed aria-hidden />
                ) : (
                  <Minus aria-hidden />
                )}
              </i>
              <div>
                <b>{x.label}</b>
                <span>{x.say}</span>
              </div>
              <em>
                {x.state === "ready"
                  ? "Ready"
                  : x.state === "close"
                    ? "Close"
                    : "Missing"}
              </em>
            </li>
          ))}
        </ul>
      </section>

      <section className={s.panel}>
        <p className="eyebrow">If a storm forms this hour</p>
        <div className={s.odds}>
          {(
            [
              ["Tornado", h.prob.tornado, t.tornado, "tornado", "rose"],
              ["Large hail", h.prob.hail, t.hail, "hail", "mint"],
              ["Damaging wind", h.prob.wind, t.wind, "wind", "sky"],
            ] as const
          ).map(([k, n, word, key, tone]) => {
            const all = hours.map((x) => x.prob[key]);
            const hi = Math.max(10, ...all);
            const line = all
              .map(
                (y, j) =>
                  `${(j / (all.length - 1)) * 100},${30 - (y / hi) * 27}`,
              )
              .join(" ");
            return (
              <div key={k} style={{ ["--c" as string]: tones[tone] }}>
                <span>{k}</span>
                <b>
                  {Math.round(n)}
                  <small>%</small>
                </b>
                <em>{word === "none" ? "Not a concern" : word}</em>
                <svg
                  viewBox="0 0 100 32"
                  preserveAspectRatio="none"
                  aria-hidden
                >
                  <polygon points={`0,32 ${line} 100,32`} />
                  <polyline points={line} />
                  <line
                    x1={(i / Math.max(1, all.length - 1)) * 100}
                    x2={(i / Math.max(1, all.length - 1)) * 100}
                    y1="0"
                    y2="32"
                  />
                </svg>
              </div>
            );
          })}
        </div>
        <p className={s.muted}>
          Our estimate from this hour&apos;s ingredients, not an official
          chance. The Storm Prediction Center&apos;s outlook is the one to plan
          by.
        </p>
      </section>

      <section className={s.panel}>
        <p className="eyebrow">Every ingredient</p>
        <div className={s.rows}>
          {ingredients.map((c) => {
            const m = onMeter(c.key, c.raw);
            const on = open === c.key;
            const vals = hours
              .map((x) => c.get(x))
              .filter((x): x is number => x != null);
            // The most storm-friendly hour ahead: lowest for these four, highest for the rest.
            const lowIsMore = ["li", "cin", "base", "frz"].includes(c.key);
            const best = lowIsMore ? Math.min(...vals) : Math.max(...vals);
            const bestAt = hours.findIndex((x) => c.get(x) === best);
            return (
              <article
                key={c.key}
                className={s.row}
                data-open={on || undefined}
                style={{ ["--c" as string]: tones[c.tone] }}
              >
                <button
                  type="button"
                  aria-expanded={on}
                  onClick={() => setOpen(on ? null : c.key)}
                >
                  <span>{c.label}</span>
                  <b>
                    {c.v} <small>{c.unit}</small>
                  </b>
                  <em>{m.name}</em>
                  <ChevronDown aria-hidden />
                  <i className={s.meter}>
                    {m.cuts.map((x) => (
                      <u key={x} style={{ left: `${x * 100}%` }} />
                    ))}
                    <span>
                      <s style={{ transform: `translateX(${m.at * 100}%)` }} />
                    </span>
                  </i>
                </button>
                {on && (
                  <div className={s.more}>
                    <p>{GUIDE[c.key].what}</p>
                    <Spark
                      vals={hours
                        .slice(i, i + 24)
                        .map((x) => c.get(x) ?? c.raw)}
                      color={tones[c.tone]}
                    />
                    <p className={s.moreFoot}>
                      <span>Next 24 hours</span>
                      <button
                        type="button"
                        onClick={() => {
                          setPlaying(false);
                          setSel(bestAt);
                        }}
                      >
                        {lowIsMore ? "Lowest" : "Peak"} {c.show(best)} {c.unit}{" "}
                        · {when(hours[bestAt].time)}
                      </button>
                    </p>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </section>

      <section className={s.panel}>
        <p className="eyebrow">Winds from the ground up</p>
        <Hodo winds={h.winds} move={h.move} tones={tones} />
        <p className={s.muted}>
          Each dot is the wind at one height, drawn from the center. A long line
          means strong shear; a curve that bends clockwise is the shape that
          makes storms spin.
        </p>
      </section>

      <section className={s.parts}>
        <p className="eyebrow">What makes up the score</p>
        {t.parts.map((p, j) => (
          <div key={p.key} className={s.part} style={{ ["--i" as string]: j }}>
            <span>{p.label}</span>
            <span className={s.partBar}>
              <i style={{ transform: `scaleX(${p.score / p.max})` }} />
            </span>
            <b>
              {p.score}/{p.max}
            </b>
          </div>
        ))}
      </section>

      <section className={s.terrain}>
        <div className={s.stripHead}>
          <p className="eyebrow">The next 72 hours in 3D</p>
        </div>
        {(() => {
          // Every other hour (36 columns), each ingredient on its own scale.
          const idx = hours.map((_, j) => j).filter((j) => j % 2 === 0);
          const rowsDef: {
            key: keyof Hour;
            label: string;
            color: string;
            v: (h: Hour) => number;
            text: (h: Hour) => string;
          }[] = [
            {
              key: "cape",
              label: "CAPE",
              color: tones.peach,
              v: (h) => h.cape,
              text: (h) => `${Math.round(h.cape).toLocaleString()} J/kg`,
            },
            {
              key: "shear",
              label: "Shear",
              color: tones.sky,
              v: (h) => h.shear,
              text: (h) => `${Math.round(h.shear)} kt`,
            },
            {
              key: "srh",
              label: "SRH",
              color: tones.rose,
              v: (h) => h.srh,
              text: (h) => `${Math.round(h.srh)} m²/s²`,
            },
            {
              key: "stp",
              label: "STP",
              color: tones.lavender,
              v: (h) => h.stp,
              text: (h) => h.stp.toFixed(1),
            },
            {
              key: "li",
              label: "Lift",
              color: tones.mint,
              v: (h) => Math.max(0, -h.li),
              text: (h) => `LI ${h.li.toFixed(1)}`,
            },
            {
              key: "dew",
              label: "Dew",
              color: tones.yellow,
              v: (h) => Math.max(0, h.dew + 10),
              text: (h) => `${Math.round(h.dew)}°C`,
            },
          ];
          return (
            <Terrain3D
              label="Storm ingredients by hour, next 72 hours"
              scale="row"
              height={290}
              rows={rowsDef.map((r) => ({ label: r.label, color: r.color }))}
              cols={idx.map((j, c) => ({
                label: when(hours[j].time),
                tick:
                  c % 6 === 0
                    ? when(hours[j].time).replace(/^\w+ /, "")
                    : undefined,
              }))}
              values={rowsDef.map((r) => idx.map((j) => r.v(hours[j])))}
              start={Math.floor(i / 2)}
              onSelect={(c) => setSel(idx[c])}
              readout={(c) =>
                rowsDef.map((r) => ({
                  label: r.label,
                  text: r.text(hours[idx[c]]),
                  color: r.color,
                }))
              }
            />
          );
        })()}
        <p className={s.terrainNote}>
          Each ingredient is scaled to its own peak, so the tallest columns show
          when each one is strongest. Lift is how unstable the air is (a lower
          lifted index is taller); Dew is how humid it is.
        </p>
      </section>

      <Chart
        hours={hours}
        sel={i}
        onSel={setSel}
        a={{ key: "cape", label: "CAPE", color: tones.peach }}
        b={{ key: "shear", label: "Shear", color: tones.sky }}
      />
      <Chart
        hours={hours}
        sel={i}
        onSel={setSel}
        a={{ key: "srh", label: "SRH", color: tones.rose }}
        b={{ key: "stp", label: "STP", color: tones.lavender }}
      />

      {data.models.length > 0 && (
        <section className={s.models}>
          <div className={s.stripHead}>
            <p className="eyebrow">Model CAPE this hour</p>
            {agree && (
              <span style={{ color: tones[agree.tone] }}>
                {agree.label} agreement
              </span>
            )}
          </div>
          {data.models.map((m, j) => (
            <div
              key={m.name}
              className={s.part}
              style={{ ["--i" as string]: j }}
            >
              <span>{m.name}</span>
              <span className={s.partBar}>
                <i style={{ transform: `scaleX(${m.cape / mMax})` }} />
              </span>
              <b>{Math.round(m.cape).toLocaleString()}</b>
            </div>
          ))}
        </section>
      )}
      <p className={s.muted}>
        Model data from NOAA, ECMWF, DWD and Environment Canada via Open-Meteo.
        The score and STP are simplified, calculated from a handful of heights:
        a guide, not an SPC product.
      </p>
    </div>
  );
}
