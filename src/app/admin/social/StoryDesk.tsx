"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import type { StoryState } from "@/features/chasefilm/desk";
import type { SceneDef } from "@/features/tv/core";
import {
  CUE,
  MOST_CUES,
  cueAt,
  cueOpts,
  cuesOf,
  type Cue,
} from "@/lib/chasefilm/cues";
import s from "./StoryDesk.module.css";

type Which = "radar" | "view";
const SHORT: Record<string, string> = {
  auto: "Automatic",
  ref: "Reflectivity",
  vel: "Velocity",
  half: "Half and half",
  off: "No radar",
  director: "Director's cut",
  behind: "Behind the car",
  top: "Straight down",
  storm: "Car and tornado",
  orbit: "Circling",
  whole: "Whole route",
};
const which = (c: Cue): Which => (c.key in CUE.radar ? "radar" : "view");
const idOf = (c: Cue) =>
  ({ ...CUE.radar, ...CUE.view })[c.key as "a" | "D"] as string;
const mss = (sec: number) =>
  `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;

/**
 * The controls under a film's preview (Jay's Social Corner, W15): play, pause and scrub it, and
 * change its speed, camera and radar while it runs. A change is for the whole video, or from the
 * moment on the picture onwards; those are kept with the video, so the file switches there too.
 */
export default function StoryDesk({
  frame,
  def,
  value,
  set,
}: {
  frame: RefObject<HTMLIFrameElement | null>;
  def: SceneDef;
  /** An option as it stands. */
  value: (key: string) => string;
  set: (o: Record<string, string>) => void;
}) {
  const [st, setSt] = useState<StoryState | null>(null);
  const [now, setNow] = useState(false);
  const [drag, setDrag] = useState<number | null>(null);
  const resume = useRef(false);
  const film = () =>
    (frame.current?.contentWindow as Window | null)?.__sswxStory;

  useEffect(() => {
    const t = setInterval(() => {
      if (!document.hidden) setSt(film()?.state() ?? null);
    }, 180);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `film` reads the frame's page as it is now
  }, []);

  const cues = cuesOf({
    cues: value("cues"),
    cuesb: value("cuesb"),
    cuesc: value("cuesc"),
  });
  const choices = (key: string) =>
    def.opts?.find((o) => o.key === key)?.choices ?? [];
  const p = drag ?? (st ? Math.min(1, st.sec / st.secs) : 0);

  const change = (w: Which, id: string) => {
    const map = CUE[w] as Record<string, string>;
    const key = Object.keys(map).find((k) => map[k] === id)!;
    if (!now || !st) {
      // The whole video: earlier switches of this kind no longer apply.
      set({ [w]: id, ...cueOpts(cues.filter((c) => which(c) !== w)) });
      return;
    }
    const at = Math.min(0.999, st.sec / st.secs);
    const rest = cues.filter(
      (c) => which(c) !== w || Math.abs(c.p - at) > 0.012,
    );
    // Picking what is already on there changes nothing, so nothing is added.
    const same = cueAt(rest, map, value(w), at).now === id;
    set(cueOpts(same ? rest : [...rest, { p: at, key }]));
  };
  const seek = (x: number) => film()?.seek(x);

  const group = (w: Which, title: string) =>
    choices(w).length > 0 && (
      <fieldset className={s.group}>
        <legend>{title}</legend>
        <div className={s.keys}>
          {choices(w).map(([id, long]) => (
            <button
              key={id}
              type="button"
              title={long}
              aria-pressed={
                cueAt(cues, CUE[w] as Record<string, string>, value(w), p)
                  .now === id
              }
              disabled={!st}
              onClick={() => change(w, id)}
            >
              {SHORT[id] ?? long}
            </button>
          ))}
        </div>
      </fieldset>
    );

  return (
    <div className={`panel ${s.desk}`}>
      <div className={s.play}>
        <button
          type="button"
          className={s.big}
          disabled={!st}
          aria-label={st?.playing ? "Pause" : "Play"}
          onClick={() => (st?.playing ? film()?.pause() : film()?.play())}
        >
          <svg viewBox="0 0 24 24" aria-hidden>
            {st?.playing ? (
              <path d="M7 5h3.6v14H7zM13.4 5H17v14h-3.6z" />
            ) : (
              <path d="M8 4.8v14.4L19.6 12z" />
            )}
          </svg>
        </button>
        <button
          type="button"
          className={s.small}
          disabled={!st}
          aria-label="From the start"
          title="From the start"
          onClick={() => {
            seek(0);
            film()?.play();
          }}
        >
          <svg viewBox="0 0 24 24" aria-hidden>
            <path d="M6 5h2.6v14H6zM20 5v14L9.6 12z" />
          </svg>
        </button>
        <div className={s.time}>
          <b>{st ? st.clock : "–:––"}</b>
          <span>
            {st ? `${mss(p * st.secs)} of ${mss(st.secs)}` : "Loading the film"}
          </span>
        </div>
        {/* Always there, so nothing under a finger moves as the radar comes in. */}
        <p
          className={s.radar}
          role="status"
          title="It plays while the radar arrives. A picture or video waits for all of it."
        >
          {!st || !st.want
            ? "Radar"
            : st.loaded < 1
              ? `Radar ${Math.round(st.loaded * 100)}%`
              : "Radar ready"}
          <i style={{ transform: `scaleX(${st?.want ? st.loaded : 0})` }} />
        </p>
      </div>

      <div className={s.rail}>
        <div className={s.marks} aria-hidden>
          {st?.marks.map((m, i) => (
            <i
              key={i}
              title={`${m.ef} ${m.name}`}
              style={{ left: `${m.p * 100}%`, borderTopColor: m.color }}
            />
          ))}
          {cues.map((c, i) => (
            <em key={`c${i}`} style={{ left: `${c.p * 100}%` }} />
          ))}
        </div>
        <input
          type="range"
          min={0}
          max={1000}
          step={1}
          value={Math.round(p * 1000)}
          disabled={!st}
          aria-label="Moment of the video"
          aria-valuetext={st ? `${st.clock}, ${mss(p * st.secs)}` : undefined}
          onPointerDown={() => {
            resume.current = !!st?.playing;
            film()?.pause();
          }}
          onChange={(e) => {
            const x = Number(e.target.value) / 1000;
            setDrag(x);
            seek(x);
          }}
          onPointerUp={() => {
            setDrag(null);
            if (resume.current) film()?.play();
          }}
          onKeyUp={() => setDrag(null)}
          onBlur={() => setDrag(null)}
        />
      </div>

      {group("radar", "Radar on the map")}
      {group("view", "Camera")}

      <fieldset className={s.group}>
        <legend>Changes of radar and camera are for</legend>
        <div className={`${s.keys} ${s.two}`}>
          <button
            type="button"
            aria-pressed={!now}
            onClick={() => setNow(false)}
          >
            The whole video
          </button>
          <button type="button" aria-pressed={now} onClick={() => setNow(true)}>
            From this moment on
          </button>
        </div>
      </fieldset>

      {cues.length > 0 && (
        <div className={s.list}>
          {cues.map((c, i) => (
            <span key={i}>
              <button
                type="button"
                title="Go to it"
                onClick={() => {
                  film()?.pause();
                  seek(c.p);
                }}
              >
                {mss(c.p * (st?.secs ?? 0))} {SHORT[idOf(c)]}
              </button>
              <button
                type="button"
                aria-label={`Remove ${SHORT[idOf(c)]}`}
                onClick={() => set(cueOpts(cues.filter((_, j) => j !== i)))}
              >
                ×
              </button>
            </span>
          ))}
          <button
            type="button"
            className={s.clear}
            onClick={() => set(cueOpts([]))}
          >
            Remove all
          </button>
          {cues.length >= MOST_CUES && (
            <p className={s.note}>That is the most one video can hold.</p>
          )}
        </div>
      )}

      {choices("len").length > 0 && (
        <fieldset className={s.group}>
          <legend>Speed</legend>
          <div className={s.speeds}>
            {choices("len").map(([id, long]) => (
              <button
                key={id}
                type="button"
                title={long}
                aria-pressed={value("len") === id}
                onClick={() => set({ len: id })}
              >
                <b>{long.split(" (")[0]}</b>
                <small>{mss(Number(id))}</small>
              </button>
            ))}
          </div>
        </fieldset>
      )}
    </div>
  );
}
