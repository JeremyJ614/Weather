"use client";

import { useEffect, useState } from "react";
import {
  CloudLightning,
  Flame,
  Radar,
  RefreshCw,
  Snowflake,
  Tornado,
  Waves,
  Wind,
} from "lucide-react";
import type { National } from "@/lib/sswxcon/live";
import { ScoreView, type Con } from "@/features/tv/scenes/Score";
import s from "./Con.module.css";

const ICONS: Record<string, React.ReactNode> = {
  tornado: <Tornado aria-hidden />,
  severe: <CloudLightning aria-hidden />,
  tropical: <Wind aria-hidden />,
  flood: <Waves aria-hidden />,
  winter: <Snowflake aria-hidden />,
  setup: <Radar aria-hidden />,
  fire: <Flame aria-hidden />,
};

const time = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-US", {
    timeZone: "America/Chicago",
    hour: "numeric",
    minute: "2-digit",
  }) + " CT";

/** The live national score; refreshes every five minutes while visible. */
export function ConView({ initial }: { initial: National }) {
  const [n, setN] = useState(initial);
  const [busy, setBusy] = useState(false);
  const refresh = async () => {
    setBusy(true);
    try {
      const r = await fetch("/api/sswxcon");
      if (r.ok) setN(await r.json());
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    // An edge copy older than its two minutes catches up quietly.
    if (Date.now() - Date.parse(initial.at) > 120_000)
      fetch("/api/sswxcon")
        .then((r) => (r.ok ? r.json() : null))
        .then((d: National | null) => d && setN(d))
        .catch(() => {});
    const t = setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, 5 * 60_000);
    return () => clearInterval(t);
  }, [initial.at]);

  const live = n.components.filter((c) => c.score > 0);
  return (
    <div className="grid gap-5">
      <section
        className={s.hero}
        style={{ ["--band" as string]: (n as unknown as Con).band?.color }}
      >
        <div className={s.live}>
          <span className={s.dot} aria-hidden />
          LIVE · ACTIVE SCORE
          <span className={s.liveAt}>{time(n.at)}</span>
        </div>
        {/* W6B: the Social Corner's dial and rows, on the page. */}
        <div className={s.stage}>
          <ScoreView
            key={n.at}
            data={n as unknown as Con}
            className={s.stageWrap}
          />
          <span className={s.sweep} aria-hidden />
        </div>
        <div className={s.meta}>
          <span>
            {n.alertCount.toLocaleString()} active NWS alerts read ·{" "}
            {n.spcOk
              ? `SPC Day 1: ${n.spc ?? "none"}`
              : "SPC outlook unavailable"}
          </span>
          <button onClick={refresh} disabled={busy} aria-label="Refresh">
            <RefreshCw className={busy ? s.spin : undefined} aria-hidden />
            {time(n.at)}
          </button>
        </div>
      </section>

      {n.total > 0 && (
        <section className="grid gap-2">
          <p className="eyebrow">What makes up the score</p>
          <div
            className={s.stack}
            role="img"
            aria-label="Share of the score by category"
          >
            {live.map((c) => (
              <span
                key={c.key}
                style={{
                  width: `${(c.score / n.total) * 100}%`,
                  background: c.color,
                }}
                title={`${c.label}: ${c.score}`}
              />
            ))}
          </div>
          <ul className={s.legend}>
            {live.map((c) => (
              <li key={c.key}>
                <i style={{ background: c.color }} />
                {c.label} {Math.round((c.score / n.total) * 100)}%
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className={s.parts}>
        {n.components.map((c, i) => (
          <article
            key={c.key}
            className={c.score > 0 ? s.partOn : s.part}
            style={{ ["--c" as string]: c.color, ["--i" as string]: i }}
          >
            <div className={s.partHead}>
              <span className={s.partIcon}>{ICONS[c.key]}</span>
              <span className={s.partLabel}>{c.label}</span>
              <b>
                {c.score}
                <small>/{c.cap}</small>
              </b>
            </div>
            <span className={s.partBar}>
              <i style={{ transform: `scaleX(${c.score / c.cap})` }} />
            </span>
            <p>{c.desc}</p>
          </article>
        ))}
      </section>
    </div>
  );
}
