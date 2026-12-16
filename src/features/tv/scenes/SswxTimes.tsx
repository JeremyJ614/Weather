"use client";

import { useEffect, type ReactNode } from "react";
import {
  SECTION_KINDS,
  type Edition,
  type SectionKind,
  type Sections,
} from "@/lib/times/check";
import { useFeed, useScene } from "../core";
import t from "./Times.module.css";

const L48 = "-125,24,-66,50";
/** Seconds the front page holds before the first page turn, and each inside page after it. */
const FRONT = 9;
const PAGE = 5.5;
const SECTION: Record<SectionKind, string> = {
  storms: "Storm Desk",
  warnings: "The Warning Board",
  extremes: "Hot & Cold",
  records: "The Record Book",
  outlook: "Today's Outlook",
  radar: "Radar Gallery",
};
const RISKS = ["TSTM", "MRGL", "SLGT", "ENH", "MDT", "HIGH"];
const RISK_NAME: Record<string, string> = {
  TSTM: "Thunder",
  MRGL: "Marginal",
  SLGT: "Slight",
  ENH: "Enhanced",
  MDT: "Moderate",
  HIGH: "High",
};
const RISK_LINE: Record<string, string> = {
  TSTM: "Thunderstorms are possible, but severe ones are not expected.",
  MRGL: "Isolated severe storms are possible.",
  SLGT: "Scattered severe storms are possible.",
  ENH: "Numerous severe storms are possible.",
  MDT: "Widespread severe storms are likely.",
  HIGH: "A widespread severe weather outbreak is expected.",
};

/** The inside pages the owner chose (Admin → Social Corner), in order, skipping repeats. */
function chosenPages(opt: Record<string, unknown>): SectionKind[] {
  const out: SectionKind[] = [];
  for (const k of ["p2", "p3", "p4", "p5"]) {
    const v = String(opt[k] ?? "none") as SectionKind;
    if (SECTION_KINDS.includes(v) && !out.includes(v)) out.push(v);
  }
  return out;
}

/** Ink bars, longest first, on one scale. */
function Bars({ rows }: { rows: [string, number][] }) {
  const top = Math.max(1, ...rows.map((r) => r[1]));
  return (
    <ol className={t.bars}>
      {rows.map(([k, v], i) => (
        <li key={k} style={{ ["--n" as string]: i }}>
          <span>{k}</span>
          <i style={{ transform: `scaleX(${Math.max(0.02, v / top)})` }} />
          <b>{v}</b>
        </li>
      ))}
    </ol>
  );
}

