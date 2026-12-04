"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { COLOR as WARN_COLOR } from "@/lib/warnings/style";
import {
  TICKER_FONTS,
  TICKER_ROWS,
  TICKER_SEPS,
  TICKER_TZ,
  inWindow,
  type TickerMessage,
  type TvSettings,
} from "@/lib/tv/settings";
import { Rich, Tickers, type TvAlert } from "@/features/tv/Ticker";
import tv from "@/features/tv/Tv.module.css";
import { ColorTool } from "./ColorTool";
import { Switch, input, swap, uid } from "./parts";
import s from "./TvAdmin.module.css";

/** Warnings to try the ticker with when none are in effect. */
const SAMPLE: TvAlert[] = [
  ["Tornado Warning", "Lenoir, NC"],
  ["Tornado Warning", "Pitt, NC"],
  ["Severe Thunderstorm Warning", "Tulsa, OK"],
  ["Flash Flood Warning", "Harris, TX"],
  ["Flood Warning", "Ohio, KY"],
  ["Winter Storm Warning", "Duluth, MN"],
].map(([event, area]) => ({ event, area, color: WARN_COLOR[event] }));
const COMMON = [
  "Tornado Warning",
  "Severe Thunderstorm Warning",
  "Flash Flood Warning",
  "Flood Warning",
  "Winter Storm Warning",
  "Blizzard Warning",
  "Ice Storm Warning",
  "High Wind Warning",
  "Extreme Wind Warning",
  "Hurricane Warning",
  "Tropical Storm Warning",
  "Excessive Heat Warning",
  "Red Flag Warning",
  "Dust Storm Warning",
];
const local = (iso?: string) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

function MessageEditor({
  m,
  set,
  remove,
  move,
  first,
  last,
  now,
}: {
  now: number;
  m: TickerMessage;
  set: (m: TickerMessage) => void;
  remove: () => void;
  move: (d: number) => void;
  first: boolean;
  last: boolean;
}) {
  const area = useRef<HTMLTextAreaElement>(null);
  const live = m.on && inWindow(m, now);
  return (
    <div className={s.item}>
      <div className={s.row}>
        <Switch on={m.on} set={(on) => set({ ...m, on })} label="Show" />
        <span className={s.state} data-live={live ? "" : undefined}>
          {!m.on
            ? "Off"
            : live
              ? "On the ticker now"
              : m.from && Date.parse(m.from) > now
                ? "Waiting to start"
                : "Ended"}
        </span>
        <span className={s.grow} />
        <button
          type="button"
          className={s.mini}
          disabled={first}
          onClick={() => move(-1)}
          aria-label="Move up"
        >
          ↑
        </button>
        <button
          type="button"
          className={s.mini}
          disabled={last}
          onClick={() => move(1)}
          aria-label="Move down"
        >
          ↓
        </button>
        <button type="button" className={s.mini} onClick={remove}>
          Remove
        </button>
      </div>
      <textarea
        ref={area}
        className={`${input} min-h-20 py-2`}
        value={m.text}
        maxLength={400}
        onChange={(e) => set({ ...m, text: e.target.value })}
        placeholder="Type a message. Select words and color them below."
      />
      <ColorTool area={area} onText={(text) => set({ ...m, text })} />
      <div className={s.row}>
        <label className="grid flex-1 gap-1 text-xs text-muted">
          Badge (optional)
          <input
            className={input}
            value={m.badge?.label ?? ""}
            maxLength={24}
            placeholder="NEW, LIVE, TIP"
            onChange={(e) =>
              set({
                ...m,
                badge: e.target.value
                  ? {
                      label: e.target.value,
                      color: m.badge?.color ?? "#f5c86b",
                    }
                  : undefined,
              })
            }
          />
        </label>
        <label className="grid gap-1 text-xs text-muted">
          Badge color
          <input
            type="color"
            value={m.badge?.color ?? "#f5c86b"}
            onChange={(e) =>
              m.badge &&
              set({ ...m, badge: { ...m.badge, color: e.target.value } })
            }
          />
        </label>
      </div>
      <div className={s.row}>
        <label className="grid flex-1 gap-1 text-xs text-muted">
          Start (optional)
          <input
            type="datetime-local"
            className={input}
            value={local(m.from)}
            onChange={(e) =>
              set({
                ...m,
                from: e.target.value
                  ? new Date(e.target.value).toISOString()
                  : undefined,
              })
            }
          />
        </label>
        <label className="grid flex-1 gap-1 text-xs text-muted">
          End (optional)
          <input
            type="datetime-local"
            className={input}
            value={local(m.to)}
            onChange={(e) =>
              set({
                ...m,
                to: e.target.value
                  ? new Date(e.target.value).toISOString()
                  : undefined,
              })
            }
          />
        </label>
      </div>
      <div className={s.preview}>
        {m.badge && (
          <span
            className={s.badge}
            style={{ ["--c" as string]: m.badge.color }}
          >
            {m.badge.label}
          </span>
        )}
        <Rich text={m.text || "Preview"} />
      </div>
    </div>
  );
}

