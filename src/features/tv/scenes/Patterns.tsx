"use client";

import { useEffect, useMemo } from "react";
import { useColors, useFeed, useScene } from "../core";
import { pick } from "@/lib/colors/pick";
import b from "./Boards.module.css";

type Recap = {
  label: string;
  from: string;
  to: string;
  torn: number;
  hail: number;
  wind: number;
  series: { day: string; torn: number; hail: number; wind: number }[];
  summary: { story?: string } | null;
  topStates?: [string, number][];
};

/** A Weather Patterns recap (yesterday, the week, the month or the year): counts, the daily bars and the story. */
export default function Patterns() {
  const ctx = useScene();
  const colors = useColors();
  const period = String(ctx.opt.period ?? "week");
  const { data } = useFeed<Recap>(
    `/api/patterns/recap?period=${period}`,
    1_800_000,
  );
  useEffect(() => {
    if (data) ctx.done();
    // ctx.done is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);
  const C = {
    torn: pick(colors, "report:tornado", "#ef4444"),
    hail: pick(colors, "report:hail", "#e8bb4d"),
    wind: pick(colors, "report:wind", "#c084fc"),
  };
  const story = useMemo(() => {
    const t = data?.summary?.story ?? "";
    // Two paragraphs fit a TV screen; keep whole sentences.
    const paras = t
      .split(/\n+/)
      .filter(Boolean)
      .slice(0, ctx.portrait ? 1 : 2);
    return paras.map((p) =>
      p.length > 520
        ? p.slice(0, p.lastIndexOf(". ", 520) + 1) || p.slice(0, 520)
        : p,
    );
  }, [data, ctx.portrait]);
  if (!data) return null;
  const max = Math.max(1, ...data.series.map((d) => d.torn + d.hail + d.wind));
  const days =
    data.series.length > 62
      ? data.series.filter(
          (_, i) => i % Math.ceil(data.series.length / 60) === 0,
        )
      : data.series;
  return (
    <div className={b.board}>
      <div className={b.tiles}>
        {(
          [
            ["torn", "Tornado reports"],
            ["hail", "Hail reports"],
            ["wind", "Wind reports"],
          ] as const
        ).map(([k, label], i) => (
          <div
            key={k}
            className={b.tile}
            style={{
              ["--c" as string]: C[k],
              animationDelay: `${0.15 + i * 0.08}s`,
            }}
          >
            <small>{label}</small>
            <b>{data[k].toLocaleString()}</b>
            <em>{data.label}</em>
          </div>
        ))}
      </div>
      <div className={b.split}>
        <div className={b.panel}>
          <div className={b.head}>Reports by day</div>
          <div className={b.bars}>
            {days.map((d, i) => {
              const tot = d.torn + d.hail + d.wind;
              const c = d.torn ? C.torn : d.hail >= d.wind ? C.hail : C.wind;
              return (
                <span key={d.day}>
                  <i
                    style={{
                      height: `${Math.max(2, (tot / max) * 100)}%`,
                      ["--c" as string]: c,
                      animationDelay: `${0.4 + i * 0.02}s`,
                    }}
                  />
                </span>
              );
            })}
          </div>
          {data.topStates?.length ? (
            <p
              style={{
                marginTop: "calc(var(--u) * 14)",
                fontSize: "calc(var(--u) * 20)",
                color: "rgb(244 239 226 / .75)",
              }}
            >
              Most reports:{" "}
              {data.topStates
                .slice(0, 5)
                .map(([s, n]) => `${s} ${n}`)
                .join(" · ")}
            </p>
          ) : null}
        </div>
        <div className={`${b.panel} ${b.story}`}>
          {story.length ? (
            story.map((p, i) => <p key={i}>{p}</p>)
          ) : (
            <p>The recap is being written. Check back soon.</p>
          )}
        </div>
      </div>
    </div>
  );
}
