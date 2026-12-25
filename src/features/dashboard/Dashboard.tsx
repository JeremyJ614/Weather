"use client";

import { Wait } from "@/components/ui/Wait";
import dynamic from "next/dynamic";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  ArrowDown,
  ArrowUp,
  GripVertical,
  CloudLightning,
  CalendarDays,
  ChartSpline,
  ChevronDown,
  Clock,
  CloudSun,
  Droplets,
  Eye,
  EyeOff,
  Flower2,
  Gauge as GaugeIcon,
  Leaf,
  MapPin,
  Moon,
  Orbit,
  Settings2,
  SunMedium,
  Sunrise,
  Thermometer,
  Waves,
  Wind,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { LocationSheet } from "@/features/location/LazyLocationSheet";
import { useDesigns } from "@/features/designs/Designs";
import { usePlaces } from "@/features/location/usePlaces";
import { designIn, type DesignId } from "@/lib/designStarts";
import { useUnits } from "@/features/units/store";
import {
  convertText,
  degree,
  fmtTemp,
  fmtWind,
  temp as tempIn,
} from "@/lib/units";
import { weatherAt } from "@/lib/weather/here";
import { moonPhase, sunTimes } from "@/lib/weather/astro";
import { SPC_NAMES, uvLabel } from "@/lib/weather/conditions-math";
import type { Conditions } from "@/lib/weather/conditions";
import type { WeatherBundle } from "@/lib/weather/types";
import type { AirReport } from "@/lib/air/air";
import { aqiBand } from "@/lib/air/scales";

// The hourly chart arrives with the forecast, so it loads alongside it (keeps the page light).
const HourlyChart = dynamic(
  () => import("./HourlyChart").then((m) => m.HourlyChart),
  { loading: () => <Wait as="chart" h={224} /> },
);
// So does the week, which waits for the same forecast.
const WeekRanges = dynamic(
  () => import("./widgets/WeekRanges").then((m) => m.WeekRanges),
  { loading: () => <Wait as="list" h={292} /> },
);
// The dial and the wind table (upgrade 10.3) bring their own drawing code, so they come on their own.
const StormDial = dynamic(
  () => import("@/features/living/dial/StormDial").then((m) => m.StormDial),
  { ssr: false, loading: () => <Wait as="plate" h={440} /> },
);
const WindTable = dynamic(
  () => import("@/features/living/table/WindTable").then((m) => m.WindTable),
  { ssr: false, loading: () => <Wait as="map" h={380} /> },
);
// The ensemble chart loads only when its widget is on the dashboard.
const Plume = dynamic(
  () => import("@/features/forecast/Plume").then((m) => m.Plume),
  {
    ssr: false,
    loading: () => <p className="text-sm text-muted">Loading 82 forecasts…</p>,
  },
);
import { CountUp } from "./widgets/CountUp";
import { SpcOrGauge } from "@/components/fx/SpcOrGauge";
import { Gauge } from "./widgets/Gauge";
import { Scene } from "./widgets/Scene";
import { Comfort, Compass, MoonDisc, SunArc, Thermo } from "./widgets/Visuals";
import s from "./Dashboard.module.css";
import {
  DEFAULT_BOARDS,
  WIDGETS,
  move,
  readBoards,
  reorder,
  stormy,
  subscribeBoards,
  toggle,
  writeBoards,
  type Boards,
  type Layout,
  type Mode,
  type WidgetId,
} from "./layout";
import { savePrefs } from "@/features/account/PrefsSync";
import { catColors } from "@/lib/colors/spc";
import { useOwnColors } from "@/lib/colors/useOwnColors";
import { useViewer } from "@/features/account/useViewer";

type Data = {
  key: string;
  weather?: WeatherBundle;
  cond?: Conditions;
  air?: AirReport;
  error?: string;
};
const dash = "–";
const SPC_LEVELS = ["TSTM", "MRGL", "SLGT", "ENH", "MDT", "HIGH"];