/** The ticker exactly as the TV draws it, at a readable size, with live or sample warnings. */
function LivePreview({ cfg, sample }: { cfg: TvSettings; sample: boolean }) {
  const [live, setLive] = useState<TvAlert[] | null>(null);
  useEffect(() => {
    let on = true;
    fetch("/api/warnings")
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((d: { items?: (TvAlert & { rank?: number })[] }) => {
        if (!on) return;
        setLive(
          [...(d.items ?? [])]
            .sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99))
            .slice(0, 40),
        );
      })
      .catch(() => on && setLive([]));
    return () => {
      on = false;
    };
  }, []);
  const rows = cfg.ticker.rows ?? "two";
  const u = 0.62;
  return (
    <div
      className={`${tv.root} ${s.tickerPreview}`}
      style={{ height: `${(rows === "two" ? 150 : 88) * u}px` }}
    >
      <div
        className={tv.frame}
        data-rows={rows}
        style={{ ["--u" as string]: `${u}px` }}
      >
        <Tickers alerts={sample ? SAMPLE : (live ?? [])} settings={cfg} />
      </div>
    </div>
  );
}

/** Admin → Weather Center TV → Ticker: how it looks and moves, what it carries, your messages. */
export function TickerTab({
  cfg,
  set,
}: {
  cfg: TvSettings;
  set: (c: TvSettings) => void;
}) {
  const t = cfg.ticker;
  const tick = (p: Partial<TvSettings["ticker"]>) =>
    set({ ...cfg, ticker: { ...t, ...p } });
  const msgs = t.messages;
  const setMsgs = (m: TickerMessage[]) => tick({ messages: m });
  const [sample, setSample] = useState(false);
  // The clock the message states are read against (a minute's accuracy is plenty).
  const [now, setNow] = useState(0);
  useEffect(() => {
    const tickNow = () => setNow(Date.now());
    queueMicrotask(tickNow);
    const id = setInterval(tickNow, 30_000);
    return () => clearInterval(id);
  }, []);
  const kinds = useMemo(
    () => [...new Set([...COMMON, ...(t.kinds ?? [])])],
    [t.kinds],
  );
  const picked = t.kinds ?? [];
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <section className="panel grid grid-cols-[minmax(0,1fr)] gap-3 p-4">
        <div className={s.row}>
          <h3 className="font-semibold text-accent">Live preview</h3>
          <span className={s.grow} />
          <Switch on={sample} set={setSample} label="Sample warnings" />
        </div>
        <LivePreview cfg={cfg} sample={sample} />
        <p className="text-xs text-muted">
          The real ticker with your unsaved changes. Sample warnings shows how a
          busy day looks (with a tornado warning, so Breaking shows).
        </p>
      </section>

      <section className="panel grid grid-cols-[minmax(0,1fr)] gap-3 p-4">
        <h3 className="font-semibold text-accent">Look and motion</h3>
        <div className="grid gap-1 text-xs text-muted">
          Layout
          <div className={s.choices}>
            {TICKER_ROWS.map((r) => (
              <button
                key={r.id}
                type="button"
                aria-pressed={(t.rows ?? "two") === r.id}
                onClick={() => tick({ rows: r.id })}
              >
                <b>{r.label}</b>
                <small>{r.desc}</small>
              </button>
            ))}
          </div>
        </div>
        <div className="grid gap-1 text-xs text-muted">
          Typeface
          <div className={s.row}>
            {TICKER_FONTS.map((f) => (
              <button
                key={f.id}
                type="button"
                className={s.mini}
                data-on={(t.font ?? "broadcast") === f.id ? "" : undefined}
                title={f.desc}
                style={{
                  fontFamily:
                    f.id === "broadcast"
                      ? "var(--ff-oswald)"
                      : f.id === "bold"
                        ? "var(--ff-russo)"
                        : f.id === "digital"
                          ? "var(--ff-orbitron)"
                          : undefined,
                  textTransform: f.id === "classic" ? undefined : "uppercase",
                }}
                onClick={() => tick({ font: f.id })}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
        <label className="grid gap-1 text-xs text-muted">
          Speed:{" "}
          {(t.speed ?? 1) < 0.85
            ? "slower"
            : (t.speed ?? 1) > 1.15
              ? "faster"
              : "normal"}{" "}
          ({Math.round((t.speed ?? 1) * 100)}%)
          <input
            type="range"
            min={0.5}
            max={2}
            step={0.05}
            value={t.speed ?? 1}
            onChange={(e) => tick({ speed: Number(e.target.value) })}
          />
        </label>
        <div className="grid gap-1 text-xs text-muted">
          Between items
          <div className={s.row}>
            {TICKER_SEPS.map((x) => (
              <button
                key={x.id}
                type="button"
                className={s.mini}
                data-on={(t.sep ?? "diamond") === x.id ? "" : undefined}
                onClick={() => tick({ sep: x.id })}
              >
                {x.label}
              </button>
            ))}
          </div>
        </div>
        <div className={s.row}>
          <label className="grid flex-1 gap-1 text-xs text-muted">
            Clock
            <select
              className={input}
              value={t.clock ?? "12"}
              onChange={(e) =>
                tick({ clock: e.target.value as "12" | "24" | "off" })
              }
            >
              <option value="12">12 hour (4:58 PM)</option>
              <option value="24">24 hour (16:58)</option>
              <option value="off">No clock</option>
            </select>
          </label>
          <label className="grid flex-1 gap-1 text-xs text-muted">
            Time zone
            <select
              className={input}
              value={t.tz ?? ""}
              onChange={(e) => tick({ tz: e.target.value })}
            >
              {TICKER_TZ.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      <section className="panel grid grid-cols-[minmax(0,1fr)] gap-3 p-4">
        <h3 className="font-semibold text-accent">Warnings</h3>
        <Switch
          on={t.alerts}
          set={(alerts) => tick({ alerts })}
          label="Show live NWS warnings on the ticker"
        />
        {t.alerts && (
          <>
            <Switch
              on={t.breaking !== false}
              set={(breaking) => tick({ breaking })}
              label="Breaking: tornado warnings and emergencies turn the tag red and pulse"
            />
            <Switch
              on={!!t.group}
              set={(group) => tick({ group })}
              label="Group by type (Tornado Warning ×3 with its places) instead of one by one"
            />
            <div className="grid gap-1.5 text-xs text-muted">
              Which warnings (
              {picked.length ? `${picked.length} picked` : "all"})
              <div className={s.row}>
                <button
                  type="button"
                  className={s.mini}
                  onClick={() => tick({ kinds: [] })}
                >
                  All of them
                </button>
                <button
                  type="button"
                  className={s.mini}
                  onClick={() =>
                    tick({
                      kinds: [
                        "Tornado Warning",
                        "Severe Thunderstorm Warning",
                        "Flash Flood Warning",
                      ],
                    })
                  }
                >
                  Severe only
                </button>
              </div>
              <div className={s.checks}>
                {kinds.map((k) => (
                  <label key={k}>
                    <input
                      type="checkbox"
                      checked={picked.includes(k)}
                      onChange={(e) =>
                        tick({
                          kinds: e.target.checked
                            ? [...picked, k]
                            : picked.filter((x) => x !== k),
                        })
                      }
                    />
                    <i
                      aria-hidden
                      className={s.dot}
                      style={{ background: WARN_COLOR[k] ?? "#f5c86b" }}
                    />
                    {k}
                  </label>
                ))}
              </div>
            </div>
          </>
        )}
      </section>

      <section className="panel grid grid-cols-[minmax(0,1fr)] gap-3 p-4">
        <h3 className="font-semibold text-accent">Your messages</h3>
        <label className="grid gap-1 text-xs text-muted">
          Put one of your messages in after every
          <input
            className={input}
            type="number"
            min={1}
            max={20}
            value={t.every}
            onChange={(e) => tick({ every: Number(e.target.value) || 4 })}
          />
          warnings
        </label>
        {msgs.map((m, i) => (
          <MessageEditor
            key={m.id}
            m={m}
            now={now}
            first={i === 0}
            last={i === msgs.length - 1}
            set={(next) => setMsgs(msgs.map((x) => (x.id === m.id ? next : x)))}
            remove={() => setMsgs(msgs.filter((x) => x.id !== m.id))}
            move={(d) => setMsgs(swap(msgs, i, i + d))}
          />
        ))}
        <Button
          type="button"
          onClick={() => setMsgs([...msgs, { id: uid(), text: "", on: true }])}
        >
          Add a message
        </Button>
      </section>
    </div>
  );
}
