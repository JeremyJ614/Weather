import type { CSSProperties, ReactNode } from "react";
import nation from "@/lib/map/data/usNationAlbers.json";
import states from "@/lib/map/data/usStatesAlbers.json";
import { MAP_H, MAP_W, project } from "@/lib/map/usAlbers";
import {
  OUTCOMES,
  letterColor,
  type DayGrade,
  type TargetResult,
} from "@/lib/chase/grading";
import { Meter } from "@/components/admin/Dash";
import s from "./Grades.module.css";

/** Static SVG and CSS charts for Outlook accuracy. No client JavaScript. */
const css = (v: Record<string, string | number>) => v as CSSProperties;

export function LetterChip({ letter }: { letter: string }) {
  return (
    <b className={s.chip} style={css({ "--c": letterColor(letter) })}>
      {letter}
    </b>
  );
}

/** The grade as a ring: filled to the score, the letter in the middle. */
export function Ring({
  value,
  letter,
  caption,
}: {
  value: number | null;
  letter: string;
  caption: string;
}) {
  const R = 52;
  const C = 2 * Math.PI * R;
  const f = Math.max(0, Math.min(1, (value ?? 0) / 100));
  const col = letterColor(letter);
  return (
    <svg
      viewBox="0 0 150 150"
      className={s.ring}
      role="img"
      aria-label={`${caption}: ${letter}, ${value ?? "no"} out of 100`}
    >
      <circle
        cx="75"
        cy="75"
        r={R}
        fill="none"
        stroke="rgb(255 255 255 / 0.07)"
        strokeWidth="13"
      />
      <circle
        cx="75"
        cy="75"
        r={R}
        fill="none"
        stroke={col}
        strokeWidth="13"
        strokeLinecap="round"
        strokeDasharray={`${f * C} ${C}`}
        transform="rotate(-90 75 75)"
        style={{ filter: `drop-shadow(0 0 6px ${col})` }}
      />
      <text x="75" y="82" className={s.ringBig} style={{ fill: col }}>
        {letter}
      </text>
      <text x="75" y="102" className={s.ringSmall}>
        {value == null ? "—" : `${Math.round(value)} / 100`}
      </text>
    </svg>
  );
}