/** Each widget's icon and the light it glows with. */
const LOOK: Record<WidgetId, { icon: LucideIcon; tint: string }> = {
  now: { icon: CloudSun, tint: "var(--accent)" },
  dial: { icon: Orbit, tint: "var(--metal)" },
  hourly: { icon: Clock, tint: "var(--accent)" },
  week: { icon: CalendarDays, tint: "#5ac8fa" },
  plume: { icon: ChartSpline, tint: "#f5c86b" },
  spc: { icon: Zap, tint: "#ffcc00" },
  uv: { icon: SunMedium, tint: "#af52de" },
  sun: { icon: Sunrise, tint: "#ff9f43" },
  moon: { icon: Moon, tint: "#b9c6ff" },
  wind: { icon: Wind, tint: "#5ac8fa" },
  table: { icon: Waves, tint: "#5fe3c0" },
  pressure: { icon: GaugeIcon, tint: "#8b9cff" },
  feels: { icon: Thermometer, tint: "#ff7a45" },
  dew: { icon: Droplets, tint: "#3ea6ff" },
  aqi: { icon: Leaf, tint: "#4cd964" },
  pollen: { icon: Flower2, tint: "#e879f9" },
};
const WIDE: WidgetId[] = ["now", "dial", "table", "hourly", "week", "plume"];
/** Pieces the owner can switch off in Admin → Designs. */
const SWITCH: Partial<Record<WidgetId, DesignId>> = {
  dial: "storm-dial",
  table: "wind-table",
};

/**
 * Tap a widget: its outline lights up in a turning ring of every color and an inner bloom,
 * then fades (owner's list #41, from the "sharp glowing card" pen, tap only, no idle
 * animation). Web Animations on transform and opacity; Reduce Motion keeps a still flash.
 */
function flash(e: React.PointerEvent<HTMLUListElement>) {
  const tile = (e.target as HTMLElement).closest("li");
  if (!tile || !e.currentTarget.contains(tile)) return;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const low = document.documentElement.dataset.tier === "low";
  for (const [sel, peak] of [
    [":scope > [data-tapflash] > i", 1],
    [":scope [data-tapbloom] > i", low ? 0 : 0.9],
  ] as const) {
    const el = tile.querySelector<HTMLElement>(sel);
    if (!el || !peak) continue;
    el.getAnimations().forEach((a) => a.cancel());
    el.animate(
      still
        ? [{ opacity: 0 }, { opacity: peak, offset: 0.2 }, { opacity: 0 }]
        : [
            { opacity: 0, transform: "rotate(0deg) scale(1)" },
            { opacity: peak, offset: 0.12 },
            { opacity: peak * 0.85, offset: 0.6 },
            { opacity: 0, transform: "rotate(320deg) scale(1.04)" },
          ],
      {
        duration: still ? 500 : 1100,
        easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
      },
    );
  }
}

