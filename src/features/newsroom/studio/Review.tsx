"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { everyFrame } from "@/lib/motion/clock";
import { wav } from "@/lib/media/pack";
import { mmss, SHAPES } from "@/lib/newsroom/show";
import type { Engine } from "../engine";
import { dotsFor } from "../Monitor";
import s from "../Newsroom.module.css";
import { longOf, scenesOf, voiceOf, type Take } from "./take";

/** A take played back: the boards cut to the performance, with its sound. */
export function Review({ engine, take }: { engine: Engine; take: Take }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const range = useRef<HTMLInputElement>(null);
  const clock = useRef<HTMLElement>(null);
  const [url, setUrl] = useState("");
  const [on, setOn] = useState(false);
  const { w, h } = SHAPES[engine.shape];
  const scenes = useMemo(() => scenesOf(take), [take]);
  const long = longOf(take);
  useEffect(() => {
    let mine = "";
    let live = true;
    void voiceOf(take).then((x) => {
      if (live) setUrl((mine = URL.createObjectURL(wav(x))));
    });
    return () => {
      live = false;
      if (mine) URL.revokeObjectURL(mine);
    };
  }, [take]);
  useEffect(() => {
    const [c, a] = [canvas.current, audio.current];
    if (!c || !a) return;
    const [W, H] = dotsFor(c, w, h);
    [c.width, c.height] = [W, H];
    let [since, seen] = [1e9, ""];
    return everyFrame(c, (_, ms) => {
      since += ms;
      if (since < 31) return;
      // Before it plays, a finished board stands there like a poster.
      const t = a.currentTime || (a.paused ? Math.min(4, long - 0.1) : 0);
      const key = `${t.toFixed(2)}|${engine.version}`;
      if (key === seen) return;
      [since, seen] = [0, key];
      engine.show(c, scenes, Math.min(t, long - 0.01));
      if (range.current && document.activeElement !== range.current)
        range.current.value = String(a.currentTime);
      if (clock.current)
        clock.current.textContent = `${mmss(a.currentTime)} / ${mmss(long)}`;
    });
  }, [engine, scenes, long, w, h, url]);
  return (
    <div className={s.review}>
      <canvas
        ref={canvas}
        style={{ aspectRatio: `${w} / ${h}` }}
        aria-label="Your take"
        role="img"
      />
      <audio
        ref={audio}
        src={url || undefined}
        onPlay={() => setOn(true)}
        onPause={() => setOn(false)}
        onEnded={() => setOn(false)}
      />
      <div>
        <button
          type="button"
          className={s.key}
          aria-label={on ? "Pause your take" : "Play your take"}
          disabled={!url}
          onClick={() => {
            const a = audio.current;
            if (a) void (a.paused ? a.play() : a.pause());
          }}
        >
          {on ? <Pause aria-hidden /> : <Play aria-hidden />}
        </button>
        <input
          ref={range}
          type="range"
          min={0}
          max={long}
          step={0.05}
          defaultValue={0}
          aria-label="Where in the take"
          onChange={(e) => {
            if (audio.current) audio.current.currentTime = +e.target.value;
          }}
          onPointerUp={(e) => e.currentTarget.blur()}
        />
        <b ref={clock}>{mmss(long)}</b>
      </div>
    </div>
  );
}
