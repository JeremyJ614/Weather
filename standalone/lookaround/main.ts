/**
 * Storm Look-Around (Fix list #44 Weather 8, option 3): a standalone app in one HTML file. It reads a
 * NEXRAD Level II volume straight from NOAA's open archive on AWS (the newest one near you, or a famous
 * tornado's), builds it in 3D on the phone and puts you inside the scene: turn the phone to look around.
 * Nothing here talks to the Weather Center; it shares only source code at build time.
 */
import * as THREE from "three";
import { createScope } from "@/features/stormscope/engine";
import { gridVolume, type Built } from "@/features/ar/volume";
import {
  readWholeVolume,
  setDecoderWorker,
} from "@/features/replay/radar/level2/scan";
import { nearestSites, siteById } from "@/features/replay/radar/level2/sites";
import {
  newestVolume,
  pickVolume,
  volumesAround,
} from "@/features/replay/radar/level2/volumes";

declare const __DECODER_WORKER__: string;
setDecoderWorker(
  () =>
    new Worker(
      URL.createObjectURL(
        new Blob([__DECODER_WORKER__], { type: "text/javascript" }),
      ),
    ),
);

type Preset = {
  name: string;
  when: string;
  radar: string;
  at: string;
  lat: number;
  lon: number;
  u: number;
  v: number;
};
const PRESETS: Preset[] = [
  {
    name: "Moore, Oklahoma (EF5)",
    when: "20 May 2013",
    radar: "KTLX",
    at: "2013-05-20T20:12:29Z",
    lat: 35.317,
    lon: -97.554,
    u: 8,
    v: 2,
  },
  {
    name: "El Reno, Oklahoma (widest tornado)",
    when: "31 May 2013",
    radar: "KTLX",
    at: "2013-05-31T23:14:34Z",
    lat: 35.457,
    lon: -97.999,
    u: 9,
    v: 1,
  },
  {
    name: "Joplin, Missouri (EF5)",
    when: "22 May 2011",
    radar: "KSGF",
    at: "2011-05-22T22:38:58Z",
    lat: 37.054,
    lon: -94.539,
    u: 9,
    v: 0,
  },
  {
    name: "Tuscaloosa, Alabama (EF4)",
    when: "27 April 2011",
    radar: "KBMX",
    at: "2011-04-27T22:10:35Z",
    lat: 33.19,
    lon: -87.552,
    u: 18,
    v: 8,
  },
  {
    name: "Andover, Kansas (EF3)",
    when: "29 April 2022",
    radar: "KICT",
    at: "2022-04-30T01:03:46Z",
    lat: 37.627,
    lon: -97.188,
    u: 7,
    v: 6,
  },
  {
    name: "Rolling Fork, Mississippi (EF4)",
    when: "24 March 2023",
    radar: "KDGX",
    at: "2023-03-25T01:06:51Z",
    lat: 32.911,
    lon: -90.898,
    u: 13,
    v: 11,
  },
  {
    name: "Greenfield, Iowa (EF4)",
    when: "21 May 2024",
    radar: "KDMX",
    at: "2024-05-21T20:37:57Z",
    lat: 41.283,
    lon: -94.485,
    u: 12,
    v: 12,
  },
];
const PRODUCTS = [
  { label: "Reflectivity", field: "reflectivity", overlay: "" },
  {
    label: "Rotation + reflectivity",
    field: "reflectivity",
    overlay: "azshear",
  },
  { label: "Velocity", field: "velocity", overlay: "" },
  { label: "Storm-relative velocity", field: "srv", overlay: "" },
  { label: "Rotation", field: "azshear", overlay: "" },
  {
    label: "Debris (correlation)",
    field: "cross_correlation_ratio",
    overlay: "",
  },
];
const S = {
  product: 1,
  thresh: 35,
  opac: 1,
  height: 1.5,
  turn: 0,
  fov: 62,
  km: 32,
  clear: 3,
};

