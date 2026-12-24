"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import type { StoryState } from "@/features/chasefilm/desk";
import type { SceneDef } from "@/features/tv/core";
import {
  AIM_MOST,
  NO_AIM,
  aimText,
  around,
  parseAim,
  type Aim,
} from "@/lib/chasefilm/aim";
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
/** What the buttons of a film with recorded switches say. */
const SHORT: Record<string, string> = {
  auto: "Automatic",
  ref: "Reflectivity",
  vel: "Storm-relative velocity",
  half: "Half and half",
  beat: "Slow-motion velocity",
  off: "No radar",
  director: "Director's cut",
  behind: "Behind the car",
  top: "Straight down",
  storm: "Car and tornado",
  orbit: "Circling",
  whole: "Whole route",
};
/** What the radar picked does, under the buttons. */
const SAYS: Record<string, string> = {
  on: "The day's own radar, five minutes a picture, gliding the way the storms moved.",
  auto: "Rain, with a circle or a sweep of storm-relative velocity at the tornadoes.",
  ref: "Rain and hail the whole way.",
  vel: "Wind toward and away from the radar with the storm's own motion taken out, the whole way.",
  half: "Rain on one side of the picture, storm-relative velocity on the other.",
  beat: "Rain the whole way. When a tornado touches down, and again at its peak strength, time slows right down and the whole scan turns to storm-relative velocity.",
  off: "The map without radar.",
};
const DIALS = [
  {
    key: "zoom",
    name: "Zoom",
    step: 0.05,
    ends: ["Wider", "Closer"],
    say: (x: number) =>
      `${(2 ** Math.abs(x)).toFixed(1)}× ${x > 0 ? "closer" : "wider"}`,
  },
  {
    key: "tilt",
    name: "Tilt",
    step: 1,
    ends: ["From above", "From the ground"],
    say: (x: number) => `${Math.abs(x)}° ${x > 0 ? "lower" : "higher"}`,
  },
  {
    key: "turn",
    name: "Turn",
    step: 1,
    ends: ["Left", "Right"],
    say: (x: number) => `${Math.abs(x)}° ${x > 0 ? "right" : "left"}`,
  },
] as const;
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
  /** Only a film that can switch in the middle is asked for how long a change is. */
  const switches = def.opt?.cues != null;
  const words = (id: string, long: string) =>
    (switches && SHORT[id]) || long.split(" (")[0];

  const aim = parseAim(value("aim"));
  const text = aimText(aim);
  /** The owner's zoom and angle, seen on the paused picture; the way there loads when it plays. */
  const point = (a: Partial<Aim>) => {
    const f = film();
    if (!f || !st) return;
    if (st.playing) f.pause();
    // The opening and the closing picture keep their own: on to the drive.
    const [from, to] = st.drive;
    if (st.sec < from || st.sec > to) {
      const at = st.marks.find(
        (m) => m.p * st.secs > from && m.p * st.secs < to,
      );
      f.seek(at?.p ?? (from + to) / 2 / st.secs);
    }
    set({ aim: aimText({ ...aim, ...a }) });
  };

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
              {words(id, long)}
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
        {/* Always there, so nothing under a finger moves as it loads. */}
        <p
          className={s.radar}
          role="status"
          title="It starts once everything in it is loaded."
        >
          {!st
            ? "Loading"
            : st.loading
              ? `Loading ${Math.floor(st.loaded * 100)}%`
              : "All loaded"}
          <i style={{ transform: `scaleX(${st ? st.loaded : 0})` }} />
        </p>
      </div>

      {st?.note && (
        <p className={s.warn} role="status">
          {st.note}
        </p>
      )}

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
      {choices("radar").length > 0 && (
        <p className={s.note} aria-live="polite">
          {SAYS[
            cueAt(cues, CUE.radar as Record<string, string>, value("radar"), p)
              .now
          ] ?? ""}
        </p>
      )}
      {group("view", "Camera")}

      {switches && (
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
            <button
              type="button"
              aria-pressed={now}
              onClick={() => setNow(true)}
            >
              From this moment on
            </button>
          </div>
        </fieldset>
      )}

      {def.opt?.aim != null && (
        <fieldset className={s.group}>
          <legend>My zoom and angle, on any camera</legend>
          <div className={s.dials}>
            {DIALS.map((d) => {
              const x = aim[d.key];
              const most = AIM_MOST[d.key];
              const to = (v: number) =>
                point({
                  [d.key]:
                    d.key === "turn" && Math.abs(v) > most
                      ? around(v)
                      : Math.min(most, Math.max(-most, v)),
                });
              const big = d.key === "zoom" ? 0.25 : 5;
              return (
                <div key={d.key} className={s.dial}>
                  <p>
                    <b>{d.name}</b>
                    <span>
                      {x ? d.say(x) : aim.hold ? "As set" : "As filmed"}
                    </span>
                  </p>
                  <button
                    type="button"
                    disabled={!st}
                    aria-label={`${d.name}: ${d.ends[0]}`}
                    title={d.ends[0]}
                    onClick={() => to(x - big)}
                  >
                    −
                  </button>
                  <input
                    type="range"
                    min={-most}
                    max={most}
                    step={d.step}
                    value={x}
                    disabled={!st}
                    aria-label={d.name}
                    aria-valuetext={x ? d.say(x) : "As filmed"}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      // The middle is easy to find again.
                      to(Math.abs(v) < most * 0.03 ? 0 : v);
                    }}
                  />
                  <button
                    type="button"
                    disabled={!st}
                    aria-label={`${d.name}: ${d.ends[1]}`}
                    title={d.ends[1]}
                    onClick={() => to(x + big)}
                  >
                    +
                  </button>
                </div>
              );
            })}
          </div>
          <div className={`${s.keys} ${s.two}`}>
            <button
              type="button"
              aria-pressed={!aim.hold}
              disabled={!st}
              title="The camera still zooms and turns by itself, from where you put it."
              onClick={() => point({ hold: null })}
            >
              Moves with the camera
            </button>
            <button
              type="button"
              aria-pressed={!!aim.hold}
              disabled={!st?.cam}
              title="The camera follows the chase but never changes this zoom and angle."
              onClick={() => point({ hold: st!.cam })}
            >
              Stays exactly like this
            </button>
          </div>
          <div className={s.done}>
            <p className={s.note}>
              {text
                ? st && !st.playing
                  ? "Press Play when it looks right. The map for it loads first."
                  : "On for the whole video. The opening and the closing picture keep their own."
                : "The video pauses while you set it, so you see it on the picture."}
            </p>
            {text && (
              <button
                type="button"
                className={s.clear}
                onClick={() => point(NO_AIM)}
              >
                Back to the camera&apos;s own
              </button>
            )}
          </div>
        </fieldset>
      )}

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
