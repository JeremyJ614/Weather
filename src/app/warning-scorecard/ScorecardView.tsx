"use client";

import { Wait } from "@/components/ui/Wait";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Map as MaplibreMap, GeoJSONSource } from "maplibre-gl";
import { Crosshair, Info, Medal, Search } from "lucide-react";
import { WeatherMap, type ReadyMap } from "@/features/map/WeatherMap";
import { usePlaces } from "@/features/location/usePlaces";
import { pick, type Colors } from "@/lib/colors/pick";
import { far, lead, pod, span, type Scorecard, type Sum } from "@/lib/cow/core";
import { cowDef, leadKey, LEAD_STEPS } from "@/lib/cow/style";
import s from "./Scorecard.module.css";

type Span = "5" | "all" | `${number}`;
/** Lead time band `i` in minutes, as the key names it. */
const band = (i: number) =>
  i === 0
    ? `<${LEAD_STEPS[0]}`
    : i === 4
      ? `${LEAD_STEPS[3]}+`
      : `${LEAD_STEPS[i - 1]}–${LEAD_STEPS[i]}`;
const pct = (v: number | null) => (v == null ? "–" : `${Math.round(v * 100)}%`);
const min = (v: number | null) => (v == null ? "–" : `${v.toFixed(1)} min`);