/** Grouped vertical columns; a value above each, a label below. */
export function Columns({
  cols,
  max,
  fmt = (v) => `${v}`,
  h = 130,
  mark,
}: {
  cols: {
    label: string;
    sub?: string;
    bars: { v: number | null; color: string; title?: string }[];
  }[];
  max?: number;
  fmt?: (v: number) => string;
  h?: number;
  /** Indexes of columns to shade. */
  mark?: number[];
}) {
  const top =
    max ?? Math.max(1, ...cols.flatMap((c) => c.bars.map((b) => b.v ?? 0)));
  return (
    <div>
      <div className={s.cols} style={css({ "--h": `${h}px` })}>
        {cols.map((c, i) => (
          <div
            key={c.label + i}
            className={`${s.col} ${mark?.includes(i) ? s.hl : ""}`}
          >
            {c.bars.map((b, j) => (
              <div
                key={j}
                className={`${s.b} ${!b.v ? s.zero : ""}`}
                style={css({
                  "--f": b.v == null ? 0 : Math.min(1, b.v / top),
                  "--c": b.color,
                })}
                title={
                  b.title ?? `${c.label}: ${b.v == null ? "n/a" : fmt(b.v)}`
                }
              >
                {b.v != null && cols.length <= 10 && <i>{fmt(b.v)}</i>}
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className={s.labels}>
        {cols.map((c, i) => (
          <span key={c.label + i}>
            {c.label}
            {c.sub && <em>{c.sub}</em>}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Said against happened: each bin one dot, sized by how many days it holds. */
export function Calibration({
  points,
  xLabel,
  yLabel,
}: {
  points: { x: number | null; y: number | null; n: number }[];
  xLabel: string;
  yLabel: string;
}) {
  const S = 220;
  const P = 30;
  const X = (v: number) => P + (v / 100) * (S - P - 8);
  const Y = (v: number) => S - P - (v / 100) * (S - P - 8);
  const maxN = Math.max(1, ...points.map((p) => p.n));
  return (
    <svg
      viewBox={`0 0 ${S} ${S}`}
      className={s.plot}
      role="img"
      aria-label={`${yLabel} against ${xLabel}`}
    >
      {[0, 25, 50, 75, 100].map((t) => (
        <g key={t}>
          <line
            className={s.ax}
            x1={X(0)}
            x2={X(100)}
            y1={Y(t)}
            y2={Y(t)}
            opacity=".4"
          />
          <text x={P - 5} y={Y(t) + 3} textAnchor="end">
            {t}
          </text>
          <text x={X(t)} y={S - P + 12} textAnchor="middle">
            {t}
          </text>
        </g>
      ))}
      <line className={s.diag} x1={X(0)} y1={Y(0)} x2={X(100)} y2={Y(100)} />
      <polyline
        fill="none"
        stroke="var(--accent)"
        strokeWidth="1.5"
        opacity=".7"
        points={points
          .filter((p) => p.x != null && p.y != null && p.n)
          .map((p) => `${X(p.x!)},${Y(p.y!)}`)
          .join(" ")}
      />
      {points
        .filter((p) => p.x != null && p.y != null && p.n)
        .map((p, i) => (
          <circle
            key={i}
            cx={X(p.x!)}
            cy={Y(p.y!)}
            r={4 + 8 * Math.sqrt(p.n / maxN)}
            fill="var(--accent)"
            fillOpacity=".55"
            stroke="var(--accent)"
          >
            <title>{`${xLabel} ${p.x}%, ${yLabel} ${p.y}% (${p.n} targets)`}</title>
          </circle>
        ))}
      <text x={(X(0) + X(100)) / 2} y={S - 4} textAnchor="middle">
        {xLabel} (%)
      </text>
      <text
        x="9"
        y={(Y(0) + Y(100)) / 2}
        textAnchor="middle"
        transform={`rotate(-90 9 ${(Y(0) + Y(100)) / 2})`}
      >
        {yLabel} (%)
      </text>
    </svg>
  );
}

/** Hail we named against the largest reported within 50 miles. */
export function HailScatter({
  points,
}: {
  points: { pred: number; actual: number }[];
}) {
  const S = 220;
  const P = 30;
  const MAX = 4.5;
  const X = (v: number) => P + (Math.min(v, MAX) / MAX) * (S - P - 8);
  const Y = (v: number) => S - P - (Math.min(v, MAX) / MAX) * (S - P - 8);
  const cell = new Map<string, number>();
  for (const p of points) {
    const k = `${Math.round(p.pred * 4) / 4}|${Math.round(p.actual * 4) / 4}`;
    cell.set(k, (cell.get(k) ?? 0) + 1);
  }
  const maxN = Math.max(1, ...cell.values());
  return (
    <svg
      viewBox={`0 0 ${S} ${S}`}
      className={s.plot}
      role="img"
      aria-label="Predicted hail size against reported hail size"
    >
      <polygon
        fill="var(--accent)"
        opacity=".09"
        points={`${X(0)},${Y(0.75)} ${X(MAX - 0.75)},${Y(MAX)} ${X(MAX)},${Y(MAX)} ${X(MAX)},${Y(MAX - 0.75)} ${X(0.75)},${Y(0)} ${X(0)},${Y(0)}`}
      />
      {[0, 1, 2, 3, 4].map((t) => (
        <g key={t}>
          <line
            className={s.ax}
            x1={X(0)}
            x2={X(MAX)}
            y1={Y(t)}
            y2={Y(t)}
            opacity=".35"
          />
          <text x={P - 5} y={Y(t) + 3} textAnchor="end">
            {t}
          </text>
          <text x={X(t)} y={S - P + 12} textAnchor="middle">
            {t}
          </text>
        </g>
      ))}
      <line className={s.diag} x1={X(0)} y1={Y(0)} x2={X(MAX)} y2={Y(MAX)} />
      {[...cell].map(([k, n]) => {
        const [a, b] = k.split("|").map(Number);
        return (
          <circle
            key={k}
            cx={X(a)}
            cy={Y(b)}
            r={3 + 7 * Math.sqrt(n / maxN)}
            fill="#e8bb4d"
            fillOpacity=".55"
            stroke="#e8bb4d"
          >
            <title>{`Said ${a}" , reported ${b}" (${n} targets)`}</title>
          </circle>
        );
      })}
      <text x={(X(0) + X(MAX)) / 2} y={S - 4} textAnchor="middle">
        Predicted max hail (in)
      </text>
      <text
        x="9"
        y={(Y(0) + Y(MAX)) / 2}
        textAnchor="middle"
        transform={`rotate(-90 9 ${(Y(0) + Y(MAX)) / 2})`}
      >
        Reported (in)
      </text>
    </svg>
  );
}

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/** The year as twelve small calendars, each day coloured by its letter; tap a day to open it. */
export function SeasonGrid({
  year,
  days,
  selected,
  href,
}: {
  year: number;
  days: Map<
    string,
    { letter: string; grade: number; quiet: boolean; tag: string }
  >;
  selected?: string;
  href: (day: string) => string;
}) {
  const cell = 14;
  const gap = 2;
  return (
    <div className={s.months}>
      {MONTHS.map((name, m) => {
        const first = new Date(Date.UTC(year, m, 1));
        const len = new Date(Date.UTC(year, m + 1, 0)).getUTCDate();
        const off = first.getUTCDay();
        const rows = Math.ceil((off + len) / 7);
        return (
          <div key={name} className={s.month}>
            <small>{name}</small>
            <svg
              viewBox={`0 0 ${7 * (cell + gap)} ${rows * (cell + gap)}`}
              role="group"
              aria-label={`${name} ${year}`}
            >
              {Array.from({ length: len }, (_, i) => {
                const d = `${year}-${String(m + 1).padStart(2, "0")}-${String(i + 1).padStart(2, "0")}`;
                const g = days.get(d);
                const k = off + i;
                const x = (k % 7) * (cell + gap);
                const y = Math.floor(k / 7) * (cell + gap);
                const rect = (
                  <rect
                    className={`${s.cell} ${selected === d ? s.sel : ""}`}
                    x={x}
                    y={y}
                    width={cell}
                    height={cell}
                    rx="3.5"
                    fill={g ? letterColor(g.letter) : "rgb(255 255 255 / 0.07)"}
                    opacity={g ? (g.quiet ? 0.5 : 1) : 0.5}
                  >
                    <title>
                      {g
                        ? `${d}: ${g.letter} (${g.grade}) · ${g.tag}${g.quiet ? " · quiet day" : ""}`
                        : `${d}: not graded`}
                    </title>
                  </rect>
                );
                return g ? (
                  <a key={d} href={href(d)} aria-label={`${d} ${g.letter}`}>
                    {rect}
                  </a>
                ) : (
                  <g key={d}>{rect}</g>
                );
              })}
            </svg>
          </div>
        );
      })}
    </div>
  );
}

/** The day on a map: target circles, the country's biggest clusters and every big report. */
export function DayMap({ g }: { g: DayGrade }) {
  const pts: { x: number; y: number }[] = [];
  const at = (lat: number, lon: number) => {
    const p = project(lon, lat);
    pts.push(p);
    return p;
  };
  const kmPx = (lat: number, lon: number, mi: number) => {
    const a = project(lon, lat);
    const b = project(lon, lat + mi / 69);
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  const tg = g.targets.map((t) => ({ t, p: at(t.lat, t.lon) }));
  const hs = g.nation.hotspots
    .slice(0, 3)
    .map((h) => ({ h, p: at(h.lat, h.lon) }));
  const dots = g.dots.map((d) => ({ d, p: at(d[0], d[1]) }));
  // Zoom to what matters: both targets, the top clusters and the tornadoes, with some air.
  const focus = [
    ...tg.map((x) => x.p),
    ...hs.map((x) => x.p),
    ...dots.filter((x) => x.d[2] === "t").map((x) => x.p),
  ];
  const xs = focus.map((p) => p.x);
  const ys = focus.map((p) => p.y);
  const w0 = Math.max(...xs) - Math.min(...xs);
  const h0 = Math.max(...ys) - Math.min(...ys);
  const W = Math.min(
    MAP_W,
    Math.max(300, w0 * 1.35, (h0 * 1.35 * MAP_W) / MAP_H),
  );
  const H = (W * MAP_H) / MAP_W;
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const vx = Math.max(0, Math.min(MAP_W - W, cx - W / 2));
  const vy = Math.max(0, Math.min(MAP_H - H, cy - H / 2));
  // Marker sizes are in screen pixels: the picture is about 380 px wide whatever the zoom.
  const k = W / 380;
  return (
    <svg
      viewBox={`${vx} ${vy} ${W} ${H}`}
      className={s.map}
      role="img"
      aria-label={`Map of ${g.day}: the two chase targets, the day's biggest severe-weather clusters and the largest reports`}
    >
      {(states as { states: { name: string; d: string }[] }).states.map(
        (st) => (
          <path
            key={st.name}
            d={st.d}
            className={s.st}
            vectorEffect="non-scaling-stroke"
          />
        ),
      )}
      <path
        d={(nation as { nation: string }).nation}
        className={s.nat}
        vectorEffect="non-scaling-stroke"
      />
      {hs.map(({ h, p }, i) => (
        <g key={i}>
          <circle
            cx={p.x}
            cy={p.y}
            r={kmPx(h.lat, h.lon, 50)}
            fill="none"
            stroke="#f8fafc"
            strokeDasharray="5 4"
            strokeWidth="1.4"
            opacity=".75"
            vectorEffect="non-scaling-stroke"
          >
            <title>{`Country cluster #${i + 1}: ${h.place || "unnamed"} (${h.score} points)`}</title>
          </circle>
          <text
            x={p.x}
            y={p.y - kmPx(h.lat, h.lon, 50) - 4 * k}
            textAnchor="middle"
            fontSize={11 * k}
            fill="#f8fafc"
            fontWeight="700"
          >
            {`#${i + 1}`}
          </text>
        </g>
      ))}
      {dots.map(({ d, p }, i) =>
        d[2] === "t" ? (
          <path
            key={i}
            d={`M${p.x} ${p.y - 6 * k}L${p.x + 5.5 * k} ${p.y + 4 * k}L${p.x - 5.5 * k} ${p.y + 4 * k}Z`}
            fill="#ef4444"
            stroke="#fff"
            strokeWidth=".8"
            vectorEffect="non-scaling-stroke"
          />
        ) : (
          <circle
            key={i}
            cx={p.x}
            cy={p.y}
            r={(d[2] === "h" ? 2.6 + Math.min(d[3], 4) * 0.7 : 2.4) * k}
            fill={d[2] === "h" ? "#e8bb4d" : "#c084fc"}
            fillOpacity=".8"
            stroke="#0b0f1a"
            strokeWidth=".6"
            vectorEffect="non-scaling-stroke"
          />
        ),
      )}
      {tg.map(({ t, p }) => (
        <g key={t.rank}>
          <circle
            cx={p.x}
            cy={p.y}
            r={kmPx(t.lat, t.lon, 50)}
            fill="var(--accent)"
            fillOpacity=".08"
            stroke="var(--accent)"
            strokeWidth="1.8"
            vectorEffect="non-scaling-stroke"
          >
            <title>{`Target ${t.rank}: ${t.place} (50 mi)`}</title>
          </circle>
          <circle
            cx={p.x}
            cy={p.y}
            r={9 * k}
            fill="var(--accent)"
            stroke="#0b0f1a"
            strokeWidth="1.5"
            vectorEffect="non-scaling-stroke"
          />
          <text
            x={p.x}
            y={p.y + 3.8 * k}
            textAnchor="middle"
            fontSize={11 * k}
            fontWeight="800"
            fill="#0b0f1a"
          >
            {t.rank}
          </text>
        </g>
      ))}
    </svg>
  );
}

/** Reports near a target at each distance, as a small table. */
export function Within({ t }: { t: TargetResult }) {
  const rows: [string, TargetResult["r25"]][] = [
    ["25 mi", t.r25],
    ["50 mi", t.r50],
    ["100 mi", t.r100],
  ];
  return (
    <table>
      <thead>
        <tr>
          <th>Within</th>
          <th>Tor</th>
          <th>Hail</th>
          <th>Wind</th>
          <th>Severe</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([l, c]) => (
          <tr key={l}>
            <td>{l}</td>
            <td>{c.tor}</td>
            <td>
              {c.hail ? `${c.hail}${c.maxHail ? ` (${c.maxHail}")` : ""}` : 0}
            </td>
            <td>
              {c.wind
                ? `${c.wind}${c.maxWind ? ` (${Math.round(c.maxWind)})` : ""}`
                : 0}
            </td>
            <td>
              <b>{c.severe}</b>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function OutcomeDot({ o }: { o: TargetResult["outcome"] }) {
  const x = OUTCOMES.find((v) => v.id === o)!;
  return (
    <span className={s.dots} title={x.label}>
      <i style={css({ "--c": x.color })} />
    </span>
  );
}

export const Pill = ({
  href,
  on,
  children,
}: {
  href: string;
  on: boolean;
  children: ReactNode;
}) => (
  <a href={href} className={s.pill} aria-current={on}>
    {children}
  </a>
);

/** Labelled meters with the full name above and the detail below, so long names never clip. */
export function Meters({
  rows,
}: {
  rows: {
    label: string;
    right?: ReactNode;
    f: number;
    color: string;
    note?: ReactNode;
  }[];
}) {
  return (
    <div className={s.subjects}>
      {rows.map((r) => (
        <div key={r.label} className={s.subj}>
          <span>{r.label}</span>
          <b>{r.right}</b>
          <Meter f={r.f} color={r.color} />
          {r.note && <small>{r.note}</small>}
        </div>
      ))}
    </div>
  );
}
