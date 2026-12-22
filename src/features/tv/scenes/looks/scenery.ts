import { type HudCtx, alpha } from "../video/clip";
import type { Sky } from "../video/icons";
import { mix, rng } from "../video/skyart";
import { bolt } from "../video/wow";
import {
  HEAD,
  HEAD_X,
  type Layers,
  type Win,
  clamp,
  cloudTone,
  cumulus,
  darkness,
  deck,
  fog,
  glow,
  lay,
  moonOrb,
  poles,
  rain,
  ridge,
  sky,
  skyAt,
  snow,
  stars,
  sun,
  thunderhead,
  town,
} from "./art";

/** How gray each kind of weather turns the sky. */
const GLOOM: Record<Sky, number> = {
  clear: 0,
  night: 0,
  partly: 0.12,
  wind: 0.2,
  fog: 0.6,
  cloudy: 0.42,
  snow: 0.55,
  mix: 0.64,
  rain: 0.64,
  storm: 0.72,
};

/**
 * One view out of a window: a town under the sky it will have. The light is the real sun's (or
 * moon's) height for that hour, and the weather is the forecast's: clouds drift, rain and snow
 * fall, storms flash.
 */
export function view(
  h: HudCtx,
  L: Layers,
  id: string,
  b: Win,
  o: {
    kind: Sky;
    /** The sun's and the moon's height in degrees, and the moment they were read. */
    alt: number;
    moonAlt: number;
    at: number;
    /** 0 to 1: how wet. */
    pop: number;
    seed: number;
    sun: string;
    moon: string;
    /** Room kept clear at the bottom for words, as a share of the height. */
    foot?: number;
    /** Where the sun or moon stands, 0 left to 1 right. */
    x?: number;
  },
) {
  if (b.w < 8 || b.h < 8) return;
  const { g, u, sec } = h;
  const night = darkness(o.alt);
  // A slight chance of rain is still mostly a day with sun in it.
  const wet = o.kind === "rain" ? clamp((o.pop - 0.1) / 0.45) : 1;
  const gloom =
    o.kind === "rain" ? 0.2 + (GLOOM.rain - 0.2) * wet : GLOOM[o.kind];
  const hy = b.y + b.h * (1 - (o.foot ?? 0.2));
  const up = hy - b.y;
  const key = `${o.kind}|${Math.round(o.alt)}|${o.seed}|${wet.toFixed(2)}`;
  const white = o.kind === "snow" || o.kind === "mix";
  const T = cloudTone(
    o.alt,
    o.kind === "storm" ? 0.75 : o.kind === "rain" ? 0.5 * wet : 0,
  );

  lay(
    h,
    L.part(h, `${id}sky`, key, b, (q) => {
      sky(q, { x: 0, y: 0, w: b.w, h: up + 2 }, o.alt, gloom);
      q.fillStyle = "#070a14";
      q.fillRect(0, up, b.w, b.h - up);
    }),
    b,
  );
  g.save();
  g.beginPath();
  g.rect(b.x, b.y, b.w, up);
  g.clip();
  stars(h, { ...b, h: up }, night * (1 - gloom), {
    n: 80,
    seed: o.seed + 3,
    fade: 0.3,
  });
  // The light in the sky: low suns are big and warm, a hidden one only brightens the cloud.
  const lx = b.x + b.w * (o.x ?? 0.68);
  const hid = clamp(gloom * 1.15);
  if (o.alt > -1) {
    const y = hy - up * clamp(0.16 + o.alt / 62, 0.1, 0.72);
    if (hid < 0.6)
      sun(h, lx, y, Math.min(b.w, up) * 0.085, {
        color: o.sun,
        a: 1 - hid * 0.5,
      });
    else glow(g, lx, y, b.w * 0.5, "#ffffff", 0.16);
  } else if (o.moonAlt > 3) {
    const y = hy - up * clamp(0.24 + o.moonAlt / 100, 0.2, 0.74);
    moonOrb(h, lx, y, Math.min(b.w, up) * 0.088, o.at, o.moon, 1 - hid * 0.8);
  }
  const near = clamp(1 - Math.abs(o.alt) / 14) * (1 - gloom * 0.7);
  g.globalCompositeOperation = "lighter";
  if (near > 0.02) glow(g, lx, hy, b.w * 0.95, "#ff9a52", 0.62 * near, 0.42);
  // The glow of the town itself after dark, or the bright rim of sky under a day's cloud.
  glow(
    g,
    b.x + b.w / 2,
    hy,
    b.w * 0.8,
    night > 0.4 ? "#ffb566" : "#dbe9ff",
    night > 0.4 ? 0.26 * night : 0.2 + 0.2 * gloom,
    0.26,
  );
  g.globalCompositeOperation = "source-over";

  const cloud = (
    n: string,
    cx: number,
    y: number,
    w: number,
    a: number,
    speed: number,
    seed: number,
    ratio = 0.42,
  ) => {
    const c = { x: 0, y: 0, w: w, h: w * ratio };
    const pic = L.part(h, `${id}${n}`, key, c, (q) =>
      (ratio < 0.36 ? deck : cumulus)(q, c.w, c.h, seed, T),
    );
    // Drifts across and comes round again.
    const run = b.w + w;
    const x = b.x - w + ((((cx * run + sec * speed * u) % run) + run) % run);
    g.globalAlpha = a * (1 - night * 0.35);
    lay(h, pic, { ...c, x, y: b.y + y * up });
    g.globalAlpha = 1;
  };
  const covered = (n: string, y: number, a: number) => {
    const c = { x: 0, y: 0, w: b.w * 1.3, h: up * 0.46 };
    const pic = L.part(h, `${id}${n}`, key, c, (q) =>
      deck(q, c.w, c.h, o.seed + 5, T),
    );
    g.globalAlpha = a;
    lay(h, pic, {
      ...c,
      x: b.x - b.w * 0.15 + Math.sin(sec * 0.06 + o.seed) * b.w * 0.1,
      y: b.y + y * up,
    });
    g.globalAlpha = 1;
  };
  switch (o.kind) {
    case "clear":
      cloud("a", 0.36, 0.5, b.w * 0.44, 0.75, 3, o.seed);
      break;
    case "night":
      cloud("a", 0.36, 0.56, b.w * 0.5, 0.42, 3, o.seed);
      break;
    case "partly":
      cloud("a", 0.36, 0.2, b.w * 0.62, 0.95, 4, o.seed);
      cloud("b", 0.86, 0.42, b.w * 0.74, 0.95, 6, o.seed + 3);
      break;
    case "wind":
      cloud("a", 0.2, 0.18, b.w * 0.6, 0.9, 34, o.seed);
      cloud("b", 0.72, 0.4, b.w * 0.5, 0.9, 46, o.seed + 3);
      break;
    case "cloudy":
      covered("d", -0.12, 0.96);
      cloud("a", 0.42, 0.24, b.w * 0.86, 0.95, 5, o.seed);
      cloud("b", 0.92, 0.42, b.w * 0.7, 0.9, 7, o.seed + 3);
      break;
    case "storm": {
      const ht = up * 1.02;
      const c = { x: 0, y: 0, w: ht * HEAD, h: ht };
      const pic = L.part(h, `${id}cb`, key, c, (q) =>
        thunderhead(q, ht, o.seed + 2, T, 0.7),
      );
      const cx = b.x + b.w * 0.44;
      lay(h, pic, { ...c, x: cx - c.w * HEAD_X, y: b.y - up * 0.08 });
      const every = 2.7;
      const turn = Math.floor((sec + o.seed) / every);
      const age = (sec + o.seed) % every;
      const f = age < 0.4 ? Math.abs(Math.sin(age * 30)) * (1 - age / 0.4) : 0;
      g.globalCompositeOperation = "lighter";
      glow(g, cx, b.y + up * 0.42, up * 0.5, "#dce6ff", 0.75 * f);
      g.globalCompositeOperation = "source-over";
      const r = rng(turn * 17 + o.seed);
      const x = cx + (r() - 0.5) * b.w * 0.36;
      bolt(h, [x, b.y + up * 0.76], [x + (r() - 0.5) * b.w * 0.2, hy], age, {
        seed: turn + o.seed,
        color: "#d5e2ff",
        width: 3,
      });
      break;
    }
    case "fog":
      cloud("a", 0.4, 0.12, b.w * 0.9, 0.5, 3, o.seed);
      break;
    default:
      covered("d", -0.14, 1);
      if (wet > 0.4) covered("e", 0.06, 0.9);
      else cloud("a", 0.4, 0.28, b.w * 0.8, 0.95, 5, o.seed);
  }
  g.restore();

  // The town, its windows lit after dark, roofs white where it snows.
  lay(
    h,
    L.part(h, `${id}town`, key, { ...b, h: b.h }, (q) => {
      const far = skyAt(o.alt, Math.max(gloom, 0.2));
      ridge(
        q,
        { x: 0, y: up - 40 * u, w: b.w, h: 40 * u },
        36 * u,
        mix(far[2], "#050812", 0.62),
        o.seed,
        up + 2,
      );
      const s = Math.min(46 * u, up * 0.16);
      const c = mix("#070b15", far[2], 0.15 * (1 - night));
      poles(q, -10 * u, b.w + 40 * u, up + 2, s * 1.2, mix(c, "#000000", 0.2));
      town(q, 0, b.w, up + 1, s, o.seed * 7 + 9, {
        color: () => c,
        lit: () => clamp(night * 1.3 + (gloom > 0.6 ? 0.45 : 0)),
        dense: 0.5,
      });
      const e = q.createLinearGradient(0, up, 0, b.h);
      const ground = white
        ? mix("#cfdcf0", "#1c2740", 0.35 + night * 0.4)
        : "#0a0f1c";
      e.addColorStop(0, ground);
      e.addColorStop(1, white ? "#0d1426" : "#04060d");
      q.fillStyle = e;
      q.fillRect(0, up, b.w, b.h - up);
    }),
    b,
  );
  const air = { ...b, h: up + 4 * u };
  if (o.kind === "rain" || o.kind === "storm")
    rain(h, air, 0.3 + 0.7 * Math.max(o.pop, wet * 0.6), {
      seed: o.seed,
      n: Math.round(30 + 70 * wet),
      slant: 0.18,
    });
  if (o.kind === "mix") {
    rain(h, air, 0.4, { seed: o.seed, n: 50 });
    snow(h, air, 0.5, o.seed, 40);
  }
  if (o.kind === "snow") snow(h, air, 0.6 + 0.4 * o.pop, o.seed, 90);
  if (o.kind === "fog") fog(h, { ...b, y: b.y + up * 0.3, h: up * 0.8 }, 1);
  if (o.kind === "wind") {
    const r = rng(o.seed);
    g.save();
    g.beginPath();
    g.rect(b.x, b.y, b.w, up);
    g.clip();
    g.lineCap = "round";
    for (let i = 0; i < 9; i++) {
      const y = b.y + up * (0.14 + 0.78 * r());
      const len = b.w * (0.16 + 0.2 * r());
      const run = b.w + len * 2;
      const x = b.x - len + ((r() * run + sec * (150 + 130 * r()) * u) % run);
      const gr = g.createLinearGradient(x - len, 0, x, 0);
      gr.addColorStop(0, alpha("#ffffff", 0));
      gr.addColorStop(1, alpha("#ffffff", 0.55));
      g.strokeStyle = gr;
      g.lineWidth = 2.4 * u;
      g.beginPath();
      g.moveTo(x - len, y);
      g.quadraticCurveTo(x - len / 2, y + 7 * u * Math.sin(i), x, y);
      g.stroke();
    }
    g.restore();
  }
}
