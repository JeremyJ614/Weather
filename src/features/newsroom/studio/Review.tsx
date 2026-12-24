"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { Chip } from "@/components/ui/Chip";
import { everyFrame } from "@/lib/motion/clock";
import { wav } from "@/lib/media/pack";
import { LAYOUTS, mmss, SHAPES, type Show } from "@/lib/newsroom/show";
import { boardOf } from "../boards";
import { Engine } from "../engine";
import { dotsFor } from "../Monitor";
import { change } from "../store";
import s from "../Newsroom.module.css";
import { Slide } from "./Bench";
import { Footage } from "./cam";
import { Presenter } from "./presenter";
import { layoutOf } from "./layouts";
import { compose } from "./stage";
import { longOf, rawAt, scenesOf, voiceOf, type Clip, type Take } from "./take";

/**
 * A take played back: the boards cut to the performance, with its sound and the presenter. Where
 * they stand on each board can still change here, because they were filmed on their own.
 */
export function Review({
  engine,
  take,
  show,
  onEdit,
}: {
  engine: Engine;
  take: Take;
  show: Show;
  onEdit: (clips: Clip[]) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const range = useRef<HTMLInputElement>(null);
  const clock = useRef<HTMLElement>(null);
  const [url, setUrl] = useState("");
  const [on, setOn] = useState(false);
  const [i, setI] = useState(0);
  const { w, h } = SHAPES[engine.shape];
  const { cam, wants } = show;
  const scenes = useMemo(() => scenesOf(take), [take]);
  const long = longOf(take);
  const { voice, film, made } = take;
  const first = useRef(take);
  useEffect(() => {
    let mine = "";
    let live = true;
    // Only the pictures' places can change later; the sound is made once.
    void voiceOf(first.current).then((x) => {
      if (live) setUrl((mine = URL.createObjectURL(wav(x))));
    });
    return () => {
      live = false;
      if (mine) URL.revokeObjectURL(mine);
    };
  }, [voice, made]);

  const reel = useRef<{ footage: Footage; presenter: Presenter } | null>(null);
  useEffect(() => {
    if (!film) return;
    const r = { footage: new Footage(film), presenter: new Presenter(cam) };
    reel.current = r;
    return () => {
      reel.current = null;
      r.footage.close();
      r.presenter.close();
    };
    // One reel for a take; how the presenter looks is told to it below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [film]);
  useEffect(() => {
    reel.current?.presenter.set(cam);
    void reel.current?.presenter.ready().catch(() => {});
  }, [cam]);

  const look = useRef(0);
  const paint = useEffectEvent(async (c: HTMLCanvasElement, t: number) => {
    const T = Math.min(t, long - 0.01);
    const r = reel.current;
    const pic = await r?.footage.at(rawAt(take, T) + wants.shift / 1000);
    if (r && r !== reel.current) return;
    compose(
      engine,
      c,
      scenes,
      T,
      pic && r
        ? r.presenter.of(
            pic,
            pic.displayWidth,
            pic.displayHeight,
            c.height * 1.2,
          )
        : null,
      engine.crew,
    );
    const at = Engine.at(scenes, T).i;
    if (at !== i) setI(at);
  });
  useEffect(() => {
    look.current++;
  }, [cam, scenes, wants.shift]);
  useEffect(() => {
    const [c, a] = [canvas.current, audio.current];
    if (!c || !a) return;
    const [W, H] = dotsFor(c, w, h);
    [c.width, c.height] = [W, H];
    let [since, seen, busy] = [1e9, "", false];
    return everyFrame(c, (_, ms) => {
      since += ms;
      if (since < 31 || busy) return;
      // Before it plays, a finished board stands there like a poster.
      const t = a.currentTime || (a.paused ? Math.min(4, long - 0.1) : 0);
      const key = `${t.toFixed(2)}|${engine.version}|${look.current}`;
      if (key === seen) return;
      [since, seen, busy] = [0, key, true];
      void paint(c, t).finally(() => (busy = false));
      if (range.current && document.activeElement !== range.current)
        range.current.value = String(a.currentTime);
      if (clock.current)
        clock.current.textContent = `${mmss(a.currentTime)} / ${mmss(long)}`;
    });
  }, [engine, long, w, h, url]);

  const clip = take.clips[Math.min(i, take.clips.length - 1)];
  const stopped =
    film &&
    film.t[film.t.length - 1] < take.clips[take.clips.length - 1].b - 1.5;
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
      {film && clip && (
        <>
          <section className={s.pick} role="group" aria-label="Where you are">
            <span>
              <b>Where you are on {boardOf(clip.board)?.name}</b>
              You were filmed on your own, so this can change after the take
            </span>
            <span className={s.chips}>
              {LAYOUTS.filter(
                (l) => l.id !== "front" || cam.cut !== "room",
              ).map((l) => (
                <Chip
                  key={l.id}
                  type="button"
                  pressed={layoutOf(clip, cam.cut) === l.id}
                  onClick={() =>
                    onEdit(
                      take.clips.map((c) =>
                        c === clip ? { ...c, cam: l.id } : c,
                      ),
                    )
                  }
                >
                  {l.name}
                </Chip>
              ))}
            </span>
          </section>
          <Slide
            label={`Voice and lips${wants.shift ? `, ${wants.shift > 0 ? "+" : "−"}${Math.abs(wants.shift)} ms` : ""}`}
            ends={["Voice sooner", "later"]}
            min={-300}
            max={300}
            step={10}
            value={wants.shift}
            onChange={(shift) => change({ wants: { ...wants, shift } })}
          />
          {stopped && (
            <p className={s.err} role="alert">
              The camera stopped at {mmss(film.t[film.t.length - 1])}. Record it
              again to be on camera to the end.
            </p>
          )}
        </>
      )}
    </div>
  );
}
