"use client";

import { useEffect, useRef, useState } from "react";
import { everyFrame } from "@/lib/motion/clock";
import { Words, type Fit, type Mood } from "./words";
import s from "./Answer.module.css";

/** The giant words, alive. Without a graphics chip, or with motion off, they stand still. */
export function Giant({
  lines,
  mood,
  max,
}: {
  lines: string[];
  mood: Mood;
  max: number;
}) {
  const box = useRef<HTMLHeadingElement>(null);
  const words = useRef<Words | null>(null);
  const still = useRef(false);
  const [width, setWidth] = useState(0);
  const [plain, setPlain] = useState<Fit | null>(null);
  const text = lines.join("\n");

  useEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(() =>
      setWidth(Math.min(680, el.clientWidth)),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // One picture for the life of the page; its words change.
  useEffect(() => {
    // Made here, not in the markup: a picture that was let go can't be started again.
    const c = document.createElement("canvas");
    c.setAttribute("aria-hidden", "true");
    box.current!.prepend(c);
    const tier = document.documentElement.dataset.tier;
    still.current =
      tier === "low" || matchMedia("(prefers-reduced-motion: reduce)").matches;
    let stop = () => {};
    try {
      const w = (words.current = new Words(c));
      if (!still.current) {
        let odd = false;
        stop = everyFrame(c, (now) => {
          if (tier !== "high" && (odd = !odd)) return;
          if (c.dataset.on) w.draw(now / 1000);
        });
      }
    } catch {}
    return () => {
      stop();
      words.current?.free();
      words.current = null;
      c.remove();
    };
  }, []);

  useEffect(() => {
    if (!width) return;
    let live = true;
    const el = box.current!;
    const c = el.querySelector("canvas")!;
    const font = getComputedStyle(el).fontFamily;
    void document.fonts
      .load(`100px ${font}`)
      .catch(() => {})
      .then(() => {
        const w = words.current;
        if (!live) return;
        const r = Math.min(
          devicePixelRatio,
          document.documentElement.dataset.tier === "high" ? 2 : 1.5,
        );
        const now = performance.now() / 1000;
        try {
          if (!w) throw new Error("no picture");
          w.say(text.split("\n"), mood, { font, box: width, r, now, max });
          w.draw(now, still.current);
          c.style.width = `${c.width / r}px`;
          c.dataset.on = "1";
        } catch {
          // Plain letters at the same sizes.
          const g = document.createElement("canvas").getContext("2d")!;
          g.font = `100px ${font}`;
          setPlain(
            Words.fit(
              text.split("\n").map((l) => g.measureText(l).width / 100),
              width,
              max,
            ).lines,
          );
        }
      });
    return () => {
      live = false;
    };
  }, [text, mood, width, max]);

  return (
    <h2
      ref={box}
      className={s.giant}
      data-plain={plain ? "" : undefined}
      // Holds the room before the picture is painted, so nothing below jumps.
      style={{ minHeight: Math.round(lines.length * max * 0.9) }}
    >
      <span className={plain ? undefined : "sr-only"}>
        {lines.map((l, i) => (
          <span
            key={i}
            style={plain ? { fontSize: plain[i]?.size } : undefined}
          >
            {l}{" "}
          </span>
        ))}
      </span>
    </h2>
  );
}
