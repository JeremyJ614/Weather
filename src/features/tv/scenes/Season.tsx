"use client";

import { useEffect } from "react";
import { useFeed, useScene } from "../core";
import b from "./Boards.module.css";

type Tile = {
  id: string;
  label: string;
  value: string;
  sub: string;
  tone: "neutral" | "up" | "down" | "hot";
};
type Out = { season: { year: number; tiles: Tile[] } | null };
const TONE = {
  neutral: "#f5c86b",
  up: "#ff7a3d",
  down: "#7cc4ff",
  hot: "#ff3b6b",
};

/** Weather Patterns' "Season so far": the year's tiles as a broadcast board. */
export default function Season() {
  const ctx = useScene();
  const { data } = useFeed<Out>("/api/tv/season", 1_800_000);
  useEffect(() => {
    if (data) ctx.done();
    // ctx.done is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);
  if (!data) return null;
  const tiles = data.season?.tiles.slice(0, ctx.portrait ? 8 : 12) ?? [];
  return (
    <div className={b.board}>
      {tiles.length === 0 ? (
        <p className={b.story}>
          The season&apos;s numbers are being counted. Check back soon.
        </p>
      ) : (
        <div className={b.tiles}>
          {tiles.map((t, i) => (
            <div
              key={t.id}
              className={b.tile}
              style={{
                ["--c" as string]: TONE[t.tone],
                animationDelay: `${0.1 + i * 0.06}s`,
              }}
            >
              <small>{t.label}</small>
              <b>{t.value}</b>
              <em>{t.sub}</em>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