export function Dashboard() {
  const own = useOwnColors();
  const { active } = usePlaces();
  const u = useUnits();
  const boards = useSyncExternalStore(
    subscribeBoards,
    readBoards,
    () => DEFAULT_BOARDS,
  );
  const viewer = useViewer();
  const signedIn = viewer.signedIn && !viewer.pending;
  const sync = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // Which board is showing: the member's pick, or by SPC risk when on Auto.
  const [spcNow, setSpcNow] = useState<string | null>(null);
  const board: "normal" | "storm" =
    boards.mode === "auto"
      ? stormy(spcNow)
        ? "storm"
        : "normal"
      : boards.mode;
  const layout = boards[board];
  const saveBoards = (b: Boards) => {
    writeBoards(b);
    clearTimeout(sync.current);
    sync.current = setTimeout(
      () => void savePrefs({ dashboard: b }, signedIn),
      1200,
    );
  };
  const writeLayout = (l: Layout) => saveBoards({ ...boards, [board]: l });
  const setMode = (m: Mode) => saveBoards({ ...boards, mode: m });
  // The finger moves the tile itself; the page only redraws when it passes over a new spot.
  const [drag, setDrag] = useState<{ id: WidgetId; to: number } | null>(null);
  const wall = useRef<HTMLUListElement>(null);
  const [editing, setEditing] = useState(false);
  const designs = useDesigns();
  const [sheet, setSheet] = useState(false);
  const [retry, setRetry] = useState(0);
  const [data, setData] = useState<Data | null>(null);
  const key = active ? `${active.id}#${retry}` : "";

  useEffect(() => {
    if (!active) return;
    const ctl = new AbortController();
    const q = `lat=${active.lat}&lon=${active.lon}`;
    const json = (u: string) =>
      fetch(u, { signal: ctl.signal }).then(async (r) => {
        const b = await r.json();
        if (!r.ok) throw new Error(b.error ?? "Weather data is unavailable");
        return b;
      });
    Promise.all([
      weatherAt(active.lat, active.lon, ctl.signal),
      json(`/api/conditions?${q}`),
      json(`/api/air?${q}`).catch(() => undefined),
    ])
      .then(([weather, cond, air]) => {
        setData({ key, weather, cond, air });
        setSpcNow((cond as { spc?: string | null }).spc ?? null);
      })
      .catch(
        (e: Error) =>
          e.name !== "AbortError" && setData({ key, error: e.message }),
      );
    return () => ctl.abort();
  }, [active, key]);

  const sheetEl = (
    <LocationSheet open={sheet} onClose={() => setSheet(false)} />
  );
  if (!active) {
    return (
      <Card className="grid gap-3">
        <p className="eyebrow">Your dashboard</p>
        <p className="text-sm text-muted">
          Add your location or a ZIP code to fill your dashboard.
        </p>
        <Button variant="primary" onClick={() => setSheet(true)}>
          <MapPin className="size-4" aria-hidden /> Set location
        </Button>
        {sheetEl}
      </Card>
    );
  }

  const cur = data?.key === key ? data : null;
  const w = cur?.weather;
  const c = cur?.cond;
  const tz = w?.place.timeZone ?? "America/Chicago";
  const time = (d: Date | null) =>
    d
      ? d.toLocaleTimeString("en-US", {
          hour: "numeric",
          minute: "2-digit",
          timeZone: tz,
        })
      : dash;
  const now = new Date();
  // The place's calendar date (US evenings are already tomorrow in UTC).
  const localDate = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(
    now,
  );
  const sun = sunTimes(
    active.lat,
    active.lon,
    new Date(`${localDate}T12:00:00Z`),
  );
  const moon = moonPhase(now);
  const h0 = w?.hourly[0];
  const temp = c?.tempF ?? h0?.temp ?? null;
  const hi = w?.daily.find((p) => p.isDay)?.temp;
  const lo = w?.daily.find((p) => !p.isDay)?.temp;
  const aqi = cur?.air?.aqi?.now ?? null;
  const pollen = cur?.air?.pollen;
  const topPollen =
    pollen?.kind === "counts"
      ? pollen.days[0]?.types.reduce((a, b) => (b.index > a.index ? b : a), {
          label: "None",
          index: 0,
          category: "None",
        })
      : null;

  const body: Record<WidgetId, ReactNode> = {
    now: w && h0 && (
      <div className={s.now}>
        <Scene short={h0.short} isDay={h0.isDay} />
        <div className={s.nowMain}>
          <p className={s.nowTemp}>
            {temp != null ? <CountUp value={tempIn(temp, u)} /> : dash}
            <sup>{degree(u)}</sup>
          </p>
          <p className={s.nowShort}>{h0.short}</p>
          <p className={s.nowHiLo}>
            <ArrowUp aria-hidden /> {fmtTemp(hi, u)}
            <ArrowDown aria-hidden /> {fmtTemp(lo, u)}
          </p>
        </div>
        <dl className={s.nowGrid}>
          <div>
            <dt>Feels like</dt>
            <dd>{fmtTemp(c?.feelsF, u)}</dd>
          </div>
          <div>
            <dt>Humidity</dt>
            <dd>{c?.rh ?? h0.rh ?? dash}%</dd>
          </div>
          <div>
            <dt>Wind</dt>
            <dd>
              {c?.windMph != null
                ? fmtWind(c.windMph, u)
                : convertText(h0.wind, u)}
            </dd>
          </div>
          <div>
            <dt>Pressure</dt>
            <dd>{c?.pressureMb ? `${Math.round(c.pressureMb)} mb` : dash}</dd>
          </div>
        </dl>
      </div>
    ),
    dial: w && (
      <StormDial
        hours={w.week ?? w.hourly}
        lat={active.lat}
        lon={active.lon}
        tz={tz}
      />
    ),
    table: w && (
      <WindTable
        hours={w.hourly}
        lat={active.lat}
        lon={active.lon}
        tz={tz}
        label={active.label}
      />
    ),
    hourly: w && <HourlyChart hours={w.hourly} timeZone={tz} />,
    week: w && <WeekRanges daily={w.daily} />,
    plume: <Plume lat={active.lat} lon={active.lon} />,
    spc: cur && (
      <SpcOrGauge
        risk={c?.spc ?? null}
        gauge={
          <Gauge
            value={c?.spc ? SPC_LEVELS.indexOf(c.spc) + 1 : 0}
            min={0}
            max={6}
            stops={["#3a3f55", ...catColors(own)]}
            center={<p className={s.gValue}>{c?.spc ?? "None"}</p>}
            caption={
              c?.spc ? SPC_NAMES[c.spc] : "No severe or thunderstorm risk today"
            }
          />
        }
      />
    ),
    uv:
      cur &&
      (c?.uv ? (
        <Gauge
          value={c.uv.now}
          min={0}
          max={12}
          stops={["#4cd964", "#ffcc00", "#ff9500", "#ff3b30", "#af52de"]}
          marks={[{ value: c.uv.max, label: `Today's peak ${c.uv.max}` }]}
          center={
            <p className={s.gValue}>
              <CountUp value={c.uv.now} />
            </p>
          }
          caption={`${uvLabel(c.uv.now)} · peak ${c.uv.max} today`}
        />
      ) : (
        <p className={s.none}>No EPA UV forecast for this place.</p>
      )),
    sun: (
      <div>
        <SunArc rise={sun.rise} set={sun.set} now={now} label={time} />
        <p className={s.caption}>
          {Math.floor(sun.dayMinutes / 60)} h {Math.round(sun.dayMinutes % 60)}{" "}
          min of daylight
        </p>
      </div>
    ),
    moon: (
      <div className={s.moonRow}>
        <MoonDisc phase={moon.phase} />
        <div>
          <p className={s.mid}>{moon.name}</p>
          <p className={s.caption}>
            {Math.round(moon.illumination * 100)}% lit · full in{" "}
            {Math.round(moon.daysToFull)} days
          </p>
        </div>
      </div>
    ),
    wind: cur && (
      <Compass
        from={c?.windDir ?? null}
        mph={c?.windMph ?? null}
        gust={c?.gustMph ?? null}
      />
    ),
    pressure: cur && (
      <Gauge
        value={c?.pressureMb ?? null}
        min={980}
        max={1045}
        stops={["#5856d6", "#5ac8fa", "#4cd964", "#ffcc00", "#ff9500"]}
        center={
          <p className={s.gValue}>
            {c?.pressureMb ? Math.round(c.pressureMb) : dash}
            <small> mb</small>
          </p>
        }
        caption={
          c?.trend
            ? `${c.trend.trend[0].toUpperCase()}${c.trend.trend.slice(1)} · ${c.trend.change > 0 ? "+" : ""}${c.trend.change} mb in 3 h`
            : "Trend unavailable"
        }
      />
    ),
    feels: cur && (
      <Thermo feels={c?.feelsF ?? null} actual={c?.tempF ?? null} />
    ),
    dew: cur && <Comfort dew={c?.dewF ?? null} rh={c?.rh ?? null} />,
    aqi:
      cur &&
      (aqi != null ? (
        <Gauge
          value={aqi}
          min={0}
          max={300}
          stops={[
            "#00e400",
            "#ffff00",
            "#ff7e00",
            "#ff0000",
            "#8f3f97",
            "#7e0023",
          ]}
          center={
            <p className={s.gValue} style={{ color: aqiBand(aqi).color }}>
              <CountUp value={aqi} />
            </p>
          }
          caption={aqiBand(aqi).label}
        />
      ) : (
        <p className={s.none}>No air-quality reading here.</p>
      )),
    pollen:
      cur &&
      (pollen?.kind === "dispersal" && pollen.peak ? (
        <Gauge
          value={pollen.peak.score}
          min={0}
          max={100}
          stops={["#4cd964", "#a3e635", "#ffcc00", "#ff9500", "#ff3b30"]}
          center={<p className={s.gMid}>{pollen.peak.band}</p>}
          caption="Worst dispersal in the next 24 h (not a count)"
        />
      ) : topPollen ? (
        <Gauge
          value={topPollen.index}
          min={0}
          max={5}
          stops={["#4cd964", "#a3e635", "#ffcc00", "#ff9500", "#ff3b30"]}
          center={<p className={s.gMid}>{topPollen.category}</p>}
          caption={`Highest today: ${topPollen.label}`}
        />
      ) : (
        <p className={s.none}>Pollen isn&apos;t available here.</p>
      )),
  };

  const off = (id: WidgetId) => {
    const d = SWITCH[id];
    return !!d && designIn(designs, d) === "off";
  };
  const shown = layout.order.filter(
    (id) => !layout.hidden.includes(id) && !off(id),
  );
  // While dragging, the list shows where the tile would land.
  const visible = drag
    ? reorder(layout, drag.id, drag.to).order.filter(
        (id) => !layout.hidden.includes(id) && !off(id),
      )
    : shown;
  const title = (id: WidgetId) => WIDGETS.find((x) => x.id === id)!.title;

  /** Drag by the grip (touch, pen or mouse): the tile follows the finger, the others make room. */
  const startDrag = (
    id: WidgetId,
    e: React.PointerEvent<HTMLButtonElement>,
  ) => {
    const ul = wall.current;
    if (!ul) return;
    e.preventDefault();
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    const x0 = e.clientX;
    const y0 = e.clientY;
    const rects = [...ul.children].map((li) => li.getBoundingClientRect());
    const from = shown.indexOf(id);
    let to = from;
    const tile = handle.closest("li")!;
    const onMove = (ev: PointerEvent) => {
      tile.style.setProperty("--dx", `${ev.clientX - x0}px`);
      tile.style.setProperty("--dy", `${ev.clientY - y0}px`);
      const cx = rects[from]!.left + rects[from]!.width / 2 + ev.clientX - x0;
      const cy = rects[from]!.top + rects[from]!.height / 2 + ev.clientY - y0;
      let best = from;
      let bestD = Infinity;
      rects.forEach((r, k) => {
        const d = Math.hypot(
          r.left + r.width / 2 - cx,
          r.top + r.height / 2 - cy,
        );
        if (d < bestD) {
          bestD = d;
          best = k;
        }
      });
      if (best === to) return;
      to = best;
      setDrag({ id, to });
    };
    const onUp = () => {
      handle.removeEventListener("pointermove", onMove);
      handle.removeEventListener("pointerup", onUp);
      handle.removeEventListener("pointercancel", onUp);
      setDrag(null);
      if (to !== from) writeLayout(reorder(layout, id, to));
    };
    handle.addEventListener("pointermove", onMove);
    handle.addEventListener("pointerup", onUp);
    handle.addEventListener("pointercancel", onUp);
    tile.style.setProperty("--dx", "0px");
    tile.style.setProperty("--dy", "0px");
    setDrag({ id, to });
  };

  return (
    <div className="grid gap-4">
      <div className="flex items-center justify-between gap-2">
        <button
          onClick={() => setSheet(true)}
          className="flex items-center gap-1.5 text-[13px] font-semibold"
          aria-label={`Location: ${active.label}. Change`}
        >
          <MapPin className="size-4 text-accent" aria-hidden /> {active.label}
          <ChevronDown className="size-3.5 text-muted" aria-hidden />
        </button>
        <Button
          live
          variant={editing ? "primary" : "secondary"}
          onClick={() => setEditing(!editing)}
        >
          <Settings2 className="size-4" aria-hidden />
          {editing ? "Done" : "Arrange"}
        </Button>
      </div>
      {(editing || boards.mode !== "normal") && (
        <div className={s.boards}>
          <div role="group" aria-label="Board" className={s.boardPick}>
            {(
              [
                ["auto", "Auto"],
                ["normal", "Normal day"],
                ["storm", "Storm day"],
              ] as const
            ).map(([m, l]) => (
              <button
                key={m}
                type="button"
                aria-pressed={boards.mode === m}
                onClick={() => setMode(m)}
              >
                {l}
              </button>
            ))}
          </div>
          {board === "storm" && (
            <p className={s.stormChip} key={board}>
              <CloudLightning aria-hidden />
              {boards.mode === "auto"
                ? `Storm day layout: SPC ${spcNow ? SPC_NAMES[spcNow] : "risk"} today`
                : "Storm day layout"}
            </p>
          )}
          {editing && (
            <p className={s.boardNote}>
              Arranging the {board === "storm" ? "Storm day" : "Normal day"}{" "}
              board. Drag a tile by its grip.{" "}
              {boards.mode === "auto" &&
                "Auto shows Storm day when SPC has a Slight risk or higher here."}
            </p>
          )}
        </div>
      )}
      {cur?.error && (
        <Card className="grid gap-2">
          <p className="text-sm text-muted">{cur.error}</p>
          <Button onClick={() => setRetry((n) => n + 1)}>Try again</Button>
        </Card>
      )}
      <ul className={s.wall} onPointerDown={flash} ref={wall}>
        {visible.map((id, i) => {
          const { icon: Icon, tint } = LOOK[id];
          return (
            <li
              key={id}
              className={`${s.tile} ${WIDE.includes(id) ? s.wide : ""} ${editing ? s.editing : ""} ${drag?.id === id ? s.dragging : ""}`}
              style={{
                ["--tint" as string]: tint,
                ["--d" as string]: i,
              }}
            >
              <div className={s.head}>
                <h2>
                  <Icon aria-hidden />
                  {title(id)}
                </h2>
                {editing && (
                  <span className={s.tools}>
                    <button
                      aria-label={`Drag ${title(id)}`}
                      className={s.grip}
                      onPointerDown={(e) => startDrag(id, e)}
                    >
                      <GripVertical aria-hidden />
                    </button>
                    <button
                      aria-label={`Move ${title(id)} up`}
                      disabled={i === 0}
                      onClick={() => writeLayout(move(layout, id, -1))}
                    >
                      <ArrowUp aria-hidden />
                    </button>
                    <button
                      aria-label={`Move ${title(id)} down`}
                      disabled={i === visible.length - 1}
                      onClick={() => writeLayout(move(layout, id, 1))}
                    >
                      <ArrowDown aria-hidden />
                    </button>
                    <button
                      aria-label={`Hide ${title(id)}`}
                      onClick={() => writeLayout(toggle(layout, id))}
                    >
                      <EyeOff aria-hidden />
                    </button>
                  </span>
                )}
              </div>
              {body[id] ?? <div className={s.skeleton} aria-label="Loading" />}
              <span className={s.flash} data-tapflash aria-hidden>
                <i />
              </span>
              <span className={s.bloom} aria-hidden>
                <span data-tapbloom>
                  <i />
                </span>
              </span>
            </li>
          );
        })}
      </ul>
      {editing && layout.hidden.some((id) => !off(id)) && (
        <Card className="grid gap-2">
          <p className="label">Hidden widgets</p>
          <div className="flex flex-wrap gap-2">
            {layout.hidden
              .filter((id) => !off(id))
              .map((id) => (
                <Button
                  key={id}
                  onClick={() => writeLayout(toggle(layout, id))}
                >
                  <Eye className="size-4" aria-hidden /> {title(id)}
                </Button>
              ))}
          </div>
        </Card>
      )}
      {w && (
        <p className="mono text-[10px] text-muted">
          NWS {w.place.office}
          {c?.station ? ` · station ${c.station}` : ""} · SPC Day 1 · EPA UV
          {cur?.air?.aqi ? ` · ${cur.air.aqi.source}` : ""}
        </p>
      )}
      {sheetEl}
    </div>
  );
}
