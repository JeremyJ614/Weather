"use client";

import { useEffect, useState } from "react";
import { RARITY, type Card } from "@/lib/stormcard/core";
import { StormCard } from "@/features/stormcard/Card";
import { pick } from "@/lib/colors/pick";
import { cardDef } from "@/lib/stormcard/style";
import { useColors, useFeed, useScene } from "../core";
import s from "./StormOfDay.module.css";

/**
 * Storm of the Day Card (W3-3) for the Social Corner: the card flies in face down, flips to
 * reveal the day's strongest storm, its rarity bursts behind it, then it sways so the foil
 * catches the light. A side panel (landscape) or caption (portrait) tells the story.
 */
export default function StormOfDay() {
  const ctx = useScene();
  const colors = useColors();
  const day = String(ctx.opt.day ?? "").trim();
  const sway = ctx.opt.sway !== "off";
  const { data } = useFeed<{ card: Card | null }>(
    `/api/tv/stormcard${/^\d{4}-\d{2}-\d{2}$/.test(day) ? `?day=${day}` : ""}`,
    600_000,
  );
  const card = data?.card ?? null;
  const [stage, setStage] = useState(0);
  // Read once per showing: the render stays pure.
  const [now] = useState(() => Date.now());
  useEffect(() => {
    if (!data) return;
    const t = [
      setTimeout(() => setStage(1), 900),
      setTimeout(() => setStage(2), 2300),
      setTimeout(() => ctx.done(), 2600),
    ];
    return () => t.forEach(clearTimeout);
  }, [data, ctx]);
  const r = card ? RARITY.indexOf(card.rarity) : 0;
  const frame = pick(colors, `card:${r}`, cardDef(`card:${r}`));

  if (data && !card)
    return (
      <div className={s.root}>
        <p className={s.empty}>
          No storm reports in the last two weeks, so there is no Storm of the
          Day card yet.
        </p>
      </div>
    );

  return (
    <div
      className={s.root}
      data-portrait={ctx.portrait || undefined}
      style={{ ["--frame" as string]: frame }}
    >
      <div className={s.bg} />
      <div className={s.rays} data-on={stage >= 2 || undefined} />
      {Array.from({ length: 18 }, (_, i) => (
        <i
          key={i}
          className={s.spark}
          style={{
            ["--x" as string]: `${(i * 53) % 100}%`,
            ["--y" as string]: `${(i * 37) % 100}%`,
            ["--d" as string]: `${(i % 6) * 0.7}s`,
          }}
        />
      ))}
      <header className={s.head}>
        <span>
          {card &&
          !day &&
          now - Date.parse(`${card.day}T12:00:00Z`) > 2 * 86400_000
            ? "Latest Storm of the Day"
            : "Storm of the Day"}
        </span>
        {card && (
          <b>
            {new Date(`${card.day}T12:00:00Z`).toLocaleDateString("en-US", {
              weekday: "long",
              month: "long",
              day: "numeric",
              timeZone: "UTC",
            })}
          </b>
        )}
      </header>
      {card && (
        <div className={s.stage} data-in={stage >= 1 || undefined}>
          <div className={s.sway} data-on={(sway && stage >= 2) || undefined}>
            <StormCard
              card={card}
              colors={colors}
              back={stage < 2}
              play={stage >= 2}
            />
          </div>
        </div>
      )}
      {card && stage >= 2 && (
        <aside className={s.story}>
          <b className={s.rarity}>{card.rarity}</b>
          <p>
            {card.torn
              ? `${card.torn} tornado report${card.torn > 1 ? "s" : ""}`
              : "No tornadoes"}
            {card.hail ? `, hail to ${card.hail.toFixed(2)} inches` : ""}
            {card.wind ? `, gusts to ${card.wind} mph` : ""}. It tracked{" "}
            {card.miles} miles across {card.states.join(", ")}, the strongest of{" "}
            {card.others + 1} storms that day.
          </p>
          <span>Collect it at weather.sswx.space/storm-card</span>
        </aside>
      )}
    </div>
  );
}