const $ = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const say = (t: string, bad = false) => {
  const e = $("status");
  e.textContent = t;
  e.dataset.bad = bad ? "1" : "";
};
const KM_LAT = 110950,
  kmLon = (lat: number) => 111320 * Math.cos((lat * Math.PI) / 180),
  D = Math.PI / 180;
const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const compass = (d: number) =>
  COMPASS[Math.round((((d % 360) + 360) % 360) / 45) % 8];
const mb = (n: number) => `${(n / 1048576).toFixed(1)} MB`;

const locate = () =>
  new Promise<{ lat: number; lon: number }>((ok, no) =>
    navigator.geolocation
      ? navigator.geolocation.getCurrentPosition(
          (p) => ok({ lat: p.coords.latitude, lon: p.coords.longitude }),
          () =>
            no(
              new Error(
                "Location is off. Turn it on for this app and try again.",
              ),
            ),
          { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 },
        )
      : no(new Error("This phone can't share its location.")),
  );

/** Storm motion near a place from IEM's NEXRAD storm attributes (median of the cells within 150 km). */
async function motionNear(lat: number, lon: number) {
  try {
    const j = await (
      await fetch(
        "https://mesonet.agron.iastate.edu/geojson/nexrad_attr.geojson",
      )
    ).json();
    const ms = (j.features ?? [])
      .map(
        (f: {
          geometry: { coordinates: number[] };
          properties: { drct: number; sknt: number };
        }) => ({
          c: f.geometry.coordinates,
          d: f.properties.drct,
          s: f.properties.sknt * 0.5144,
        }),
      )
      .filter(
        (x: { c: number[]; s: number }) =>
          x.s > 0 &&
          Math.hypot((x.c[0] - lon) * kmLon(lat), (x.c[1] - lat) * KM_LAT) <
            150000,
      );
    if (!ms.length) return { u: 0, v: 0 };
    const mid = (a: number[]) => a.sort((x, y) => x - y)[a.length >> 1];
    return {
      u: mid(
        ms.map(
          (m: { d: number; s: number }) =>
            m.s * Math.sin(((m.d + 180) * Math.PI) / 180),
        ),
      ),
      v: mid(
        ms.map(
          (m: { d: number; s: number }) =>
            m.s * Math.cos(((m.d + 180) * Math.PI) / 180),
        ),
      ),
    };
  } catch {
    return { u: 0, v: 0 };
  }
}

async function build(
  site: string,
  at: number | "newest",
  center: { lat: number; lon: number },
  motion: { u: number; v: number },
  name: string,
) {
  say(
    `Asking ${site} for its ${at === "newest" ? "newest" : "archived"} scan…`,
  );
  const vol =
    at === "newest"
      ? await newestVolume(site)
      : pickVolume(await volumesAround(site, at), at);
  if (!vol) throw new Error(`${site} has no scan for that time.`);
  if (at === "newest" && Date.now() / 1000 - vol.time > 1800)
    throw new Error(`${site}'s newest scan is over half an hour old.`);
  const whole = await readWholeVolume(vol, {
    onProgress: (p) => say(`Reading ${site}'s whole scan: ${mb(p.bytes)}`),
  });
  const lowEnd = Math.min(screen.width, screen.height) < 400;
  return gridVolume(
    whole,
    {
      ...center,
      km: 120,
      n: lowEnd ? 180 : 240,
      nz: 48,
      top: 16000,
      motion,
      name,
    },
    (d) => say(`Building it in 3D: ${Math.round(d * 100)}%`),
  );
}

type Api = {
  set: (p: object) => Promise<void>;
  dispose: () => void;
  pose: (
    p: { x: number; y: number; z: number },
    q: { x: number; y: number; z: number; w: number },
    fov?: number,
  ) => void;
};
let api: Api | null = null;
let stop: (() => void) | null = null;
const state = (m: Built["man"]) => {
  const p = PRODUCTS[S.product],
    W = m.shape[2] * m.dx;
  return {
    field: p.field,
    overlay: p.overlay,
    thresh: S.thresh,
    opac: S.opac,
    ve: S.height,
    cutTop: 1,
    mark: true,
    near: (S.clear * 1000) / W,
  };
};

