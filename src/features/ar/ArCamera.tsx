"use client";

import { useEffect, useRef, useState } from "react";
import { Crosshair, Settings2, X } from "lucide-react";
import type { Built } from "./volume";
import { ArControls, PRODUCTS, engineState, type ArSettings } from "./controls";

type V3 = { x: number; y: number; z: number };
type Q = { x: number; y: number; z: number; w: number };
type Api = {
  set: (p: object) => Promise<void>;
  dispose: () => void;
  pose: (p: V3, q: Q, fov?: number) => void;
};

const KM_LAT = 110950;
const kmLon = (lat: number) => 111320 * Math.cos((lat * Math.PI) / 180);
const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const compass = (d: number) =>
  COMPASS[Math.round((((d % 360) + 360) % 360) / 45) % 8];
const D = Math.PI / 180;

/**
 * The camera AR (Fix list #44 Weather 8, option 1): the 3D scan drawn over the phone's camera
 * where it really stands (a live scan) or in front of you (a famous storm), turned by the
 * compass and tilt sensors. Without sensors (a computer), drag to look around.
 */
export default function ArCamera({
  built,
  set,
  change,
  has,
  me,
  close,
}: {
  built: Built;
  set: ArSettings;
  change: (p: Partial<ArSettings>) => void;
  has: string[];
  /** Where you are; null places the storm in front of you. */
  me: { lat: number; lon: number } | null;
  close: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const api = useRef<Api | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const [cam, setCam] = useState(true);
  const [panel, setPanel] = useState(false);
  const [hud, setHud] = useState({ heading: 0, sensors: false, far: "" });
  // The latest settings and placement, read by the frame loop.
  const live = useRef({ set, me });
  useEffect(() => {
    live.current = { set, me };
  });
  // Where the storm sits when placed in front of you: the heading you faced then.
  const placeAt = useRef<number | null>(null);

  const man = built.man;
  const W = man.shape[2] * man.dx; // metres per engine unit
  const [olat, olon] = man.origin;
  const toUnits = (lat: number, lon: number) => ({
    x: ((lon - olon) * kmLon(olat)) / W,
    z: (-(lat - olat) * KM_LAT) / W,
  });
  // Placed where it is when you're within 150 km of it; otherwise in front of you.
  const real =
    !!me &&
    Math.hypot((me.lon - olon) * kmLon(olat), (me.lat - olat) * KM_LAT) <
      150_000;
  const front = !real;

  // The camera feed (the back camera); without one the storms draw over the night sky.
  useEffect(() => {
    let stream: MediaStream | null = null;
    let gone = false;
    navigator.mediaDevices
      ?.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      })
      .then((s) => {
        if (gone) return s.getTracks().forEach((t) => t.stop());
        stream = s;
        if (video.current) {
          video.current.srcObject = s;
          void video.current.play().catch(() => undefined);
        }
      })
      .catch(() => !gone && setCam(false));
    if (!navigator.mediaDevices) queueMicrotask(() => setCam(false));
    return () => {
      gone = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  // The engine, see-through, its camera driven from here.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let gone = false;
    let raf = 0;
    const off: (() => void)[] = [];
    (async () => {
      const [THREE, { createScope }] = await Promise.all([
        import("three"),
        import("@/features/stormscope/engine"),
      ]);
      if (gone) return;
      const tier = document.documentElement.dataset.tier;
      const s0 = live.current.set;
      const a = (await createScope(THREE, el, {
        man,
        data: built.data,
        transparent: true,
        noControls: true,
        markScale: 0.2,
        fov: s0.fov,
        pixelRatio: Math.min(
          window.devicePixelRatio || 1,
          tier === "high" ? 1.5 : 1,
        ),
        state: {
          steps: tier === "high" ? 320 : tier === "low" ? 150 : 220,
          ...engineState(s0, man, s0.height, true),
        },
      })) as Api;
      if (gone) return a.dispose();
      api.current = a;
      setState("ok");

      // Sensors: absolute compass where the phone gives it (Android), else iPhone's
      // compass heading folded into its relative alpha.
      const sn = {
        alpha: 0,
        beta: 90,
        gamma: 0,
        have: false,
        abs: false,
        offset: null as number | null,
      };
      const onAbs = (e: DeviceOrientationEvent) => {
        if (e.alpha == null) return;
        sn.alpha = e.alpha;
        sn.beta = e.beta ?? 90;
        sn.gamma = e.gamma ?? 0;
        sn.have = true;
        sn.abs = true;
      };
      const onRel = (e: DeviceOrientationEvent) => {
        const x = e as DeviceOrientationEvent & {
          webkitCompassHeading?: number;
        };
        if (e.alpha == null || sn.abs) return;
        if (typeof x.webkitCompassHeading === "number") {
          const want = (360 - x.webkitCompassHeading - e.alpha + 720) % 360;
          sn.offset =
            sn.offset == null
              ? want
              : (sn.offset +
                  (((want - sn.offset + 540) % 360) - 180) * 0.1 +
                  360) %
                360;
        } else if (e.absolute) sn.offset = sn.offset ?? 0;
        else return;
        sn.alpha = e.alpha + (sn.offset ?? 0);
        sn.beta = e.beta ?? 90;
        sn.gamma = e.gamma ?? 0;
        sn.have = true;
      };
      window.addEventListener(
        "deviceorientationabsolute" as "deviceorientation",
        onAbs,
      );
      window.addEventListener("deviceorientation", onRel);
      off.push(() => {
        window.removeEventListener(
          "deviceorientationabsolute" as "deviceorientation",
          onAbs,
        );
        window.removeEventListener("deviceorientation", onRel);
      });

      // No sensors: drag to look around.
      const look = { yaw: 0, pitch: 12, x: 0, y: 0, down: false };
      const cv = el.parentElement!;
      const down = (e: PointerEvent) => {
        if (
          (e.target as HTMLElement).closest("button,input,label,[role=group]")
        )
          return;
        look.down = true;
        look.x = e.clientX;
        look.y = e.clientY;
      };
      const move = (e: PointerEvent) => {
        if (!look.down) return;
        look.yaw += (e.clientX - look.x) * 0.15;
        look.pitch = Math.max(
          -30,
          Math.min(80, look.pitch + (e.clientY - look.y) * 0.15),
        );
        look.x = e.clientX;
        look.y = e.clientY;
      };
      const up = () => (look.down = false);
      cv.addEventListener("pointerdown", down);
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      off.push(() => {
        cv.removeEventListener("pointerdown", down);
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
      });

      const euler = new THREE.Euler();
      const target = new THREE.Quaternion();
      const q = new THREE.Quaternion();
      const q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5));
      const q0 = new THREE.Quaternion();
      const zee = new THREE.Vector3(0, 0, 1);
      const fwd = new THREE.Vector3();
      let last = 0;
      let lastHud = 0;
      let started = false;
      const frame = (t: number) => {
        raf = requestAnimationFrame(frame);
        if (t - last < (tier === "low" ? 50 : 33) || document.hidden) return;
        last = t;
        const { set: s, me: here } = live.current;
        if (sn.have) {
          const screenA = (screen.orientation?.angle ?? 0) * D;
          // + turn moves the storms right: the view turns left by as much.
          euler.set(sn.beta * D, (sn.alpha + s.turn) * D, -sn.gamma * D, "YXZ");
          target
            .setFromEuler(euler)
            .multiply(q1)
            .multiply(q0.setFromAxisAngle(zee, -screenA));
        } else {
          euler.set(look.pitch * D, (-look.yaw + s.turn) * D, 0, "YXZ");
          target.setFromEuler(euler);
        }
        if (!started) q.copy(target);
        else q.slerp(target, 0.35);
        started = true;
        fwd.set(0, 0, -1).applyQuaternion(q);
        // The way the view faces in the scan's world, and (with the turn put back) the compass.
        const hw = (Math.atan2(fwd.x, -fwd.z) / D + 360) % 360;
        const heading = (hw + s.turn + 360) % 360;
        // In front of you: the storm (its rotation, or its middle) set `km` along the heading
        // you faced when the view opened or you tapped Place.
        let p: V3;
        const eye = 2 / W;
        if (!real || !here) {
          if (placeAt.current == null) placeAt.current = hw;
          const c = man.couplet;
          const tgt = c ? toUnits(c.lat, c.lon) : { x: 0, z: 0 };
          const h = placeAt.current * D;
          const d = (s.km * 1000) / W;
          p = {
            x: tgt.x - Math.sin(h) * d,
            y: eye,
            z: tgt.z + Math.cos(h) * d,
          };
        } else {
          const u = toUnits(here.lat, here.lon);
          p = { x: u.x, y: eye, z: u.z };
        }
        a.pose(p, q, s.fov);
        if (t - lastHud > 250) {
          lastHud = t;
          const c = man.couplet;
          let far = "";
          if (c) {
            const cu = toUnits(c.lat, c.lon);
            const dx = (cu.x - p.x) * W;
            const dz = (cu.z - p.z) * W;
            const brg = (Math.atan2(dx, -dz) / D + 360) % 360;
            far = `Rotation ${Math.round(Math.hypot(dx, dz) / 1609)} mi ${compass(brg)}`;
          }
          setHud({ heading, sensors: sn.have, far });
        }
      };
      raf = requestAnimationFrame(frame);
    })().catch(() => !gone && setState("error"));
    return () => {
      gone = true;
      cancelAnimationFrame(raf);
      off.forEach((f) => f());
      api.current?.dispose();
      api.current = null;
    };
    // The scan and its placement are fixed while the view is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [built]);

  useEffect(() => {
    void api.current?.set(engineState(set, man, set.height, true));
  }, [set, man]);

  // Esc closes on a computer; the page behind stays put.
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", k);
    const o = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", k);
      document.body.style.overflow = o;
    };
  }, [close]);

  const p = PRODUCTS[set.product];
  return (
    <div
      className="fixed inset-0 z-[80] touch-none select-none overflow-hidden bg-[radial-gradient(ellipse_at_50%_120%,#1a2233_0%,#07080d_70%)]"
      role="dialog"
      aria-modal="true"
      aria-label="Camera AR"
    >
      {cam && (
        <video
          ref={video}
          className="absolute inset-0 size-full object-cover"
          muted
          playsInline
          autoPlay
        />
      )}
      <div ref={box} className="absolute inset-0" aria-hidden />
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3 pt-[max(12px,env(safe-area-inset-top))]">
        <div className="grid gap-0.5 rounded-2xl bg-black/55 px-3 py-2 text-white backdrop-blur-sm">
          <b className="text-sm tabular-nums">
            {compass(hud.heading)} {Math.round(hud.heading)}°
          </b>
          <small className="text-[11px] opacity-80">
            {p?.label}
            {hud.far ? ` · ${hud.far}` : ""}
          </small>
          {!hud.sensors && state === "ok" && (
            <small className="text-[11px] opacity-80">
              Drag to look around
            </small>
          )}
        </div>
        <button
          type="button"
          onClick={close}
          aria-label="Close the camera"
          className="pointer-events-auto grid size-11 place-items-center rounded-full bg-black/55 text-white backdrop-blur-sm"
        >
          <X className="size-5" aria-hidden />
        </button>
      </div>
      {state !== "ok" && (
        <p className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-white">
          {state === "loading"
            ? "Opening the camera…"
            : "This phone couldn't draw the 3D scan (it needs WebGL 2)."}
        </p>
      )}
      {!cam && state === "ok" && (
        <p className="pointer-events-none absolute inset-x-0 top-24 text-center text-xs text-white/70">
          No camera here, so the storm is drawn over a night sky.
        </p>
      )}
      <div className="absolute inset-x-0 bottom-0 grid gap-2 p-3 pb-[max(12px,env(safe-area-inset-bottom))]">
        {panel && (
          <div className="max-h-[52vh] overflow-y-auto rounded-2xl bg-black/70 p-3 text-white backdrop-blur-md">
            <ArControls
              set={set}
              change={change}
              has={has}
              front={front}
              camera
            />
          </div>
        )}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPanel(!panel)}
            aria-expanded={panel}
            className="inline-flex min-h-11 items-center gap-2 rounded-2xl bg-black/60 px-4 text-sm font-bold text-white backdrop-blur-sm"
          >
            <Settings2 className="size-4" aria-hidden />{" "}
            {panel ? "Done" : "Products & settings"}
          </button>
          {front && (
            <button
              type="button"
              onClick={() => (placeAt.current = null)}
              className="inline-flex min-h-11 items-center gap-2 rounded-2xl bg-black/60 px-4 text-sm font-bold text-white backdrop-blur-sm"
            >
              <Crosshair className="size-4" aria-hidden /> Place ahead
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
