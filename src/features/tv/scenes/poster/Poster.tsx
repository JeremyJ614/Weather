"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { PageWords } from "../../capture";
import { useScene } from "../../core";
import { Hud, type HudCtx } from "../video/clip";
import { Sheets, type Fonts, type P } from "./kit";
import s from "./Poster.module.css";

const FACES: [keyof Fonts, string, string, number][] = [
  ["display", "--ff-barlowc", "sans-serif", 800],
  ["mono", "--ff-jetbrains", "monospace", 700],
  ["body", "--ff-dmsans", "system-ui, sans-serif", 600],
  ["serif", "--ff-playfair", "Georgia, serif", 700],
  ["slab", "--ff-alfaslab", "Georgia, serif", 400],
  ["roman", "--ff-cinzel", "Georgia, serif", 700],
];

/** The faces a poster uses, once this device has them (or after three seconds without). */
function useFaces(): Fonts | null {
  const [fonts, setFonts] = useState<Fonts | null>(null);
  useEffect(() => {
    let on = true;
    const cs = getComputedStyle(document.documentElement);
    const all = Object.fromEntries(
      FACES.map(([k, v, back]) => [
        k,
        `${cs.getPropertyValue(v).trim() || back}, ${back}`,
      ]),
    ) as Fonts;
    const go = () => on && setFonts(all);
    const t = setTimeout(go, 3000);
    void Promise.all(
      FACES.flatMap(([k, , , w]) =>
        (k === "display" ? [600, 700, w] : [w]).map((x) =>
          document.fonts.load(`${x} 40px ${all[k]}`, "Ag 09°").catch(() => []),
        ),
      ),
    ).then(go);
    return () => {
      on = false;
      clearTimeout(t);
    };
  }, []);
  return fonts;
}

export const speedOf = (o: Record<string, unknown>) => {
  const n = Number(o.speed);
  return n >= 0.5 && n <= 2.5 ? n : 1;
};

/**
 * One poster (upgrade 12.2): waits for its data and its lettering, plays its opening, then rests
 * with a little life in it. It says "drawn" only once the opening is over, so a picture taken of
 * it is always the finished poster. `words` are what it says, for captions and screen readers.
 */
export function Poster({
  ready,
  draw,
  words,
  settle = 2.6,
  empty,
}: {
  ready: boolean;
  draw: (p: P) => void;
  words: PageWords | null;
  settle?: number;
  /** Shown instead when there is nothing to draw. */
  empty?: ReactNode;
}) {
  const ctx = useScene();
  const fonts = useFaces();
  const sheets = useMemo(() => new Sheets(), []);
  const speed = speedOf(ctx.opt);
  const up = ready && !!fonts;
  useEffect(() => {
    if (!up && !empty) return;
    const t = setTimeout(() => ctx.done(), empty ? 0 : settle * speed * 1000);
    return () => clearTimeout(t);
    // ctx.done is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [up, !!empty, settle, speed]);
  if (empty) return <div className={s.empty}>{empty}</div>;
  return (
    <>
      {up && (
        <Hud
          fps={ctx.tier === "high" ? 60 : 30}
          draw={(h: HudCtx) => {
            const { g, u } = h;
            const W = h.w / u;
            const H = h.h / u;
            g.save();
            g.scale(u, u);
            draw({
              g,
              W,
              H,
              t: h.sec / speed,
              tall: H / W >= 1.12,
              wide: W / H >= 1.35,
              square: H / W < 1.12 && W / H < 1.35,
              px: g.getTransform().a || 1,
              u,
              font: fonts,
              ink: h.ink,
              sheets,
            });
            g.restore();
          }}
        />
      )}
      {words && (
        <p className={s.words} data-words={JSON.stringify(words)}>
          {[words.kick, words.title, words.sub, ...words.lines]
            .filter(Boolean)
            .join(". ")}
        </p>
      )}
    </>
  );
}
