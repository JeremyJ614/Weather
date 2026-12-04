"use client";

import { useEffect } from "react";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useScene } from "../core";
import b from "./Boards.module.css";

type Tile = {
  id: string;
  label: string;
  value: string;
  sub: string;
  tone: "neutral" | "up" | "down" | "hot";
};
type Out = { season: { year: number; tiles: Tile[] } | null };

/** Weather Patterns' "Season so far": the year's tiles as a broadcast board. */
export default function Season() {
  const ctx = useScene();
  const colors = useColors();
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
                ["--c" as string]: tvc(colors, `tv:season:${t.tone}`),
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
