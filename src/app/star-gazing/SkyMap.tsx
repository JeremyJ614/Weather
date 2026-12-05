"use client";

import { useEffect, useState } from "react";
import { Pause, Play } from "lucide-react";
import { UsMap } from "@/features/maps/UsMap";
import { unproject } from "@/lib/map/usAlbers";
import type { SkyGrid } from "@/lib/sky/gridCore";
import { SKY_BANDS } from "@/lib/sky/score";
import type { nightCard } from "./StarsView";
import s from "./Stars.module.css";

/** The national sky map tab, split from the page so it loads after the page's first paint. */
const hr = (d: Date) => d.toLocaleTimeString("en-US", { hour: "numeric" });
const day = (d: Date) => d.toLocaleDateString("en-US", { weekday: "short" });

export function SkyMap({
  g,
  c,
  onPick,
  night,
}: {
  g: SkyGrid | "error" | null;
  c: (k: string) => string;
  onPick: (p: { lat: number; lon: number }) => void;
  night: () => ReturnType<typeof nightCard>;
}) {
  const [view, setView] = useState<"tonight" | "tomorrow" | "hour">("tonight");
  const [hi, setHi] = useState(0);
  const [playing, setPlaying] = useState(false);
  const grid = g && g !== "error" ? g : null;
  const steps = grid?.scores[0]?.length ?? 1;
  // Play walks the hours and loops; leaving "By hour" stops it.
  useEffect(() => {
    if (!playing || view !== "hour") return;
    const t = setInterval(() => setHi((h) => (h + 1) % steps), 900);
    return () => clearInterval(t);
  }, [playing, view, steps]);
  const stops: { at: number; color: string }[] = [...SKY_BANDS]
    .reverse()
    .map((b) => ({ at: b.min, color: c(b.key) }));
  stops.push({ at: 100, color: c("pristine") });
  const stopKey = stops.map((x) => x.color).join();
  const [img, setImg] = useState<{ key: string; url: string | null } | null>(
    null,
  );
  const key = grid ? `${grid.t0}${view}${hi}${stopKey}` : "";
  useEffect(() => {
    if (!grid) return;
    const n = grid.lons.length;
    const val = (i: number, j: number) => {
      const k = i * n + j;
      return view === "tonight"
        ? grid.tonight[k]
        : view === "tomorrow"
          ? grid.tomorrow[k]
          : (grid.scores[k]?.[hi] ?? null);
    };
    // Paint after the frame so tab switches stay smooth; the painter loads with the first map.
    let live = true;
    let id = 0;
    void import("@/features/sky/raster").then(({ rasterize }) => {
      if (!live) return;
      id = requestAnimationFrame(() =>
        setImg({ key, url: rasterize(grid.lats, grid.lons, val, stops) }),
      );
    });
    return () => {
      live = false;
      cancelAnimationFrame(id);
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps -- key covers grid, view, hour and colors
  const t = grid ? new Date(Date.parse(grid.t0) + hi * 3600_000) : null;
  const title =
    view === "tonight"
      ? "Stargazing tonight · best two dark hours"
      : view === "tomorrow"
        ? "Stargazing tomorrow night · best two dark hours"
        : `Stargazing at ${t ? `${day(t)} ${hr(t)}` : ""}`;
  return (
    <div className="grid gap-3" data-embed-part>
      <div className={s.pills} role="group" aria-label="When">
        {(
          [
            ["tonight", "Tonight"],
            ["tomorrow", "Tomorrow night"],
            ["hour", "By hour"],
          ] as const
        ).map(([k, l]) => (
          <button
            key={k}
            type="button"
            aria-pressed={k === view}
            onClick={() => {
              setView(k);
              setPlaying(false);
            }}
          >
            {l}
          </button>
        ))}
      </div>
      {view === "hour" && grid && (
        <div className={s.scrub}>
          <button
            type="button"
            className={s.play}
            aria-label={playing ? "Pause" : "Play the hours"}
            onClick={() => setPlaying((p) => !p)}
          >
            {playing ? <Pause aria-hidden /> : <Play aria-hidden />}
          </button>
          <input
            type="range"
            min={0}
            max={(grid.scores[0]?.length ?? 1) - 1}
            value={hi}
            onChange={(e) => {
              setPlaying(false);
              setHi(+e.target.value);
            }}
            aria-label="Hour"
          />
          <b>{t ? `${day(t)} ${hr(t)}` : ""}</b>
        </div>
      )}
      <UsMap
        title={title}
        legend={SKY_BANDS.map((b) => ({
          label: `${b.label} ${b.min}+`,
          color: c(b.key),
        }))}
        status={!g ? "loading" : g === "error" ? "error" : "ready"}
        file={`sswx-stargazing-${view}`}
        card={async (map) => {
          const { starsCard } = await import("./share");
          return starsCard({
            map,
            accent: c("excellent"),
            title,
            legend: SKY_BANDS.map(
              (b) => [`${b.label} ${b.min}+`, c(b.key)] as [string, string],
            ),
            night: night(),
          });
        }}
        onTap={(x, y) => onPick(unproject(x, y))}
      >
        {img?.key === key && img.url && (
          <image
            href={img.url}
            x={0}
            y={0}
            width={975}
            height={610}
            preserveAspectRatio="none"
          />
        )}
      </UsMap>
      <p className={s.muted}>
        Lower 48. Tap anywhere on the map to see that spot&apos;s night above.
      </p>
      {g === "error" && (
        <p className={s.muted}>
          The national sky forecast isn&apos;t answering right now. Try again
          soon.
        </p>
      )}
    </div>
  );
}
