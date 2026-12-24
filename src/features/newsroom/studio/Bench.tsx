"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Mic as MicIcon, Pipette, Repeat, Video } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { everyFrame } from "@/lib/motion/clock";
import {
  LAYOUTS,
  SHAPES,
  type CamLook,
  type Layout,
  type Show,
} from "@/lib/newsroom/show";
import { boardOf } from "../boards";
import type { Engine, Scene } from "../engine";
import { dotsFor } from "../Monitor";
import { change, edit } from "../store";
import s from "../Newsroom.module.css";
import { Camera, cameras } from "./cam";
import { Meter } from "./Meter";
import { Mic, microphones } from "./mic";
import { Presenter } from "./presenter";
import { autoLayout } from "./layouts";
import { compose } from "./stage";

export type Gear = {
  mic: Mic;
  cam: Camera | null;
  presenter: Presenter | null;
};
const BEHIND: { id: CamLook["cut"]; name: string }[] = [
  { id: "room", name: "My room" },
  { id: "green", name: "Green screen" },
  { id: "person", name: "Cut me out" },
];
const nameOf = (l: Layout) => LAYOUTS.find((x) => x.id === l)!.name;
const DENIED = "NotAllowedError";

/** Everything set up and tried before the red light goes on: the camera, the microphone, and where
 *  the presenter stands on each board. */
export function Bench({
  engine,
  show,
  scenes,
  ready,
  retake,
  onStudio,
}: {
  engine: Engine;
  show: Show;
  scenes: Scene[];
  ready: boolean;
  retake: boolean;
  onStudio: (g: Gear) => void;
}) {
  const filmed = show.way === "camera";
  const [mic, setMic] = useState<Mic | null>(null);
  const [mics, setMics] = useState<MediaDeviceInfo[]>([]);
  const [cam, setCam] = useState<Camera | null>(null);
  const [cams, setCams] = useState<MediaDeviceInfo[]>([]);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  // Whatever is open here is closed with the page, unless the studio took it over.
  const held = useRef<{ mic: Mic | null; cam: Camera | null }>({
    mic: null,
    cam: null,
  });

  const openMic = async (o: { device?: string; clean?: boolean } = {}) => {
    held.current.mic?.close();
    held.current.mic = null;
    setMic(null);
    const want = {
      device: o.device ?? show.mic,
      clean: o.clean ?? show.hush,
    };
    // A microphone that was unplugged since falls back to the phone's own.
    const m = await Mic.open(want).catch((e: Error) =>
      want.device && e.name !== DENIED
        ? Mic.open({ clean: want.clean })
        : Promise.reject(e),
    );
    held.current.mic = m;
    setMic(m);
    setMics(await microphones());
    return m;
  };
  const openCam = async (o: { device?: string; back?: boolean } = {}) => {
    held.current.cam?.close();
    held.current.cam = null;
    setCam(null);
    const c = await Camera.open({
      device: o.back === undefined ? (o.device ?? show.cam.device) : "",
      back: o.back,
    });
    held.current.cam = c;
    setCam(c);
    setCams(await cameras());
    return c;
  };
  const attempt = async <T,>(what: string, job: () => Promise<T>) => {
    setErr("");
    try {
      return await job();
    } catch (e) {
      setErr(
        (e as Error).name === DENIED
          ? `The ${what} is off for this site. Allow it in your browser's site settings, then try again.`
          : `No ${what} was found on this device, or another app is using it.`,
      );
      return null;
    }
  };
  useEffect(() => {
    const h = held.current;
    return () => {
      h.mic?.close();
      h.cam?.close();
    };
  }, []);
  const studio = async () => {
    const m =
      held.current.mic ?? (await attempt("microphone", () => openMic()));
    if (!m) return;
    const c = filmed
      ? (held.current.cam ?? (await attempt("camera", () => openCam())))
      : null;
    if (filmed && !c) return;
    const presenter = c ? new Presenter(show.cam) : null;
    try {
      await presenter?.ready((k) =>
        setBusy(`Getting the cut-out helper, ${Math.round(k * 100)}%`),
      );
    } catch {
      setErr(
        "The cut-out helper didn't download. Check your connection, or use My room.",
      );
      return setBusy("");
    }
    setBusy("");
    if (!filmed) held.current.cam?.close();
    // The phone may have been turned since the camera opened.
    await c?.fit();
    held.current = { mic: null, cam: null };
    setMic(null);
    setCam(null);
    onStudio({ mic: m, cam: c, presenter });
  };

  return (
    <>
      {filmed && (
        <section>
          <h2>Camera</h2>
          {cam ? (
            <CamDesk
              engine={engine}
              show={show}
              scenes={scenes}
              cam={cam}
              list={cams}
              onDevice={(device) => {
                change({ cam: { ...show.cam, device } });
                void attempt("camera", () => openCam({ device }));
              }}
              onTurn={(back) => void attempt("camera", () => openCam({ back }))}
            />
          ) : (
            <button
              type="button"
              className={s.small}
              onClick={() => void attempt("camera", () => openCam())}
            >
              <Video aria-hidden /> Turn on the camera
            </button>
          )}
        </section>
      )}
      <section>
        <h2>Microphone</h2>
        {mic ? (
          <Meter mic={mic} say />
        ) : (
          <button
            type="button"
            className={s.small}
            onClick={() => void attempt("microphone", () => openMic())}
          >
            <MicIcon aria-hidden /> Try the microphone
          </button>
        )}
        {mic && mics.length > 1 && (
          <select
            className={s.input}
            aria-label="Microphone"
            value={show.mic || mic.device}
            onChange={(e) => {
              const device = e.target.value;
              change({ mic: device });
              void attempt("microphone", () => openMic({ device }));
            }}
          >
            {mics.map((d, i) => (
              <option key={d.deviceId} value={d.deviceId}>
                {d.label || `Microphone ${i + 1}`}
              </option>
            ))}
          </select>
        )}
        <div className={s.chips}>
          <Chip
            type="button"
            pressed={show.hush}
            onClick={() => {
              change({ hush: !show.hush });
              if (mic)
                void attempt("microphone", () =>
                  openMic({ clean: !show.hush }),
                );
            }}
          >
            Hush the room behind me
          </Chip>
        </div>
        {err && (
          <p className={s.err} role="alert">
            {err}
          </p>
        )}
        <Button
          variant="primary"
          live
          className="w-full"
          disabled={!ready || !!busy}
          onClick={() => void studio()}
        >
          <Video className="size-4" aria-hidden />{" "}
          {busy || (retake ? "Record it again" : "Open the recording studio")}
        </Button>
      </section>
    </>
  );
}