/** The look-around view: you stand in the scene (a live scan where you are, a famous one in front of you). */
async function look(
  b: Built,
  me: { lat: number; lon: number } | null,
  title: string,
) {
  $("start").hidden = true;
  $("view").hidden = false;
  $("title").textContent = title;
  const man = b.man,
    W = man.shape[2] * man.dx,
    [olat, olon] = man.origin;
  const toU = (lat: number, lon: number) => ({
    x: ((lon - olon) * kmLon(olat)) / W,
    z: (-(lat - olat) * KM_LAT) / W,
  });
  const el = $("scene");
  el.innerHTML = "";
  const has = Object.keys(man.frames[0].fields);
  api = (await createScope(THREE, el, {
    man,
    data: b.data,
    transparent: true,
    noControls: true,
    markScale: 0.2,
    fov: S.fov,
    pixelRatio: Math.min(window.devicePixelRatio || 1, 1.5),
    state: {
      steps: Math.min(screen.width, screen.height) < 400 ? 170 : 240,
      ...state(man),
    },
  })) as Api;
  // Products this scan has.
  const pills = $("products");
  pills.innerHTML = "";
  PRODUCTS.forEach((p, i) => {
    if (!has.includes(p.field) || (p.overlay && !has.includes(p.overlay)))
      return;
    const btn = document.createElement("button");
    btn.textContent = p.label;
    btn.setAttribute("aria-pressed", String(S.product === i));
    btn.onclick = () => {
      S.product = i;
      pills
        .querySelectorAll("button")
        .forEach((x) => x.setAttribute("aria-pressed", String(x === btn)));
      void api?.set(state(man));
    };
    pills.appendChild(btn);
  });
  // Sensors (absolute compass on Android, compass heading folded in on iPhone), else drag to look.
  const sn = {
    a: 0,
    b: 90,
    g: 0,
    have: false,
    abs: false,
    off: null as number | null,
  };
  const onAbs = (e: DeviceOrientationEvent) => {
    if (e.alpha == null) return;
    sn.a = e.alpha;
    sn.b = e.beta ?? 90;
    sn.g = e.gamma ?? 0;
    sn.have = sn.abs = true;
  };
  const onRel = (e: DeviceOrientationEvent) => {
    const x = e as DeviceOrientationEvent & { webkitCompassHeading?: number };
    if (e.alpha == null || sn.abs) return;
    if (typeof x.webkitCompassHeading === "number") {
      const want = (360 - x.webkitCompassHeading - e.alpha + 720) % 360;
      sn.off =
        sn.off == null
          ? want
          : (sn.off + (((want - sn.off + 540) % 360) - 180) * 0.1 + 360) % 360;
    } else if (e.absolute) sn.off = sn.off ?? 0;
    else return;
    sn.a = e.alpha + (sn.off ?? 0);
    sn.b = e.beta ?? 90;
    sn.g = e.gamma ?? 0;
    sn.have = true;
  };
  addEventListener("deviceorientationabsolute" as "deviceorientation", onAbs);
  addEventListener("deviceorientation", onRel);
  const lk = { yaw: 0, pitch: 10, x: 0, y: 0, down: false };
  const down = (e: PointerEvent) => {
    if ((e.target as HTMLElement).closest("button,input,label,#panel")) return;
    lk.down = true;
    lk.x = e.clientX;
    lk.y = e.clientY;
  };
  const move = (e: PointerEvent) => {
    if (!lk.down) return;
    lk.yaw += (e.clientX - lk.x) * 0.15;
    lk.pitch = Math.max(
      -30,
      Math.min(80, lk.pitch + (e.clientY - lk.y) * 0.15),
    );
    lk.x = e.clientX;
    lk.y = e.clientY;
  };
  const up = () => (lk.down = false);
  $("view").addEventListener("pointerdown", down);
  addEventListener("pointermove", move);
  addEventListener("pointerup", up);
  const euler = new THREE.Euler(),
    target = new THREE.Quaternion(),
    q = new THREE.Quaternion(),
    q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)),
    q0 = new THREE.Quaternion(),
    zee = new THREE.Vector3(0, 0, 1),
    fwd = new THREE.Vector3(),
    upV = new THREE.Vector3();
  let raf = 0,
    last = 0,
    hudAt = 0,
    started = false,
    placeAt: number | null = null;
  const real =
    !!me &&
    Math.hypot((me.lon - olon) * kmLon(olat), (me.lat - olat) * KM_LAT) <
      150000;
  const horizon = $("horizon"),
    hud = $("hud");
  const frame = (t: number) => {
    raf = requestAnimationFrame(frame);
    if (t - last < 33 || document.hidden || !api) return;
    last = t;
    if (sn.have) {
      euler.set(sn.b * D, (sn.a + S.turn) * D, -sn.g * D, "YXZ");
      target
        .setFromEuler(euler)
        .multiply(q1)
        .multiply(
          q0.setFromAxisAngle(zee, -(screen.orientation?.angle ?? 0) * D),
        );
    } else {
      euler.set(lk.pitch * D, (-lk.yaw + S.turn) * D, 0, "YXZ");
      target.setFromEuler(euler);
    }
    if (!started) q.copy(target);
    else q.slerp(target, 0.35);
    started = true;
    fwd.set(0, 0, -1).applyQuaternion(q);
    const hw = (Math.atan2(fwd.x, -fwd.z) / D + 360) % 360,
      heading = (hw + S.turn + 360) % 360;
    let p: { x: number; y: number; z: number };
    const eye = 2 / W;
    if (!real) {
      if (placeAt == null) placeAt = hw;
      const c = man.couplet,
        tg = c ? toU(c.lat, c.lon) : { x: 0, z: 0 },
        h = placeAt * D,
        d = (S.km * 1000) / W;
      p = { x: tg.x - Math.sin(h) * d, y: eye, z: tg.z + Math.cos(h) * d };
    } else {
      const u = toU(me!.lat, me!.lon);
      p = { x: u.x, y: eye, z: u.z };
    }
    api.pose(p, q, S.fov);
    // The horizon line and the ground follow the phone's tilt and roll.
    const pitch = Math.asin(Math.max(-1, Math.min(1, fwd.y))) / D;
    upV.set(0, 1, 0).applyQuaternion(q);
    const roll =
      Math.atan2(-new THREE.Vector3(1, 0, 0).applyQuaternion(q).y, upV.y) / D;
    horizon.style.transform = `rotate(${-roll}deg) translateY(${(pitch / S.fov) * 100}vh)`;
    if (t - hudAt > 250) {
      hudAt = t;
      const c = man.couplet;
      let far = "";
      if (c) {
        const cu = toU(c.lat, c.lon),
          dx = (cu.x - p.x) * W,
          dz = (cu.z - p.z) * W;
        far = ` · rotation ${Math.round(Math.hypot(dx, dz) / 1609)} mi ${compass((Math.atan2(dx, -dz) / D + 360) % 360)}`;
      }
      hud.textContent = `${compass(heading)} ${Math.round(heading)}°${far}${sn.have ? "" : " · drag to look around"}`;
    }
  };
  raf = requestAnimationFrame(frame);
  $("ahead").hidden = real;
  ($("km").closest("label") as HTMLElement).hidden = real;
  $("ahead").onclick = () => (placeAt = null);
  stop = () => {
    cancelAnimationFrame(raf);
    removeEventListener(
      "deviceorientationabsolute" as "deviceorientation",
      onAbs,
    );
    removeEventListener("deviceorientation", onRel);
    $("view").removeEventListener("pointerdown", down);
    removeEventListener("pointermove", move);
    removeEventListener("pointerup", up);
    api?.dispose();
    api = null;
  };
}

