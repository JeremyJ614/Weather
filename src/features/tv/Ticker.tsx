"use client";

import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import { marks, type TvSettings } from "@/lib/tv/settings";
import s from "./Tv.module.css";

export type TvAlert = {
  event: string;
  area: string;
  color?: string;
  states?: string[];
};

/** Colored runs from "[#hex]words[/]" marks. */
export function Rich({ text }: { text: string }) {
  return (
    <>
      {marks(text).map((r, i) =>
        r.c ? (
          <b key={i} style={{ color: r.c, textShadow: `0 0 12px ${r.c}66` }}>
            {r.t}
          </b>
        ) : (
          <Fragment key={i}>{r.t}</Fragment>
        ),
      )}
    </>
  );
}

function Crawl({ items, speed }: { items: ReactNode[]; speed: number }) {
  // Two copies side by side; the run slides one copy's width, then repeats seamlessly.
  const dur = Math.max(30, items.length * speed);
  return (
    <div className={s.track}>
      <div className={s.run} style={{ ["--dur" as string]: `${dur}s` }}>
        {items}
        {items.map((it, i) => (
          <Fragment key={`b${i}`}>{it}</Fragment>
        ))}
      </div>
    </div>
  );
}

/** The two crawls under the picture: alerts and messages, then sponsors. */
export function Tickers({
  alerts,
  settings,
}: {
  alerts: TvAlert[];
  settings: TvSettings;
}) {
  const [now, setNow] = useState("");
  useEffect(() => {
    const tick = () =>
      setNow(
        new Date().toLocaleTimeString([], {
          hour: "numeric",
          minute: "2-digit",
        }),
      );
    tick();
    const t = setInterval(tick, 10_000);
    return () => clearInterval(t);
  }, []);

  const top = useMemo(() => {
    const msgs = settings.ticker.messages.filter((m) => m.on);
    // A message repeats between alerts, so its key carries where it sits.
    const msg = (m: (typeof msgs)[number], at: number | string = 0) => (
      <span key={`m${m.id}-${at}`}>
        {m.badge && (
          <span className={s.chip} style={{ ["--c" as string]: m.badge.color }}>
            {m.badge.label}
          </span>
        )}
        <span>
          <Rich text={m.text} />
        </span>
      </span>
    );
    const al = settings.ticker.alerts ? alerts : [];
    if (!al.length)
      return [
        <span key="clear">
          <b style={{ color: "#4ade80" }}>All clear</b>
          No warnings in effect in the lower 48 right now
        </span>,
        ...msgs.map((m) => msg(m)),
      ];
    const out: ReactNode[] = [];
    let mi = 0;
    al.forEach((a, i) => {
      out.push(
        <span key={`a${i}`}>
          <b
            style={{
              color: a.color ?? "#f5c86b",
              textShadow: `0 0 12px ${a.color ?? "#f5c86b"}55`,
            }}
          >
            {a.event}
          </b>
          {a.area}
        </span>,
      );
      if (msgs.length && (i + 1) % settings.ticker.every === 0)
        out.push(msg(msgs[mi % msgs.length], mi++));
    });
    if (msgs.length && mi === 0) out.push(...msgs.map((m) => msg(m)));
    return out;
  }, [alerts, settings.ticker]);

  const bottom = useMemo(() => {
    const items = settings.sponsors.items.filter((m) => m.on);
    // "Advertise with us": alone when there are no partners, or every loop when the owner asks.
    const ad = [
      <span key="f">
        <Rich text={settings.sponsors.fallback} />
      </span>,
      <span key="c">
        <b style={{ color: "#f5c86b" }}>Contact us</b>
        {settings.sponsors.contact}
      </span>,
    ];
    if (!items.length) return ad;
    const list = items.map((m) =>
      m.kind === "logo" ? (
        <span key={m.id}>
          {/* eslint-disable-next-line @next/next/no-img-element -- sponsor logos come from Storage */}
          <img
            src={m.src}
            alt={m.name ?? "Sponsor"}
            className={s.logo}
            loading="lazy"
            decoding="async"
          />
          {m.text && <Rich text={m.text} />}
        </span>
      ) : (
        <span key={m.id}>
          {m.name && <b style={{ color: "#f5c86b" }}>{m.name}</b>}
          {m.text && <Rich text={m.text} />}
        </span>
      ),
    );
    return settings.sponsors.always ? [...list, ...ad] : list;
  }, [settings.sponsors]);

  return (
    <div className={s.band} data-font={settings.ticker.font ?? "broadcast"}>
      <div className={s.row}>
        <span className={s.tag}>
          <span>SSWX</span>
          <time>{now}</time>
        </span>
        <Crawl items={top} speed={7} />
      </div>
      <div className={`${s.row} ${s.sponsor}`}>
        <span className={s.tag} style={{ ["--tagc" as string]: "#59e0c2" }}>
          Partners
        </span>
        <Crawl items={bottom} speed={9} />
      </div>
    </div>
  );
}