/** The camera with the boards: what will air, while it is being set up. */
function CamDesk({
  engine,
  show,
  scenes,
  cam,
  list,
  onDevice,
  onTurn,
}: {
  engine: Engine;
  show: Show;
  scenes: Scene[];
  cam: Camera;
  list: MediaDeviceInfo[];
  onDevice: (id: string) => void;
  onTurn: (back: boolean) => void;
}) {
  const o = show.cam;
  const canvas = useRef<HTMLCanvasElement>(null);
  const [presenter] = useState(() => new Presenter(o));
  const [i, setI] = useState(() =>
    Math.max(
      0,
      scenes.findIndex((x) => !["open", "talk"].includes(x.board)),
    ),
  );
  const [picking, setPicking] = useState(false);
  const [note, setNote] = useState("");
  const [back, setBack] = useState(false);
  const { w, h } = SHAPES[engine.shape];
  const set = (patch: Partial<CamLook>) => change({ cam: { ...o, ...patch } });
  useEffect(() => () => presenter.close(), [presenter]);
  useEffect(() => {
    let on = true;
    presenter.set(o);
    if (o.cut === "person")
      presenter
        .ready(
          (k) =>
            on &&
            setNote(`Getting the cut-out helper, ${Math.round(k * 100)}%`),
        )
        .then(() => on && setNote(""))
        .catch(
          () =>
            on &&
            setNote(
              "The cut-out helper didn't download. Check your connection, then tap Cut me out again.",
            ),
        );
    return () => {
      on = false;
    };
  }, [presenter, o]);
  const paint = useEffectEvent((c: HTMLCanvasElement) => {
    const v = cam.video;
    if (!v.videoWidth) return;
    if (picking) {
      const g = c.getContext("2d")!;
      const k = Math.max(c.width / v.videoWidth, c.height / v.videoHeight);
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = 1;
      return g.drawImage(
        v,
        (c.width - v.videoWidth * k) / 2,
        (c.height - v.videoHeight * k) / 2,
        v.videoWidth * k,
        v.videoHeight * k,
      );
    }
    const who = presenter.of(v, v.videoWidth, v.videoHeight, c.height * 1.2);
    const one = scenes[i];
    compose(
      engine,
      c,
      one ? [one] : [],
      one ? Math.min(one.secs - 0.6, 5) : 0,
      who,
      engine.crew,
    );
    const words =
      o.cut === "green"
        ? presenter.lost
          ? "No green or blue wall found behind you yet. Tap Pick the wall's color, then the wall."
          : "Your wall is found. Move the slider until the edges look clean."
        : null;
    if (words !== null && words !== note) setNote(words);
  });
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const [W, H] = dotsFor(c, w, h);
    [c.width, c.height] = [W, H];
    let since = 1e9;
    return everyFrame(c, (_, ms) => {
      if ((since += ms) < 62) return;
      since = 0;
      paint(c);
    });
  }, [w, h]);
  const pick = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const v = cam.video;
    if (!picking || !v.videoWidth) return;
    const r = e.currentTarget.getBoundingClientRect();
    const k = Math.max(r.width / v.videoWidth, r.height / v.videoHeight);
    const x = (e.clientX - r.left - (r.width - v.videoWidth * k) / 2) / k;
    const y = (e.clientY - r.top - (r.height - v.videoHeight * k) / 2) / k;
    const g = new OffscreenCanvas(1, 1).getContext("2d")!;
    g.drawImage(v, x - 14, y - 14, 28, 28, 0, 0, 1, 1);
    const [a, b, c] = g.getImageData(0, 0, 1, 1).data;
    set({ key: [a, b, c] });
    setPicking(false);
  };
  return (
    <div className={s.camdesk}>
      <canvas
        ref={canvas}
        className={s.camview}
        style={{ aspectRatio: `${w} / ${h}` }}
        data-pick={picking || undefined}
        role="img"
        aria-label={
          picking ? "Tap the wall behind you" : "You, with your graphics"
        }
        onPointerDown={pick}
      />
      <div className={s.pick} role="group" aria-label="Behind me">
        <span>
          <b>Behind me</b>
          {o.cut === "room"
            ? "Your room shows, so you're in a window or side by side"
            : o.cut === "green"
              ? "A green or blue wall is taken out, so you can stand in front of the maps"
              : "No green screen needed. It works on this phone; a 2.5 MB helper downloads once"}
        </span>
        <div className={s.chips}>
          {BEHIND.map((x) => (
            <Chip
              key={x.id}
              type="button"
              pressed={o.cut === x.id}
              onClick={() => {
                setNote("");
                setPicking(false);
                set({ cut: x.id });
              }}
            >
              {x.name}
            </Chip>
          ))}
        </div>
      </div>
      {o.cut === "green" && (
        <>
          <Slide
            label="How much of the wall to take out"
            min={0}
            max={1}
            value={o.reach}
            onChange={(reach) => set({ reach })}
          />
          <div className={s.chips}>
            <Chip
              type="button"
              className="inline-flex items-center gap-1.5"
              pressed={picking}
              onClick={() => setPicking(!picking)}
            >
              <Pipette className="size-4" aria-hidden /> Pick the wall&apos;s
              color
            </Chip>
            {o.key && (
              <Chip type="button" onClick={() => set({ key: null })}>
                Find it for me
              </Chip>
            )}
          </div>
        </>
      )}
      <Slide
        label="Where you stand"
        ends={["Left", "Right"]}
        min={-0.4}
        max={0.4}
        value={o.pos}
        onChange={(pos) => set({ pos })}
      />
      <Slide
        label="How big you are"
        min={0.5}
        max={1.35}
        value={o.size}
        onChange={(size) => set({ size })}
      />
      <div className={s.chips}>
        <Chip
          type="button"
          pressed={o.flip}
          onClick={() => set({ flip: !o.flip })}
        >
          Flip my picture
        </Chip>
        <Chip
          type="button"
          className="inline-flex items-center gap-1.5"
          onClick={() => {
            setBack(!back);
            onTurn(!back);
          }}
        >
          <Repeat className="size-4" aria-hidden />{" "}
          {back ? "Front camera" : "Back camera"}
        </Chip>
      </div>
      {list.length > 1 && (
        <select
          className={s.input}
          aria-label="Camera"
          value={cam.device}
          onChange={(e) => onDevice(e.target.value)}
        >
          {list.map((d, n) => (
            <option key={d.deviceId} value={d.deviceId}>
              {d.label || `Camera ${n + 1}`}
            </option>
          ))}
        </select>
      )}
      <p className={s.note} role="status">
        {picking ? "Tap the wall in the picture." : note}
      </p>
      <h3>Where you are on each board</h3>
      <ul className={s.places}>
        {scenes.map((x, n) => (
          <li key={x.key} data-on={n === i || undefined}>
            <button type="button" onClick={() => setI(n)}>
              {boardOf(x.board)?.name}
            </button>
            <select
              className={s.input}
              aria-label={`Where you are on ${boardOf(x.board)?.name}`}
              value={x.cam ?? ""}
              onFocus={() => setI(n)}
              onChange={(e) =>
                edit(x.key, {
                  cam: (e.target.value || undefined) as Layout | undefined,
                })
              }
            >
              <option value="">
                Best fit: {nameOf(autoLayout(x.board, o.cut)).toLowerCase()}
              </option>
              {LAYOUTS.filter((l) => l.id !== "front" || o.cut !== "room").map(
                (l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ),
              )}
            </select>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Slide({
  label,
  ends,
  min,
  max,
  step = 0.01,
  value,
  onChange,
}: {
  label: string;
  ends?: [string, string];
  min: number;
  max: number;
  step?: number;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className={s.slide}>
      <b>{label}</b>
      <span>
        {ends?.[0]}
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(+e.target.value)}
        />
        {ends?.[1]}
      </span>
    </label>
  );
}
