"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Share2 } from "lucide-react";
import { CountUp } from "@/features/dashboard/widgets/CountUp";
import {
  decodeTrack,
  type StoredChase,
} from "@/features/replay/chaselog/codec";
import type { ChaseRow } from "./ChaseLogView";
import {
  chaseFacts,
  NEAR_MI,
  season,
  seasonsOf,
  SEEN_MI,
  type ChaseFacts,
  type Season,
} from "./stats";
import s from "./ChaseLog.module.css";

const KEY = "sswx-chase-facts-v1";
const fmtDay = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
const plural = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

function readCache(): Record<string, ChaseFacts> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}");
  } catch {
    return {};
  }
}

/**
 * Chase stats and the season Wrapped card (Document 4 A11). The log rows give miles and
 * reports at once; storms intercepted and tornadoes seen need each chase's track, which is
 * read once per chase and remembered on this device, since a saved chase never changes.
 */
export function SeasonWrapped({
  chases,
  ef,
}: {
  chases: ChaseRow[];
  ef: (k: string) => string;
}) {
  const years = useMemo(() => seasonsOf(chases), [chases]);
  const [year, setYear] = useState(years[0] ?? "");
  // Rendered only in the browser (ssr: false), so the device cache can seed the first paint.
  const [facts, setFacts] = useState<Record<string, ChaseFacts>>(readCache);
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);
  const shown = years.includes(year) ? year : (years[0] ?? "");

  useEffect(() => {
    const cache = readCache();
    const ids = new Set(chases.map((c) => c.id));
    for (const id of Object.keys(cache)) if (!ids.has(id)) delete cache[id];
    const missing = chases.filter((c) => !cache[c.id]).map((c) => c.id);
    if (!missing.length || busy.current) return;
    busy.current = true;
    let live = true;
    (async () => {
      const { supabaseBrowser } = await import("@/lib/supabase/browser");
      const db = supabaseBrowser();
      // A few at a time, so a full log never pulls megabytes in one request.
      for (let i = 0; i < missing.length && live; i += 5) {
        const { data, error } = await db
          .from("chases")
          .select("id,payload")
          .in("id", missing.slice(i, i + 5));
        if (error || !data) {
          setFailed(true);
          break;
        }
        for (const row of data as { id: string; payload: StoredChase }[]) {
          try {
            cache[row.id] = chaseFacts(
              decodeTrack(row.payload.track),
              row.payload.torn ?? [],
            );
          } catch {
            // A chase that cannot be read keeps its log numbers only.
          }
        }
        if (live) setFacts({ ...cache });
      }
      try {
        localStorage.setItem(KEY, JSON.stringify(cache));
      } catch {
        // Storage full or blocked: the numbers are simply measured again next visit.
      }
      busy.current = false;
    })();
    return () => {
      live = false;
      busy.current = false;
    };
  }, [chases]);

  if (!shown) return null;
  const sum = season(chases, facts, shown);

  return (
    <section className={s.wrapped} aria-labelledby="wrapped-h">
      <div className={s.wrappedHead}>
        <div>
          <p className={s.eyebrow}>Your {shown} season</p>
          <h2 id="wrapped-h" className={s.wrappedTitle}>
            Season Wrapped
          </h2>
        </div>
        {years.length > 1 && (
          <div className={s.years} role="group" aria-label="Season">
            {years.map((y) => (
              <button
                key={y}
                type="button"
                aria-pressed={y === shown}
                onClick={() => setYear(y)}
              >
                {y}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className={s.tiles}>
        <Tile label="Miles driven" value={sum.miles} />
        <Tile
          label="Storms intercepted"
          value={sum.storms}
          wait={sum.partial}
        />
        <Tile label="Tornadoes seen" value={sum.seen} wait={sum.partial} lit />
        <Tile
          label={sum.days === 1 ? "Chase day" : "Chase days"}
          value={sum.days}
        />
      </div>

      {sum.byEf.length > 0 && (
        <div className={s.efBar} aria-label="Tornadoes seen by rating">
          {sum.byEf.map(([k, n]) => (
            <span
              key={k}
              style={{ flexGrow: n, borderColor: ef(k), color: ef(k) }}
              title={`${plural(n, "tornado", "tornadoes")} rated ${k}`}
            >
              {k} <b>{n}</b>
            </span>
          ))}
        </div>
      )}

      <dl className={s.highlights}>
        {sum.best && (
          <div className={s.best}>
            <dt>Best chase</dt>
            <dd>
              <b>{sum.best.title}</b>
              <small>
                {fmtDay(sum.best.day)} · {bestLine(sum)}
              </small>
            </dd>
          </div>
        )}
        {sum.strongest && (
          <div>
            <dt>Strongest seen</dt>
            <dd>
              <b style={{ color: ef(sum.strongest) }}>{sum.strongest}</b>
            </dd>
          </div>
        )}
        {sum.closest !== null && (
          <div>
            <dt>Closest approach</dt>
            <dd>
              <b>
                {sum.closest < 0.1 ? "Under 0.1" : sum.closest.toFixed(1)} mi
              </b>
            </dd>
          </div>
        )}
        {sum.longest && (
          <div>
            <dt>Longest day</dt>
            <dd>
              <b>{Math.round(sum.longest.miles).toLocaleString("en-US")} mi</b>
              <small>{fmtDay(sum.longest.day)}</small>
            </dd>
          </div>
        )}
        {sum.month && (
          <div>
            <dt>Busiest month</dt>
            <dd>
              <b>{sum.month}</b>
            </dd>
          </div>
        )}
      </dl>

      <div className={s.wrappedActions}>
        <ShareCard sum={sum} ef={ef} />
      </div>
      <p className={s.small}>
        {failed
          ? "Some chases could not be measured right now; their storms and sightings will fill in on your next visit. "
          : sum.partial
            ? "Measuring your chases… "
            : ""}
        A tornado counts as seen when your track was within {SEEN_MI} miles of
        it while it was on the ground. A storm counts as intercepted when you
        came within {NEAR_MI} miles of any of its tornado paths around the time
        it was down.
      </p>
    </section>
  );
}

function bestLine(sum: Season) {
  const f = sum.bestFacts;
  if (f && f.seen) {
    const top = [...f.seenEf].sort().reverse()[0];
    return `${plural(f.seen, "tornado", "tornadoes")} seen${top && top !== "EFU" ? `, up to ${top}` : ""}`;
  }
  if (f && f.storms) return `${plural(f.storms, "storm")} intercepted`;
  return `${Math.round(sum.best!.miles)} mi · ${plural(sum.best!.tornadoes, "tornado", "tornadoes")} near your route`;
}

function Tile({
  label,
  value,
  wait,
  lit,
}: {
  label: string;
  value: number;
  wait?: boolean;
  lit?: boolean;
}) {
  return (
    <div
      className={lit ? `${s.tile} ${s.tileLit}` : s.tile}
      aria-busy={wait || undefined}
    >
      <b>
        <CountUp value={value} />
      </b>
      <small>{label}</small>
    </div>
  );
}

/** Draws the season as a 1080×1350 image (the size social apps like) and shares or saves it. */
function ShareCard({ sum, ef }: { sum: Season; ef: (k: string) => string }) {
  const [state, setState] = useState<"" | "busy" | "saved">("");
  const canShare =
    typeof navigator !== "undefined" &&
    typeof navigator.canShare === "function" &&
    navigator.canShare({
      files: [new File([""], "x.png", { type: "image/png" })],
    });

  const draw = () => {
    const css = getComputedStyle(document.body);
    const v = (k: string, d: string) => css.getPropertyValue(k).trim() || d;
    const C = {
      bg: v("--bg", "#05070b"),
      surface: v("--surface", "#0d1118"),
      line: v("--line", "#1f2633"),
      text: v("--text", "#f1f5f9"),
      muted: v("--muted", "#94a3b8"),
      accent: v("--accent", "#e8b64c"),
    };
    const display = v("--font-display", "system-ui");
    const body = v("--font-body", "system-ui");
    const c = document.createElement("canvas");
    c.width = 1080;
    c.height = 1350;
    const x = c.getContext("2d")!;
    const round = (rx: number, ry: number, w: number, h: number, r: number) => {
      x.beginPath();
      x.roundRect(rx, ry, w, h, r);
    };
    x.fillStyle = C.bg;
    x.fillRect(0, 0, 1080, 1350);
    // The card: dark surface, the primary color only as an outline and glow.
    x.save();
    x.shadowColor = C.accent;
    x.shadowBlur = 60;
    round(60, 60, 960, 1230, 48);
    x.fillStyle = C.surface;
    x.fill();
    x.restore();
    round(60, 60, 960, 1230, 48);
    x.lineWidth = 3;
    x.strokeStyle = C.accent;
    x.stroke();

    x.textBaseline = "alphabetic";
    x.fillStyle = C.muted;
    x.font = `700 28px ${body}`;
    x.fillText("STORMSYNC WEATHER  ·  CHASE LOG", 120, 160);
    x.fillStyle = C.text;
    x.font = `800 96px ${display}`;
    x.fillText(`${sum.year} Season`, 120, 270);
    x.fillStyle = C.accent;
    x.fillText("Wrapped", 120, 370);

    const tiles: [string, number][] = [
      ["Miles driven", sum.miles],
      ["Storms intercepted", sum.storms],
      ["Tornadoes seen", sum.seen],
      [sum.days === 1 ? "Chase day" : "Chase days", sum.days],
    ];
    tiles.forEach(([label, n], i) => {
      const tx = 120 + (i % 2) * 430;
      const ty = 430 + Math.floor(i / 2) * 230;
      round(tx, ty, 410, 200, 28);
      x.lineWidth = 2;
      x.strokeStyle = i === 2 ? C.accent : C.line;
      x.stroke();
      x.fillStyle = i === 2 ? C.accent : C.text;
      x.font = `800 88px ${display}`;
      x.fillText(n.toLocaleString("en-US"), tx + 32, ty + 115);
      x.fillStyle = C.muted;
      x.font = `600 28px ${body}`;
      x.fillText(label, tx + 32, ty + 165);
    });

    let y = 930;
    if (sum.byEf.length) {
      const total = sum.byEf.reduce((a, [, n]) => a + n, 0);
      let bx = 120;
      for (const [k, n] of sum.byEf) {
        const w = Math.max(70, (840 - 8 * (sum.byEf.length - 1)) * (n / total));
        round(bx, y, Math.min(w, 960 - bx), 64, 18);
        x.lineWidth = 3;
        x.strokeStyle = ef(k);
        x.stroke();
        x.fillStyle = ef(k);
        x.font = `800 28px ${body}`;
        x.fillText(`${k} ${n}`, bx + 16, y + 42);
        bx += w + 8;
      }
      y += 120;
    }
    const lines: [string, string][] = [];
    if (sum.best)
      lines.push(["Best chase", `${sum.best.title} · ${fmtDay(sum.best.day)}`]);
    if (sum.strongest) lines.push(["Strongest seen", sum.strongest]);
    if (sum.closest !== null)
      lines.push(["Closest approach", `${sum.closest.toFixed(1)} mi`]);
    if (sum.month) lines.push(["Busiest month", sum.month]);
    for (const [k, val] of lines.slice(0, 3)) {
      x.fillStyle = C.muted;
      x.font = `600 26px ${body}`;
      x.fillText(k.toUpperCase(), 120, y);
      x.fillStyle = C.text;
      x.font = `700 34px ${body}`;
      let t = val;
      while (x.measureText(t).width > 560 && t.length > 4)
        t = `${t.slice(0, -2)}…`;
      x.fillText(t, 400, y);
      y += 56;
    }
    x.fillStyle = C.muted;
    x.font = `600 26px ${body}`;
    x.fillText("weather.sswx.space/chasing-log", 120, 1230);
    return c;
  };

  const go = async () => {
    setState("busy");
    const blob = await new Promise<Blob | null>((r) =>
      draw().toBlob(r, "image/png"),
    );
    if (!blob) return setState("");
    const file = new File([blob], `chase-season-${sum.year}.png`, {
      type: "image/png",
    });
    if (canShare) {
      try {
        await navigator.share({
          files: [file],
          title: `My ${sum.year} chase season`,
          text: `${plural(sum.miles, "mile")} driven, ${plural(sum.storms, "storm")} intercepted, ${plural(sum.seen, "tornado", "tornadoes")} seen. weather.sswx.space/chasing-log`,
        });
        return setState("");
      } catch {
        // Closed the share sheet: fall through to saving the image.
      }
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    setState("saved");
    setTimeout(() => setState(""), 2000);
  };

  return (
    <button
      type="button"
      className={s.primary}
      disabled={state === "busy" || sum.partial}
      onClick={() => void go()}
    >
      {canShare ? (
        <Share2 className="size-4" aria-hidden />
      ) : (
        <Download className="size-4" aria-hidden />
      )}
      <span>
        {state === "saved"
          ? "Saved"
          : canShare
            ? "Share your season card"
            : "Save your season card"}
      </span>
    </button>
  );
}
