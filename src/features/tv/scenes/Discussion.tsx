"use client";

import { useMemo, type ReactNode } from "react";
import { useWeather } from "@/features/weather/useWeather";
import { officeName, rawBlocks } from "@/lib/afd/raw";
import { useFeed, useScene } from "../core";
import { Board, Empty, Panel, Where, useDone, usePlace } from "./PlaceKit";
import p from "./Place.module.css";

/**
 * The forecast discussion in plain words (Jay's Social Corner): the National Weather Service
 * office's latest discussion, rewritten for everyday people (the same text as the Forecast
 * Discussion page's Simplified tab). When that is not available the NWS key messages stand in,
 * and the screen says so.
 */
type Sec = {
  head: string;
  items: ({ bullet: boolean; text: string } | null)[];
};

const bold = (t: string): ReactNode =>
  t
    .split(/\*\*(.+?)\*\*/g)
    .map((x, i) => (i % 2 ? <strong key={i}>{x}</strong> : x));

function parse(md: string): Sec[] {
  const out: Sec[] = [];
  for (const raw of md.split("\n")) {
    const l = raw.trim();
    if (!l) continue;
    const h = /^#{1,3}\s+(.+)$/.exec(l);
    if (h) {
      out.push({ head: h[1].replace(/\*\*/g, ""), items: [] });
      continue;
    }
    if (!out.length) out.push({ head: "Summary", items: [] });
    const bl = /^[-*]\s+(.+)$/.exec(l);
    out.at(-1)!.items.push({ bullet: !!bl, text: bl ? bl[1] : l });
  }
  return out.filter((s) => s.items.length);
}

function Prose({ items }: { items: Sec["items"] }) {
  const parts: ReactNode[] = [];
  let list: string[] = [];
  const flush = () => {
    if (list.length)
      parts.push(
        <ul key={`u${parts.length}`}>
          {list.map((t, i) => (
            <li key={i}>{bold(t)}</li>
          ))}
        </ul>,
      );
    list = [];
  };
  for (const it of items) {
    if (!it) continue;
    if (it.bullet) list.push(it.text);
    else {
      flush();
      parts.push(<p key={`p${parts.length}`}>{bold(it.text)}</p>);
    }
  }
  flush();
  return <div className={p.prose}>{parts}</div>;
}

export default function Discussion() {
  const ctx = useScene();
  const pl = usePlace();
  const look = String(ctx.opt.look ?? "cards");
  const place = useMemo(() => ({ lat: pl.lat, lon: pl.lon }), [pl.lat, pl.lon]);
  const w = useWeather(place);
  const office = w.data?.place.office ?? null;
  const simple = useFeed<{ simplified: string }>(
    office ? `/api/afd/simple?office=${office}` : null,
    900_000,
  );
  const std = useFeed<{ issued: string; text: string }>(
    office ? `/api/afd?office=${office}` : null,
    900_000,
  );
  const tz = w.data?.place.timeZone;
  const ready =
    !!office && (!!simple.data || simple.failed) && (!!std.data || std.failed);
  useDone(ready || !!w.error);

  const plain = useMemo(
    () => (simple.data ? parse(simple.data.simplified) : []),
    [simple.data],
  );
  const key = useMemo(() => {
    if (!std.data) return [];
    const blocks = rawBlocks(std.data.text);
    const out: Sec[] = [];
    const km = blocks.find((x) => /KEY MESSAGES/i.test(x.title));
    if (km) {
      const items: Sec["items"] = [];
      let cur = "";
      for (const l of km.lines) {
        const t = l.trim();
        if (/^[-*]\s/.test(t)) {
          if (cur) items.push({ bullet: true, text: cur });
          cur = t.replace(/^[-*]\s+/, "");
        } else if (t && cur) cur += ` ${t}`;
        else if (!t && cur) {
          items.push({ bullet: true, text: cur });
          cur = "";
        }
      }
      if (cur) items.push({ bullet: true, text: cur });
      if (items.length) out.push({ head: "Key messages", items });
    }
    // The opening of each forecast period, in the office's own words.
    for (const x of blocks) {
      if (!/^(NEAR TERM|SHORT TERM|LONG TERM|SYNOPSIS)/i.test(x.title))
        continue;
      const text = x.lines
        .filter((l) => l.trim() && !/^\(.*\)$|^Issued at/i.test(l.trim()))
        .join(" ")
        .replace(/\s+/g, " ")
        .replace(/^\.[A-Z][A-Z /]*\.{2,}\s*/, "")
        .replace(/\s*&&.*$/, "")
        .trim();
      if (!text) continue;
      const cut = text.slice(0, 380);
      const end = cut.lastIndexOf(". ");
      out.push({
        head: x.title.replace(/\b\w/g, (c, i, all) =>
          i === 0 ? c : all[i - 1] === " " ? c : c.toLowerCase(),
        ),
        items: [
          {
            bullet: false,
            text:
              text.length > 380
                ? `${cut.slice(0, end > 120 ? end + 1 : 380)}${end > 120 ? "" : "…"}`
                : text,
          },
        ],
      });
    }
    return out;
  }, [std.data]);

  if (!ready)
    return w.error ? (
      <Empty
        title="No discussion here"
        text="The forecast office for this place could not be found."
      />
    ) : null;
  const secs = plain.length ? plain : key;
  if (!secs.length)
    return (
      <Empty
        title="Discussion unavailable"
        text="The National Weather Service office has not published a discussion we can read right now."
      />
    );
  const name = std.data ? officeName(std.data.text) : null;
  const issued = std.data
    ? new Date(std.data.issued).toLocaleString("en-US", {
        weekday: "short",
        hour: "numeric",
        minute: "2-digit",
        timeZone: tz,
      })
    : null;
  const foot = (
    <p className={p.note}>
      {name ? `NWS ${name}` : `NWS ${office}`}
      {issued ? ` · issued ${issued}` : ""}
      {plain.length
        ? " · rewritten in plain words by AI from the official discussion"
        : " · the plain-words version is not ready, so this is the office's own wording"}
    </p>
  );
  if (look === "reader") {
    const [first, ...more] = secs;
    return (
      <Board>
        <Where label={pl.label} />
        <div className={`${p.hero} ${p.lead}`}>
          <small>{first.head}</small>
          <Prose items={first.items} />
        </div>
        {more.length > 0 && (
          <div className={p.grid2}>
            {more.map((s) => (
              <Panel key={s.head} head={s.head}>
                <Prose items={s.items} />
              </Panel>
            ))}
          </div>
        )}
        {foot}
      </Board>
    );
  }
  return (
    <Board>
      <Where label={pl.label} />
      <div className={p.grid2}>
        {secs.map((s) => (
          <Panel key={s.head} head={s.head}>
            <Prose items={s.items} />
          </Panel>
        ))}
      </div>
      {foot}
    </Board>
  );
}
