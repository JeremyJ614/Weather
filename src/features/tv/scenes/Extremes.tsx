"use client";

import { useEffect } from "react";
import { RECORD_LABEL } from "@/lib/extremes/records";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useScene } from "../core";
import b from "./Boards.module.css";

type St = { name: string; st: string; value: number } | null;
type Rec = {
  type: keyof typeof RECORD_LABEL;
  place: string;
  st: string;
  value: string;
  unit: string;
  old: string | null;
  oldYear: string | null;
  tied: boolean;
  day: string;
};
type Out = {
  now: Record<"hot" | "cold" | "gust" | "humid" | "pressure", St> | null;
  records: Rec[];
};

const TILES = [
  ["hot", "Hottest now", "tv:ext:hot", (v: number) => `${Math.round(v)}°`],
  ["cold", "Coldest now", "tv:ext:cold", (v: number) => `${Math.round(v)}°`],
  [
    "gust",
    "Strongest wind",
    "tv:ext:gust",
    (v: number) => `${Math.round(v)} mph`,
  ],
  [
    "humid",
    "Most humid",
    "tv:ext:humid",
    (v: number) => `${Math.round(v)}° dew`,
  ],
  [
    "pressure",
    "Lowest pressure",
    "tv:ext:pressure",
    (v: number) => `${v.toFixed(1)} mb`,
  ],
] as const;
/** Record types and their TV color keys (Admin → Weather Center TV → Colors). */
const REC_KEY = (type: string) => `tv:rec:${type}`;

/** Climate Extremes: the country's five extremes right now and the week's five biggest records. */
export default function Extremes() {
  const ctx = useScene();
  const colors = useColors();
  const { data } = useFeed<Out>("/api/tv/extremes", 600_000);
  useEffect(() => {
    if (data) ctx.done();
    // ctx.done is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);
  if (!data) return null;
  return (
    <div className={b.board}>
      <div className={b.tiles}>
        {TILES.map(([k, label, key, fmt], i) => {
          const c = tvc(colors, key);
          const s = data.now?.[k];
          return (
            <div
              key={k}
              className={b.tile}
              style={{
                ["--c" as string]: c,
                animationDelay: `${0.15 + i * 0.08}s`,
              }}
            >
              <small>{label}</small>
              <b>{s ? fmt(s.value) : "–"}</b>
              <span>{s ? `${s.name}, ${s.st}` : "No reading"}</span>
            </div>
          );
        })}
      </div>
      <div className={b.panel}>
        <div className={b.head}>Biggest records this week</div>
        <div className={b.rows}>
          {data.records.length === 0 && (
            <p style={{ fontSize: "calc(var(--u) * 22)" }}>
              No records reported this week.
            </p>
          )}
          {data.records.map((r, i) => (
            <div
              key={r.place + r.day + r.type}
              className={b.row}
              style={{
                ["--c" as string]: tvc(colors, REC_KEY(r.type)),
                animationDelay: `${0.5 + i * 0.09}s`,
              }}
            >
              <i>{i + 1}</i>
              <span>
                <b>
                  {RECORD_LABEL[r.type]} · {r.place}, {r.st}
                </b>
                <small>
                  {r.tied ? "Tied" : "Broke"}{" "}
                  {r.old
                    ? `${r.old}${r.unit === "in" ? '"' : "°"}`
                    : "the old mark"}
                  {r.oldYear ? ` from ${r.oldYear}` : ""} ·{" "}
                  {new Date(`${r.day}T12:00:00Z`).toLocaleDateString("en-US", {
                    weekday: "short",
                    month: "short",
                    day: "numeric",
                    timeZone: "UTC",
                  })}
                </small>
              </span>
              <em>
                {r.value}
                {r.unit === "in" ? '"' : "°"}
              </em>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
