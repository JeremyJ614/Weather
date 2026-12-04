"use client";

import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import { BREAKING, inWindow, marks, type TvSettings } from "@/lib/tv/settings";
import { tvc } from "@/lib/tv/colors";
import { useColors } from "./core";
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

function Crawl({
  items,
  per,
  speed,
}: {
  items: ReactNode[];
  /** Seconds per item at normal speed. */
  per: number;
  /** The owner's speed: 0.5 slow to 2 fast. */
  speed: number;
}) {
  // Two copies side by side; the run slides one copy's width, then repeats seamlessly.
  const dur = Math.max(30, items.length * per) / speed;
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

/** "Lenoir, NC" style places, shortest first, for a grouped warning type. */
const places = (list: TvAlert[]) => {
  const all = list.map((a) => a.area).filter(Boolean);
  const head = all.slice(0, 6).join(" · ");
  return all.length > 6 ? `${head} and ${all.length - 6} more` : head;
};

/**
 * The crawls under the picture (Fix list #44, 3rd round, ticker upgrade): live warnings (one each
 * or grouped by type, a pulsing BREAKING tag for tornado warnings), the owner's scheduled
 * messages, and partners on their own row or joined into one.
 */
export function Tickers({
  alerts,
  settings,
}: {
  alerts: TvAlert[];
  settings: TvSettings;
}) {
  const t = settings.ticker;
  const colors = useColors();
  const plain = tvc(colors, "tv:alert");
  const [now, setNow] = useState({ label: "", minute: 0 });
  useEffect(() => {
    const tick = () =>
      setNow({
        label:
          t.clock === "off"
            ? ""
            : new Date().toLocaleTimeString([], {
                hour: "numeric",
                minute: "2-digit",
                hour12: t.clock !== "24",
                ...(t.tz ? { timeZone: t.tz, timeZoneName: "short" } : {}),
              }),
        minute: Math.floor(Date.now() / 60_000),
      });
    tick();
    const id = setInterval(tick, 10_000);
    return () => clearInterval(id);
  }, [t.clock, t.tz]);

  const shown = useMemo(
    () =>
      (t.alerts ? alerts : []).filter(
        (a) => !t.kinds?.length || t.kinds.includes(a.event),
      ),
    [alerts, t.alerts, t.kinds],
  );
  const breaking =
    t.breaking !== false && shown.some((a) => BREAKING.test(a.event));

  const partners = useMemo(() => {
    const items = settings.sponsors.items.filter((m) => m.on);
    // "Advertise with us": alone when there are no partners, or every loop when the owner asks.
    const ad = [
      <span key="f">
        <Rich text={settings.sponsors.fallback} />
      </span>,
      <span key="c">
        <b className={s.gold}>Contact us</b>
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
          {m.name && <b className={s.gold}>{m.name}</b>}
          {m.text && <Rich text={m.text} />}
        </span>
      ),
    );
    return settings.sponsors.always ? [...list, ...ad] : list;
  }, [settings.sponsors]);

  const top = useMemo(() => {
    // Scheduled messages come and go on the minute.
    void now.minute;
    const msgs = t.messages.filter((m) => m.on && inWindow(m));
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
    const warn = (
      event: string,
      color: string | undefined,
      text: string,
      k: string,
    ) => (
      <span key={k}>
        <b
          className={BREAKING.test(event) ? s.hot : undefined}
          style={{
            color: color ?? plain,
            textShadow: `0 0 12px ${color ?? plain}55`,
          }}
        >
          {event}
        </b>
        {text}
      </span>
    );
    let entries: ReactNode[];
    if (t.group) {
      const by = new Map<string, TvAlert[]>();
      for (const a of shown) by.set(a.event, [...(by.get(a.event) ?? []), a]);
      entries = [...by.entries()].map(([ev, list], i) =>
        warn(
          list.length > 1 ? `${ev} ×${list.length}` : ev,
          list[0].color,
          places(list),
          `g${i}`,
        ),
      );
    } else
      entries = shown.map((a, i) => warn(a.event, a.color, a.area, `a${i}`));
    const out: ReactNode[] = [];
    if (!entries.length)
      out.push(
        <span key="clear">
          <b className={s.clear}>All clear</b>
          {t.kinds?.length
            ? "None of the warnings this ticker follows are in effect right now"
            : "No warnings in effect in the lower 48 right now"}
        </span>,
        ...msgs.map((m) => msg(m)),
      );
    else {
      let mi = 0;
      entries.forEach((e, i) => {
        out.push(e);
        if (msgs.length && (i + 1) % t.every === 0)
          out.push(msg(msgs[mi % msgs.length], mi++));
      });
      if (msgs.length && mi === 0) out.push(...msgs.map((m) => msg(m)));
    }
    // One row: partners join the end of every loop.
    if (t.rows === "one")
      out.push(
        ...partners.map((p, i) => <Fragment key={`p${i}`}>{p}</Fragment>),
      );
    return out;
  }, [shown, t, partners, now.minute, plain]);

  const speed = t.speed ?? 1;
  const rows = t.rows ?? "two";
  return (
    <div
      className={s.band}
      data-font={t.font ?? "broadcast"}
      data-sep={t.sep ?? "diamond"}
      data-rows={rows}
    >
      <div className={s.row}>
        <span className={s.tag} data-breaking={breaking ? "" : undefined}>
          <span>{breaking ? "Breaking" : "SSWX"}</span>
          {now.label && <time>{now.label}</time>}
        </span>
        <Crawl items={top} per={7} speed={speed} />
      </div>
      {rows === "two" && (
        <div className={`${s.row} ${s.sponsor}`}>
          <span className={`${s.tag} ${s.partnersTag}`}>Partners</span>
          <Crawl items={partners} per={9} speed={speed} />
        </div>
      )}
    </div>
  );
}