function Inside({
  kind,
  x,
  day,
  date,
  no,
  n,
}: {
  kind: SectionKind;
  x: Sections;
  day: string;
  date: string;
  no: number;
  n: number;
}) {
  const r = x.reports;
  const total = r ? r.torn + r.hail + r.wind : 0;
  const w = x.warn;
  const wt = w ? w.TO + w.SV + w.FF : 0;
  let body: ReactNode;
  let head: string;
  if (kind === "storms") {
    head = total
      ? `${total} storm reports from coast to coast`
      : "A quiet day on the storm front";
    body = (
      <div className={t.cols}>
        <div className={t.trio}>
          {[
            ["Tornado", r?.torn ?? 0],
            ["Hail", r?.hail ?? 0],
            ["Wind", r?.wind ?? 0],
          ].map(([k, v]) => (
            <div key={k as string}>
              <b>{v}</b>
              <span>{k} reports</span>
            </div>
          ))}
        </div>
        <div>
          <h5>Most reports by state</h5>
          {x.states.length ? (
            <Bars rows={x.states} />
          ) : (
            <p>No state sent in a severe report.</p>
          )}
        </div>
        <div className={t.facts}>
          {x.hail && (
            <p>
              <em>Largest hail</em>
              <b>{x.hail.in}&quot;</b>
              {x.hail.where}
            </p>
          )}
          {x.gust && (
            <p>
              <em>Strongest storm gust</em>
              <b>{x.gust.mph} mph</b>
              {x.gust.where}
            </p>
          )}
          <p className={t.note}>
            Storm reports are preliminary and come from spotters, chasers and
            officials through the Storm Prediction Center.
          </p>
        </div>
      </div>
    );
  } else if (kind === "warnings") {
    head = wt
      ? `${wt} warnings went out from the Weather Service`
      : "No storm warnings were needed";
    body = (
      <div className={t.cols}>
        <div className={t.trio}>
          {[
            ["Tornado", w?.TO ?? 0],
            ["Severe storm", w?.SV ?? 0],
            ["Flash flood", w?.FF ?? 0],
          ].map(([k, v]) => (
            <div key={k as string}>
              <b>{v}</b>
              <span>{k} warnings</span>
            </div>
          ))}
        </div>
        <div>
          <h5>The share of the day</h5>
          <Bars
            rows={[
              ["Tornado", w?.TO ?? 0],
              ["Severe", w?.SV ?? 0],
              ["Flood", w?.FF ?? 0],
            ]}
          />
        </div>
        <p className={t.note}>
          Counted from 7 AM to 7 AM Eastern, one count per warning even when it
          was updated or extended.
        </p>
      </div>
    );
  } else if (kind === "extremes") {
    head =
      x.hot[0] && x.cold[0]
        ? `A ${x.hot[0].v - x.cold[0].v} degree spread across the lower 48`
        : "Hot and cold corners of the country";
    body = (
      <div className={t.duo}>
        {(
          [
            ["Warmest", x.hot],
            ["Coldest", x.cold],
          ] as const
        ).map(([k, list]) => (
          <div key={k}>
            <h5>{k} as we went to press</h5>
            <ol className={t.rank}>
              {list.map((h, i) => (
                <li key={i} style={{ ["--n" as string]: i }}>
                  <b>{h.v}°</b>
                  <span>{h.where}</span>
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
    );
  } else if (kind === "records") {
    head = x.recordCount
      ? `${x.recordCount} daily records set or tied`
      : "No daily records fell";
    body = x.records.length ? (
      <ol className={t.rank} data-wide>
        {x.records.map((rec, i) => (
          <li key={i} style={{ ["--n" as string]: i }}>
            <b>{rec.value}</b>
            <span>
              <em>{rec.label}</em> {rec.where}
            </span>
          </li>
        ))}
      </ol>
    ) : (
      <p className={t.note}>
        No station set or tied a daily record on this day. The record book
        rests.
      </p>
    );
  } else if (kind === "outlook") {
    head = x.risk
      ? `Today: ${/^[AEIOU]/.test(RISK_NAME[x.risk]) ? "an" : "a"} ${RISK_NAME[x.risk]} risk at the top`
      : "Today's outlook";
    body = (
      <div className={t.cols}>
        <ol className={t.ladder}>
          {RISKS.map((k) => (
            <li key={k} data-on={k === x.risk || undefined}>
              {RISK_NAME[k]}
            </li>
          ))}
        </ol>
        <p className={t.lede}>
          {x.risk
            ? `The Storm Prediction Center's outlook for today tops out at the ${RISK_NAME[x.risk]} level. ${RISK_LINE[x.risk]}`
            : "The Storm Prediction Center's outlook was not available when this edition went to press."}
        </p>
        <p className={t.note}>
          The full outlook, with the SSWX probability engine beside it, is on
          the SPC &amp; Probability page at Weather.SSWX.Space.
        </p>
      </div>
    );
  } else {
    head = "The day in radar";
    const frames = [18, 23, 28].map((h) => {
      const at = new Date(Date.parse(`${day}T00:00:00Z`) + h * 3600_000);
      return {
        ts: at
          .toISOString()
          .replace(/[-:TZ]/g, "")
          .slice(0, 12),
        label: at.toLocaleTimeString("en-US", {
          hour: "numeric",
          timeZone: "America/Chicago",
        }),
      };
    });
    body = (
      <div className={t.gallery}>
        {frames.map((f, i) => (
          <figure key={f.ts} style={{ ["--n" as string]: i }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- same origin radar archive image */}
            <img
              src={`/api/tv/stormcard/radar?ts=${f.ts}&bbox=${L48}&w=900&h=420`}
              alt={`National radar at ${f.label} Central`}
            />
            <figcaption>{f.label} Central</figcaption>
          </figure>
        ))}
      </div>
    );
  }
  return (
    <article
      className={t.paper}
      data-inside
      style={{ ["--at" as string]: `${FRONT + n * PAGE}s`, zIndex: n + 2 }}
    >
      <header className={t.secmast}>
        <span>The SSWX Times</span>
        <b>
          Section {String.fromCharCode(66 + n)} · {SECTION[kind]}
        </b>
        <span>
          {date} · No. {no}
        </span>
      </header>
      <h2 className={t.sechead}>{head}</h2>
      <div className={t.sec} data-kind={kind}>
        {body}
      </div>
      <footer className={t.foot}>Page {n + 2}</footer>
    </article>
  );
}

/**
 * Fix list 13: after the front page the paper turns to the inside sections the owner picked
 * (storm desk, warning board, hot and cold, record book, today's outlook, radar gallery).
 *
 * The SSWX Times (W3-11): yesterday's weather as a broadsheet front page. Masthead with the date
 * and issue number, a big headline, the national radar as the lead photo, three stories written
 * from the data (every number checked against the facts) and a weather box. The paper spins in
 * like an old newsreel, then the camera drifts across it.
 */
export default function SswxTimes() {
  const ctx = useScene();
  const spin = ctx.opt.spin !== "off";
  const { data } = useFeed<Edition>("/api/tv/times", 1800_000);
  const pages = chosenPages(ctx.opt);
  useEffect(() => {
    if (!data) return;
    const id = setTimeout(() => ctx.done(), spin ? 2600 : 600);
    return () => clearTimeout(id);
  }, [data, ctx, spin]);
  if (!data) return <div className={t.root} />;
  const date = new Date(`${data.day}T12:00:00Z`).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
  return (
    <div className={t.root} data-portrait={ctx.portrait || undefined}>
      <div className={t.desk} />
      <article className={t.paper} data-spin={spin || undefined}>
        <header className={t.mast}>
          <div className={t.ears}>
            <span>No. {data.no}</span>
            <span>Weather.SSWX.Space</span>
            <span>Free edition</span>
          </div>
          <h1>The SSWX Times</h1>
          <div className={t.rule}>
            <span>{date}</span>
            <span>All the weather fit to print</span>
            <span>Morning edition</span>
          </div>
        </header>
        <h2 className={t.headline}>{data.headline}</h2>
        {data.deck && <p className={t.deck}>{data.deck}</p>}
        <div className={t.body}>
          <figure className={t.photo}>
            {/* eslint-disable-next-line @next/next/no-img-element -- same origin radar archive image */}
            <img
              src={`/api/tv/stormcard/radar?ts=${data.image.ts}&bbox=${L48}&w=1200&h=560`}
              alt="National radar"
            />
            <figcaption>{data.image.caption}</figcaption>
          </figure>
          {data.stories.map((s, i) => (
            <section
              key={i}
              className={t.story}
              data-lead={i === 0 || undefined}
            >
              <span className={t.kicker}>{s.kicker}</span>
              <h3>{s.title}</h3>
              <p>{s.body}</p>
            </section>
          ))}
          <aside className={t.box}>
            <h4>The weather box</h4>
            <dl>
              {data.box.map((b) => (
                <div key={b.label}>
                  <dt>{b.label}</dt>
                  <dd>
                    <b>{b.value}</b>
                    {b.where && <em>{b.where}</em>}
                  </dd>
                </div>
              ))}
            </dl>
          </aside>
        </div>
        <footer className={t.foot}>
          {data.by === "ai"
            ? "Written by the SSWX AI desk from Storm Prediction Center reports, Weather Service warnings and records, and live station data. Every number is checked against the data."
            : "Compiled by the SSWX desk from Storm Prediction Center reports, Weather Service warnings and records, and live station data."}
        </footer>
      </article>
      {data.x &&
        pages.map((k, n) => (
          <Inside
            key={k}
            kind={k}
            x={data.x!}
            day={data.day}
            date={date}
            no={data.no}
            n={n}
          />
        ))}
    </div>
  );
}