export function ScorecardView({ colors }: { colors: Colors }) {
  const c = (k: string) => pick(colors, k, cowDef(k));
  const [d, setD] = useState<Scorecard | null>(null);
  const [err, setErr] = useState("");
  const [sp, setSp] = useState<Span>("5");
  const [sel, setSel] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<"lead" | "pod" | "far">("lead");
  const map = useRef<MaplibreMap | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let on = true;
    fetch("/api/warning-scorecard")
      .then((r) => r.json())
      .then((j) => on && (j.error ? setErr(j.error) : setD(j as Scorecard)))
      .catch(() => on && setErr("The scorecard didn't load. Try again soon."));
    return () => {
      on = false;
    };
  }, []);

  const range = useMemo((): [number, number] => {
    if (!d) return [0, 0];
    // The current year is partial; "last 5" means the last 5 full years.
    const full = Math.min(d.last, new Date().getUTCFullYear() - 1);
    if (sp === "5") return [full - 4, full];
    if (sp === "all") return [d.first, d.last];
    return [+sp, +sp];
  }, [d, sp]);

  const rows = useMemo(() => {
    if (!d) return [];
    return Object.entries(d.offices)
      .map(([wfo, o]) => {
        const t = span(o.years, range[0], range[1]);
        return {
          wfo,
          at: o.at,
          t,
          pod: pod(t),
          far: far(t),
          lead: lead(t),
          small: t[2] < 10,
        };
      })
      .filter((r) => r.t[0] + r.t[2] > 0);
  }, [d, range]);

  const nat = useMemo((): Sum => {
    let t: Sum = [0, 0, 0, 0, 0];
    for (const r of rows)
      t = [
        t[0] + r.t[0],
        t[1] + r.t[1],
        t[2] + r.t[2],
        t[3] + r.t[3],
        t[4] + r.t[4],
      ];
    return t;
  }, [rows]);

  // Office dots on the map.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const fc: GeoJSON.FeatureCollection = {
      type: "FeatureCollection",
      features: rows.map((r) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [r.at[1], r.at[0]] },
        properties: {
          wfo: r.wfo,
          col: c(leadKey(r.lead)),
          r: 5 + Math.min(10, Math.sqrt(r.t[2]) * 0.9),
          small: r.small ? 1 : 0,
        },
      })),
    };
    (m.getSource("cow") as GeoJSONSource | undefined)?.setData(fc);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, ready]);

  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    m.setPaintProperty(
      "cow-ring",
      "circle-stroke-width",
      sel ? ["case", ["==", ["get", "wfo"], sel], 3, 0] : 0,
    );
    const r = rows.find((x) => x.wfo === sel);
    if (r)
      m.easeTo({
        center: [r.at[1], r.at[0]],
        zoom: Math.max(m.getZoom(), 4.2),
        duration: 800,
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel, ready]);

  const onReady = ({ map: any }: ReadyMap) => {
    const m = any as unknown as MaplibreMap;
    map.current = m;
    m.addSource("cow", {
      type: "geojson",
      data: { type: "FeatureCollection", features: [] },
    });
    m.addLayer({
      id: "cow-glow",
      type: "circle",
      source: "cow",
      paint: {
        "circle-radius": ["*", ["get", "r"], 2.1],
        "circle-color": ["get", "col"],
        "circle-opacity": 0.16,
        "circle-blur": 1,
      },
    });
    m.addLayer({
      id: "cow-dot",
      type: "circle",
      source: "cow",
      paint: {
        "circle-radius": ["get", "r"],
        "circle-color": ["get", "col"],
        "circle-opacity": ["case", ["==", ["get", "small"], 1], 0.45, 0.9],
        "circle-stroke-color": "#000",
        "circle-stroke-width": 1,
      },
    });
    m.addLayer({
      id: "cow-ring",
      type: "circle",
      source: "cow",
      paint: {
        "circle-radius": ["+", ["get", "r"], 5],
        "circle-opacity": 0,
        "circle-stroke-color": "#fff",
        "circle-stroke-width": 0,
      },
    });
    m.addLayer({
      id: "cow-label",
      type: "symbol",
      source: "cow",
      minzoom: 4,
      layout: {
        "text-field": ["get", "wfo"],
        "text-size": 11,
        "text-offset": [0, 1.5],
        "text-font": ["Noto Sans Bold"],
      },
      paint: {
        "text-color": "#fff",
        "text-halo-color": "#000",
        "text-halo-width": 1.4,
      },
    });
    m.on("click", "cow-dot", (e) => {
      const w = e.features?.[0]?.properties?.wfo;
      if (typeof w === "string") setSel(w);
    });
    m.on(
      "mouseenter",
      "cow-dot",
      () => (m.getCanvas().style.cursor = "pointer"),
    );
    m.on("mouseleave", "cow-dot", () => (m.getCanvas().style.cursor = ""));
    setReady(true);
  };

  if (err) return <p className={s.note}>{err}</p>;
  if (!d) return <Wait as="map" h={520} />;

  const office = sel ? d.offices[sel] : null;
  const selRow = rows.find((r) => r.wfo === sel);
  const sorted = [...rows]
    .filter((r) => !q || r.wfo.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) =>
      sort === "far"
        ? (a.far ?? 9) - (b.far ?? 9)
        : sort === "pod"
          ? (b.pod ?? -1) - (a.pod ?? -1)
          : (b.lead ?? -1) - (a.lead ?? -1),
    );
  const years = Array.from(
    { length: d.last - d.first + 1 },
    (_, i) => d.last - i,
  );
  const label =
    sp === "5"
      ? `${range[0]} to ${range[1]}`
      : sp === "all"
        ? `${d.first} to ${d.last}`
        : sp;

  return (
    <div className="grid gap-5">
      <section className={s.hero}>
        <Ring label="Tornadoes warned" value={pod(nat)} color={c("cow:pod")} />
        <Ring
          label="Warnings with no tornado"
          value={far(nat)}
          color={c("cow:far")}
        />
        <div
          className={s.leadBig}
          style={{ ["--c" as string]: c(leadKey(lead(nat))) }}
        >
          <b>{lead(nat)?.toFixed(1) ?? "–"}</b>
          <span>minutes of warning on average</span>
        </div>
        <p className={s.heroNote}>
          Across the country, {label}. Every number is a real warning checked
          against real tornado reports.
        </p>
      </section>

      <div className={s.spans} role="radiogroup" aria-label="Years">
        {(["5", "all"] as const).map((v) => (
          <button
            key={v}
            role="radio"
            aria-checked={sp === v}
            className={s.chip}
            data-on={sp === v || undefined}
            onClick={() => setSp(v)}
          >
            {v === "5" ? "Last 5 years" : `All since ${d.first}`}
          </button>
        ))}
        <select
          aria-label="One year"
          className={s.chip}
          value={sp === "5" || sp === "all" ? "" : sp}
          onChange={(e) => e.target.value && setSp(e.target.value as Span)}
        >
          <option value="">One year</option>
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
              {y === new Date().getUTCFullYear() ? " so far" : ""}
            </option>
          ))}
        </select>
      </div>

      <div className={s.mapWrap}>
        <WeatherMap
          center={[-96, 38]}
          zoom={2.9}
          label="Weather Service offices by tornado warning lead time"
          className="h-[54dvh] min-h-80"
          onReady={onReady}
          file="sswx-warning-scorecard"
          when={`Average minutes of warning, ${sp === "all" ? "all years" : sp === "5" ? "last 5 years" : sp}`}
          legend={{
            items: [0, 1, 2, 3, 4].map((i) => [band(i), c(`cow:lead:${i}`)]),
          }}
        />
        <div className={s.legend}>
          {[0, 1, 2, 3, 4].map((i) => (
            <span key={i}>
              <i style={{ background: c(`cow:lead:${i}`) }} />
              {band(i)}
            </span>
          ))}
          <em>min of lead · faded dots have few tornadoes</em>
        </div>
      </div>

      {office && selRow && (
        <section className={s.card} key={sel}>
          <header>
            <h2>{sel}</h2>
            <button
              className={s.x}
              onClick={() => setSel(null)}
              aria-label="Close office"
            >
              ×
            </button>
          </header>
          {selRow.small && (
            <p className={s.small}>
              <Info aria-hidden /> Only {selRow.t[2]} tornado{" "}
              {selRow.t[2] === 1 ? "report" : "reports"} in {label}. Small
              numbers swing a lot, so the all years view is fairer here.
            </p>
          )}
          <div className={s.stats}>
            <Stat
              k="Tornadoes warned"
              v={pct(selRow.pod)}
              sub={`${selRow.t[3]} of ${selRow.t[2]}`}
            />
            <Stat
              k="No tornado"
              v={pct(selRow.far)}
              sub={`${selRow.t[0] - selRow.t[1]} of ${selRow.t[0]} warnings`}
            />
            <Stat
              k="Average lead"
              v={min(selRow.lead)}
              sub="before touchdown"
            />
          </div>
          <Bars
            years={office.years}
            first={d.first}
            last={d.last}
            color={(m) => c(leadKey(m))}
          />
        </section>
      )}

      <County d={d} />

      <section className={s.block}>
        <h2>Every office</h2>
        <div className={s.tools}>
          <label className={s.search}>
            <Search aria-hidden />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Office code, like OUN"
              aria-label="Find an office"
            />
          </label>
          {(["lead", "pod", "far"] as const).map((k) => (
            <button
              key={k}
              className={s.chip}
              data-on={sort === k || undefined}
              onClick={() => setSort(k)}
            >
              {k === "lead"
                ? "Most lead"
                : k === "pod"
                  ? "Most warned"
                  : "Fewest misses"}
            </button>
          ))}
        </div>
        <ol className={s.table}>
          {sorted.slice(0, q ? 40 : 25).map((r, i) => (
            <li key={r.wfo} style={{ ["--i" as string]: i }}>
              <button
                onClick={() => setSel(r.wfo)}
                data-on={sel === r.wfo || undefined}
              >
                <span className={s.rank}>{i + 1}</span>
                <b>{r.wfo}</b>
                <span className={s.bar}>
                  <i
                    style={{
                      width: `${Math.min(100, ((r.lead ?? 0) / 30) * 100)}%`,
                      background: c(leadKey(r.lead)),
                    }}
                  />
                </span>
                <span>{min(r.lead)}</span>
                <span className={s.dim}>{pct(r.pod)} warned</span>
                {r.small && <span className={s.dim}>few</span>}
              </button>
            </li>
          ))}
        </ol>
      </section>

      <Trend d={d} c={c} />

      {d.saves.length > 0 && (
        <section className={s.block}>
          <h2>
            <Medal aria-hidden /> Biggest saves
          </h2>
          <p className={s.note}>
            The longest warnings before a tornado touched down. Every extra
            minute is time to reach a safe room.
          </p>
          <ul className={s.saves}>
            {d.saves.map((v, i) => (
              <li key={`${v.date}${v.wfo}`} style={{ ["--i" as string]: i }}>
                <b>{Math.round(v.lead)} min</b>
                <span>
                  {v.city ? `${v.city}, ` : ""}
                  {v.state}
                </span>
                <span className={s.dim}>
                  {new Date(`${v.date}T12:00Z`).toLocaleDateString(undefined, {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  })}{" "}
                  · {v.wfo}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className={s.block}>
        <h2>What the numbers mean</h2>
        <dl className={s.guide}>
          <dt>Tornadoes warned</dt>
          <dd>
            Out of every tornado reported, how many were already inside a
            warning. Forecasters call this the probability of detection.
          </dd>
          <dt>Warnings with no tornado</dt>
          <dd>
            Out of every warning, how many ended without a tornado report. Some
            storms do produce a brief tornado nobody sees, so this is never a
            perfect count.
          </dd>
          <dt>Lead time</dt>
          <dd>
            Minutes between the warning and the tornado, counted only for
            tornadoes that were warned.
          </dd>
        </dl>
        <p className={s.note}>
          These numbers grade a very hard job. Warnings are issued in seconds
          from radar that can&apos;t see every tornado, and offices that cover
          quiet areas have only a few storms a year, so one tough day can move
          their numbers a lot. Use this to understand warnings, not to rank the
          people who issue them. Source: Iowa Environmental Mesonet Cow, built
          from NWS warnings and storm reports. Refreshed monthly.
        </p>
      </section>
    </div>
  );
}

function Ring({
  label,
  value,
  color,
}: {
  label: string;
  value: number | null;
  color: string;
}) {
  const v = value ?? 0;
  return (
    <div className={s.ring} style={{ ["--c" as string]: color }}>
      <svg viewBox="0 0 100 100" aria-hidden>
        <circle cx="50" cy="50" r="42" className={s.track} />
        <circle
          cx="50"
          cy="50"
          r="42"
          className={s.arc}
          pathLength={100}
          style={{ strokeDasharray: `${v * 100} 100` }}
        />
      </svg>
      <b>{pct(value)}</b>
      <span>{label}</span>
    </div>
  );
}

function Stat({ k, v, sub }: { k: string; v: string; sub: string }) {
  return (
    <div className={s.stat}>
      <span>{k}</span>
      <b>{v}</b>
      <em>{sub}</em>
    </div>
  );
}

function Bars({
  years,
  first,
  last,
  color,
}: {
  years: Record<number, Sum>;
  first: number;
  last: number;
  color: (m: number | null) => string;
}) {
  const ys = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  const leads = ys.map((y) => (years[y] ? lead(years[y]) : null));
  const top = Math.max(20, ...leads.map((v) => v ?? 0));
  return (
    <div className={s.bars} aria-label="Average lead time by year">
      {ys.map((y, i) => (
        <span
          key={y}
          title={`${y}: ${min(leads[i])}`}
          style={{ ["--i" as string]: i }}
        >
          <i
            style={{
              height: `${((leads[i] ?? 0) / top) * 100}%`,
              background: color(leads[i]),
            }}
          />
          {(y % 4 === 0 || i === ys.length - 1) && (
            <em>{`'${String(y).slice(2)}`}</em>
          )}
        </span>
      ))}
    </div>
  );
}

function County({ d }: { d: Scorecard }) {
  const { active } = usePlaces();
  const keys = useMemo(() => Object.keys(d.counties), [d]);
  const states = useMemo(
    () => [...new Set(keys.map((k) => k.split("|")[1]))].filter(Boolean).sort(),
    [keys],
  );
  const near = useMemo(() => {
    if (!active) return null;
    let best: string | null = null;
    let bd = Infinity;
    for (const [k, v] of Object.entries(d.counties)) {
      const dd =
        (v[3] - active.lat) ** 2 +
        ((v[4] - active.lon) * Math.cos((active.lat * Math.PI) / 180)) ** 2;
      if (dd < bd) {
        bd = dd;
        best = k;
      }
    }
    return bd < 0.5 ? best : null;
  }, [active, d]);
  const [pickd, setPickd] = useState<string | null>(null);
  const key = pickd ?? near;
  const [st, setSt] = useState<string>("");
  const state = st || key?.split("|")[1] || "";
  const inState = keys.filter((k) => k.endsWith(`|${state}`)).sort();
  const v = key ? d.counties[key] : null;
  return (
    <section className={s.block}>
      <h2>
        <Crosshair aria-hidden /> Your county
      </h2>
      <div className={s.tools}>
        <select
          className={s.chip}
          aria-label="State"
          value={state}
          onChange={(e) => {
            setSt(e.target.value);
            setPickd(null);
          }}
        >
          <option value="">State</option>
          {states.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <select
          className={s.chip}
          aria-label="County"
          value={key && key.endsWith(`|${state}`) ? key : ""}
          onChange={(e) => setPickd(e.target.value || null)}
        >
          <option value="">County</option>
          {inState.map((k) => (
            <option key={k} value={k}>
              {k.split("|")[0]}
            </option>
          ))}
        </select>
      </div>
      {v && key && (!st || key.endsWith(`|${st}`)) ? (
        <div className={s.countyCard} key={key}>
          <b className={s.countyName}>
            {key.split("|")[0]}, {key.split("|")[1]}
          </b>
          <div className={s.stats}>
            <Stat k="Tornadoes since 2008" v={String(v[0])} sub="reported" />
            <Stat
              k="Warned first"
              v={pct(v[0] ? v[1] / v[0] : null)}
              sub={`${v[1]} of ${v[0]}`}
            />
            <Stat
              k="Average lead"
              v={v[1] ? `${v[2]} min` : "–"}
              sub="when warned"
            />
          </div>
          {v[0] < 5 && (
            <p className={s.small}>
              Only a few tornadoes here, so these numbers can swing a lot.
            </p>
          )}
        </div>
      ) : (
        <p className={s.note}>
          {active
            ? "No tornado reports near your saved place since 2008. Pick another county above."
            : "Pick a state and county, or save a place to see yours here."}
        </p>
      )}
    </section>
  );
}

function Trend({ d, c }: { d: Scorecard; c: (k: string) => string }) {
  const pts = d.trend.filter((t) => t.s[2] > 0);
  if (pts.length < 2) return null;
  const W = 320;
  const H = 120;
  const x = (i: number) => 8 + (i / (pts.length - 1)) * (W - 16);
  const line = (f: (s: Sum) => number | null, top: number) =>
    pts
      .map(
        (p, i) =>
          `${i ? "L" : "M"}${x(i).toFixed(1)},${(H - 10 - ((f(p.s) ?? 0) / top) * (H - 24)).toFixed(1)}`,
      )
      .join("");
  const leadTop = Math.max(20, ...pts.map((p) => lead(p.s) ?? 0));
  const a = pts[0];
  const b = pts.at(-1)!;
  const diff = (lead(b.s) ?? 0) - (lead(a.s) ?? 0);
  return (
    <section className={s.block}>
      <h2>Since {a.year}</h2>
      <p className={s.note}>
        Average lead time went from {min(lead(a.s))} in {a.year} to{" "}
        {min(lead(b.s))} in {b.year}
        {b.year === new Date().getUTCFullYear() ? " so far" : ""} (
        {diff >= 0 ? "up" : "down"} {Math.abs(diff).toFixed(1)} min). Warnings
        have also grown tighter, which trades a little lead time for fewer false
        alarms.
      </p>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className={s.trend}
        role="img"
        aria-label="POD, FAR and lead time by year"
      >
        <path
          d={line(pod, 1)}
          className={s.tline}
          style={{ stroke: c("cow:pod") }}
          pathLength={1}
        />
        <path
          d={line(far, 1)}
          className={s.tline}
          style={{ stroke: c("cow:far"), animationDelay: "0.25s" }}
          pathLength={1}
        />
        <path
          d={line(lead, leadTop)}
          className={s.tline}
          style={{
            stroke: c("cow:leadline"),
            animationDelay: "0.5s",
            strokeWidth: 3,
          }}
          pathLength={1}
        />
        <text x={8} y={H - 1}>
          {a.year}
        </text>
        <text x={W - 8} y={H - 1} textAnchor="end">
          {b.year}
        </text>
      </svg>
      <div className={s.legend2}>
        <span>
          <i style={{ background: c("cow:pod") }} />
          Warned
        </span>
        <span>
          <i style={{ background: c("cow:far") }} />
          No tornado
        </span>
        <span>
          <i style={{ background: c("cow:leadline") }} />
          Lead time
        </span>
      </div>
    </section>
  );
}