async function askMotion() {
  const DOE = (
    window as unknown as {
      DeviceOrientationEvent?: { requestPermission?: () => Promise<string> };
    }
  ).DeviceOrientationEvent;
  if (DOE?.requestPermission)
    await DOE.requestPermission().catch(() => "denied");
}

async function run(
  job: () => Promise<{
    b: Built;
    me: { lat: number; lon: number } | null;
    title: string;
  }>,
) {
  document
    .querySelectorAll<HTMLButtonElement>("#start button")
    .forEach((b) => (b.disabled = true));
  try {
    await askMotion();
    const r = await job();
    say("");
    await look(r.b, r.me, r.title);
  } catch (e) {
    say(e instanceof Error ? e.message : "That didn't work. Try again.", true);
  } finally {
    document
      .querySelectorAll<HTMLButtonElement>("#start button")
      .forEach((b) => (b.disabled = false));
  }
}

function init() {
  const sel = $<HTMLSelectElement>("preset");
  PRESETS.forEach((p, i) => {
    const o = document.createElement("option");
    o.value = String(i);
    o.textContent = `${p.name} · ${p.when}`;
    sel.appendChild(o);
  });
  $("near").onclick = () =>
    run(async () => {
      say("Finding you…");
      const me = await locate();
      const near = nearestSites(me.lat, me.lon, 3).filter((s) => s.km < 230);
      if (!near.length)
        throw new Error("No NEXRAD radar is within 140 miles of you.");
      const motion = await motionNear(me.lat, me.lon);
      let err: unknown = null;
      for (const s of near) {
        try {
          const b = await build(s.id, "newest", me, motion, `${s.id} newest`);
          return {
            b,
            me,
            title: `${s.id} · newest scan · ${Math.round(s.km * 0.621)} mi away`,
          };
        } catch (e) {
          err = e;
        }
      }
      throw err instanceof Error
        ? err
        : new Error("No radar near you has a recent scan.");
    });
  $("famous").onclick = () =>
    run(async () => {
      const p = PRESETS[+sel.value];
      const b = await build(
        p.radar,
        Date.parse(p.at) / 1000,
        { lat: p.lat, lon: p.lon },
        { u: p.u, v: p.v },
        p.name,
      );
      return { b, me: null, title: `${p.name} · ${p.when} · ${p.radar}` };
    });
  $("back").onclick = () => {
    stop?.();
    stop = null;
    $("view").hidden = true;
    $("start").hidden = false;
  };
  $("gear").onclick = () => {
    const pn = $("panel");
    pn.hidden = !pn.hidden;
  };
  const bind = (
    id: string,
    key: keyof typeof S,
    fmt: (v: number) => string,
    apply = true,
  ) => {
    const i = $<HTMLInputElement>(id),
      out = $(`${id}-v`);
    i.value = String(S[key]);
    out.textContent = fmt(S[key]);
    i.oninput = () => {
      S[key] = +i.value;
      out.textContent = fmt(S[key]);
      if (apply && api)
        void api.set({
          thresh: S.thresh,
          opac: S.opac,
          ve: S.height,
          near: (S.clear * 1000) / 120000,
        });
    };
  };
  bind("thresh", "thresh", (v) => `${v} dBZ`);
  bind("opac", "opac", (v) => `${v.toFixed(1)}×`);
  bind("height", "height", (v) => (v === 1 ? "true height" : `${v}× taller`));
  bind("clear", "clear", (v) => (v ? `${(v * 0.621).toFixed(1)} mi` : "off"));
  bind("turn", "turn", (v) => `${v > 0 ? "+" : ""}${v}°`, false);
  bind("fov", "fov", (v) => `${v}°`, false);
  bind("km", "km", (v) => `${Math.round(v * 0.621)} mi`, false);
  if (!siteById("KTLX")) say("Radar list missing.", true);
}
init();
