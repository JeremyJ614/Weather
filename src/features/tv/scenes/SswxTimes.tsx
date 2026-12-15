"use client";

import { useEffect } from "react";
import type { Edition } from "@/lib/times/check";
import { useFeed, useScene } from "../core";
import t from "./Times.module.css";

const L48 = "-125,24,-66,50";

/**
 * The SSWX Times (W3-11): yesterday's weather as a broadsheet front page. Masthead with the date
 * and issue number, a big headline, the national radar as the lead photo, three stories written
 * from the data (every number checked against the facts) and a weather box. The paper spins in
 * like an old newsreel, then the camera drifts across it.
 */
export default function SswxTimes() {
  const ctx = useScene();
  const spin = ctx.opt.spin !== "off";
  const { data } = useFeed<Edition>("/api/tv/times", 1800_000);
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
    </div>
  );
}
