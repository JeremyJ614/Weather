"use client";

import type { CSSProperties, Ref } from "react";
import { pick, type Colors } from "@/lib/colors/pick";
import { RARITY, type Card } from "@/lib/stormcard/core";
import { cardDef } from "@/lib/stormcard/style";
import c from "./Card.module.css";

const ts = (t: number) => {
  const d = new Date(Math.floor(t / 300_000) * 300_000);
  return d.toISOString().replace(/[-:T]/g, "").slice(0, 12);
};
const life = (ms: number) => {
  const m = Math.round(ms / 60_000);
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
};
const dayName = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });

/**
 * The Storm of the Day trading card (W3-3): a radar portrait at the storm's peak with its track
 * and reports, six stats, a rarity frame and a foil that sweeps across as the card tilts. Every
 * motion is transform or opacity; the parent sets the tilt.
 */
export function StormCard({
  card,
  colors,
  back = false,
  style,
  cardRef,
  play = true,
}: {
  card: Card;
  colors: Colors;
  back?: boolean;
  style?: CSSProperties;
  cardRef?: Ref<HTMLDivElement>;
  play?: boolean;
}) {
  const r = RARITY.indexOf(card.rarity);
  const frame = pick(colors, `card:${r}`, cardDef(`card:${r}`));
  const [w, s, e, n] = card.bbox;
  const X = (lon: number) => ((lon - w) / (e - w)) * 1000;
  const Y = (lat: number) => ((n - lat) / (n - s)) * 1000;
  const col = {
    torn: pick(colors, "card:torn", cardDef("card:torn")),
    hail: pick(colors, "card:hail", cardDef("card:hail")),
    wind: pick(colors, "card:wind", cardDef("card:wind")),
  };
  const track = pick(colors, "card:track", cardDef("card:track"));
  const stats: [string, string][] = [
    ["Peak hail", card.hail ? `${card.hail.toFixed(2)}"` : "None"],
    ["Top wind", card.wind ? `${card.wind} mph` : "None"],
    ["Tornadoes", String(card.torn)],
    ["Lifetime", life(card.end - card.start)],
    ["Distance", `${card.miles} mi`],
    ["Reports", String(card.reports)],
  ];
  const n0 = card.points.length;
  return (
    <div
      ref={cardRef}
      className={c.card}
      data-back={back || undefined}
      data-play={play || undefined}
      data-rarity={card.rarity}
      style={{ ...style, ["--frame" as string]: frame }}
    >
      <div className={c.front}>
        <header className={c.top}>
          <span className={c.no}>
            No. {String(card.no).padStart(3, "0")} · {card.day.slice(0, 4)}
          </span>
          <span
            className={c.stars}
            aria-label={`${card.rarity}, ${r + 1} of 5`}
          >
            {RARITY.map((_, i) => (
              <i key={i} data-on={i <= r || undefined} />
            ))}
          </span>
        </header>
        <h3 className={c.name}>{card.name}</h3>
        <span className={c.when}>
          {dayName(card.day)} · {card.states.join(", ")}
        </span>
        <div className={c.portrait}>
          {/* eslint-disable-next-line @next/next/no-img-element -- same origin radar archive image */}
          <img
            src={`/api/tv/stormcard/radar?ts=${ts(card.peak)}&bbox=${card.bbox.join(",")}`}
            alt={`Radar at the peak of ${card.name}`}
          />
          <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden>
            <polyline
              className={c.track}
              points={card.track.map(([x, y]) => `${X(x)},${Y(y)}`).join(" ")}
              style={{ stroke: track }}
            />
            {card.points.map((p, i) =>
              p.kind === "torn" ? (
                <path
                  key={i}
                  className={c.dot}
                  d={`M${X(p.lon)},${Y(p.lat) - 20} l17,30 h-34 z`}
                  style={{
                    fill: col.torn,
                    ["--d" as string]: `${0.8 + (i / n0) * 1.6}s`,
                  }}
                />
              ) : (
                <circle
                  key={i}
                  className={c.dot}
                  cx={X(p.lon)}
                  cy={Y(p.lat)}
                  r={p.kind === "hail" ? 8 + p.mag * 5 : 9}
                  style={{
                    fill: col[p.kind],
                    ["--d" as string]: `${0.8 + (i / n0) * 1.6}s`,
                  }}
                />
              ),
            )}
          </svg>
          <span className={c.peak}>
            Peak{" "}
            {new Date(card.peak).toLocaleTimeString("en-US", {
              hour: "numeric",
              minute: "2-digit",
              timeZone: "America/Chicago",
            })}{" "}
            CT
          </span>
        </div>
        <dl className={c.stats}>
          {stats.map(([k, v], i) => (
            <div key={k} style={{ ["--d" as string]: `${1.2 + i * 0.12}s` }}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        <footer className={c.foot}>
          <b className={c.rarity}>{card.rarity}</b>
          <span>Storm of the Day · SSWX</span>
        </footer>
        <span className={c.foil} aria-hidden />
        <span className={c.glare} aria-hidden />
      </div>
      <div className={c.backFace} aria-hidden>
        {/* eslint-disable-next-line @next/next/no-img-element -- brand logo */}
        <img src="/brand/logo-primary-264.webp" alt="" />
        <b>Storm of the Day</b>
        <span className={c.foil} />
      </div>
    </div>
  );
}
