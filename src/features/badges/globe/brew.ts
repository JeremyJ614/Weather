import {
  SCENES,
  type Bolt,
  type Scene,
  type SceneId,
  type Vec4,
} from "./scene";
import { mix, TIERS, tonesAt, type Rgb } from "./tone";
import type { Sealed } from "./sealed";

/** Everything the shader needs for one globe: its switches and its numbers. */
export type Brew = {
  on: Record<string, number>;
  u: Record<string, number | number[]>;
  /** Lists of vec4, flat. */
  lists: Record<string, number[]>;
  bolts: Bolt[];
};
export type Order = {
  scene: SceneId;
  /** 0 common … 3 legendary: which stand it sits on. */
  tier: number;
  /** Anything that is the member's own (badge and minute): where in the noise this storm lives. */
  seed: string;
  sealed?: Sealed | null;
  /** The owner's own color for the tier, when it isn't the usual one. */
  gem?: Rgb | null;
};

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));

/** A small repeatable random row from a text. */
export function dice(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++)
    h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The most pieces of lightning one picture may have (a phone's shader holds 224 vec4). */
const MOST = 88;
/** A bolt broken in half again and again, then its branches. */
function strike(b: Bolt, r: () => number, a: number[], z: number[]) {
  const gauss = () =>
    Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(2 * Math.PI * r());
  const crack = (from: Rgb, to: Rgb, w: number, deep: number, wild: number) => {
    let line = [from, to];
    for (let k = 0; k < deep; k++) {
      const next = [line[0]];
      for (let i = 1; i < line.length; i++) {
        const [p, q] = [line[i - 1], line[i]];
        const len = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) * 0.13;
        next.push(
          [0, 1, 2].map(
            (j) => (p[j] + q[j]) / 2 + gauss() * len * wild * (j ? 0.6 : 1),
          ) as Rgb,
          q,
        );
      }
      line = next;
    }
    for (let i = 1; i < line.length && a.length < MOST * 4; i++) {
      a.push(...line[i - 1], w);
      z.push(...line[i], w);
    }
    return line;
  };
  const wild = 1 + (b.wild ?? 0);
  const main = crack(b.a, b.b, b.w, 4, wild);
  for (let i = 0; i < b.arms; i++) {
    const k = 3 + Math.floor(r() * 9);
    const side = (r() < 0.5 ? -1 : 1) * (0.1 + r() * 0.22);
    const p = main[k];
    crack(
      p,
      [
        p[0] + (b.b[0] - b.a[0]) * 0.34 + side,
        Math.max(-0.49, p[1] + (b.b[1] - b.a[1]) * (0.28 + 0.14 * r())),
        p[2] + (b.b[2] - b.a[2]) * 0.34 + (r() - 0.5) * 0.12,
      ],
      b.w * 0.42,
      3,
      wild,
    );
  }
}

/** The bolts of an order, broken along their way by `r`. The count of pieces is always the same. */
function pieces(bolts: Bolt[], r: () => number) {
  const a: number[] = [];
  const z: number[] = [];
  for (const b of bolts) strike(b, r, a, z);
  return { uA: a, uB: z };
}
/** The same storm's next strike: new paths from the same cloud (the live globe). */
export function strikeAgain(b: Brew, seed: string) {
  return b.bolts.length ? pieces(b.bolts, dice(seed)) : null;
}

const RAINS = new Set([
  51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99,
]);

/** The badge's scene under the sky it was earned in. */
export function brew(o: Order): Brew {
  const s: Scene = SCENES[o.scene];
  const w = o.sealed ?? null;
  const r = dice(o.seed);
  const keep = new Set(s.keep ?? []);
  const all = keep.has("all");
  const free = w && !all;
  const ownSun = !free || keep.has("sun");
  const ownClouds = !free || keep.has("cloud");

  // The hour: the real height of the sun. A scene's own colors fade as the hour moves away from its.
  const alt = ownSun ? s.sun : clamp(w!.sun, -18, 55);
  const t = tonesAt(alt);
  const near = clamp(1 - Math.abs(alt - s.sun) / 26);
  const k = (s.tint?.k ?? 0) * (ownSun ? 1 : 0.25 + 0.75 * near);
  let sky0 = s.tint?.sky0 ? mix(t.sky0, s.tint.sky0, k) : t.sky0;
  let sky1 = s.tint?.sky1 ? mix(t.sky1, s.tint.sky1, k) : t.sky1;
  let key = s.tint?.key ? mix(t.key, s.tint.key, k) : t.key;
  let sunC = t.sunC;
  const cloud = s.tint?.cloud ?? ([0.95, 0.97, 1] as Rgb);

  // The clouds of that hour: a gray lid when it was overcast, and less sun under it.
  const cover = free ? w.cloud / 100 : 0;
  const lid = free ? clamp((cover - 0.55) / 0.45) : 0;
  const deck = Math.max(s.deck ?? 0, ownClouds ? lid * 0.35 : lid);
  if (lid > 0) {
    const gray = (c: Rgb, m: number): Rgb => {
      const g = (c[0] + c[1] + c[2]) / 3;
      return mix(c, [g * 0.86, g * 0.94, g * 1.06], m);
    };
    const m = lid * (ownSun ? 0.35 : 0.62);
    sky0 = gray(sky0, m);
    sky1 = gray(sky1, m);
    key = gray(key, m).map((x) => x * (1 - 0.3 * m)) as Rgb;
    sunC = sunC.map((x) => x * (1 - m)) as Rgb;
  }

  const wet = free ? clamp(w.rain / 6) : 0;
  const rains = free && (RAINS.has(w.code) || w.rain > 0.1);
  const flakes = free && w.snow > 0.02 ? clamp(0.3 + w.snow / 2.2) : 0;
  const thunder = free && w.code >= 95;
  const foggy = free && (w.code === 45 || w.code === 48);
  const frost = Math.max(
    s.frost ?? 0,
    flakes ? clamp(0.45 + flakes * 0.6) : free && w.temp <= 24 ? 0.22 : 0,
  );
  const east = free ? -Math.sin((w.dir * Math.PI) / 180) : 0;
  const lean = clamp(
    (s.lean ?? 0) + (free ? (east || 1) * clamp((w.gust - 8) / 45) * 0.8 : 0),
    -0.9,
    0.9,
  );

  const bolts: Bolt[] = [...(s.bolts ?? [])];
  if (thunder && !bolts.length)
    bolts.push({
      a: [0.44, 0.3, -0.16],
      b: [0.5 + (r() - 0.5) * 0.2, -0.5, -0.2],
      w: 0.9,
      arms: 2,
    });
  const lit = pieces(bolts, r);
  const flash = s.flash ?? ([0.72, 0.82, 1] as Rgb);
  const at = bolts[0]?.a;

  // The moon, where it really stood, on the nights it was up.
  const moonUp = !!free && alt < -2 && w.moon[0] > 3 && cover < 0.92;
  const moon: Vec4 = moonUp
    ? [
        // East on the left, west on the right, and never behind the window's shine.
        0.26 + 0.36 * Math.sin(((w.moon[1] - 180) * Math.PI) / 180),
        0.06 + clamp(w.moon[0] / 70) * 0.36,
        w.moon[2],
        1 - cover * 0.6,
      ]
    : [0, 0.4, 0, 0];

  const disc = s.disc ?? [-0.52, -0.2 + clamp(alt / 30) * 0.5];
  const sunny = alt > -1.5 && alt < 24 && lid < 0.75;
  const dz = Math.sqrt(Math.max(0.05, 1 - disc[0] ** 2 - disc[1] ** 2));
  const sd = [disc[0], Math.max(0.07, disc[1] + 0.5), dz];
  const sl = Math.hypot(...sd);
  const l = s.light ?? t.l;
  const ll = Math.hypot(...l);
  const stars = t.stars * (1 - cover * 0.85);

  const puffs = (s.puffs ?? []).map((p): number[] => {
    if (s.on.K === 2) return ownClouds ? p : [0, 0, 0, clamp(0.12 + cover)];
    const j = () => (r() - 0.5) * 0.05;
    const big = ownClouds ? 1 : 0.86 + 0.3 * cover;
    return s.on.K === 13
      ? [...p]
      : [p[0] + j(), p[1] + j(), p[2] + j(), p[3] * big * (0.96 + r() * 0.1)];
  });
  const funnels = s.funnels ?? [];
  const rain = rains
    ? Math.max(s.rain?.k ?? 0, 0.35 + 0.75 * wet)
    : (s.rain?.k ?? 0);
  const m = TIERS[o.tier] ?? TIERS[0];

  return {
    on: {
      ...s.on,
      TIER: o.tier,
      SEG: lit.uA.length / 4,
      PN: puffs.length,
      FN: funnels.length,
      RAINY: +(rain > 0 && !flakes),
      SNOWY: +(flakes > 0 || (s.snow ?? 0) > 0),
      DECKY: +(deck > 0.02 && s.on.K !== 2 && s.on.K !== 10),
      FOGGY: +(foggy || (s.fog ?? 0) > 0),
      AURORA: +((s.aurora ?? 0) > 0),
      SUNNY: +sunny,
      NIGHT: +(stars > 0.04),
      MOONY: +moonUp,
      BOW: +((s.bow ?? 0) > 0),
    },
    u: {
      uS: [r(), r(), r()],
      uMetal: m.metal,
      uGem: o.gem ?? m.gem,
      uSky0: sky0,
      uSky1: sky1,
      uKey: key,
      uL: l.map((x) => x / ll),
      uCl: cloud,
      uSun: [disc[0], disc[1], dz, 0.055],
      uSd: sd.map((x) => x / sl),
      uSunC: sunC,
      uMoon: moon,
      uFl: flash,
      uFp: at
        ? [
            at[0],
            at[1] + 0.12,
            at[2] + 0.06,
            0.034 * (bolts[0].w < 0.5 ? 0.5 : 1),
          ]
        : [0, 0.2, 0, 0],
      uLean: lean,
      uRain: rain,
      uSnow: Math.max(flakes, s.snow ?? 0),
      uDeck: deck * 0.62,
      uFog: Math.max(foggy ? 0.55 : 0, s.fog ?? 0),
      uStars: stars,
      uAur: s.aurora ?? 0,
      uBow: s.bow ?? 0,
      uFrost: frost,
      uAmb: t.amb,
      uWave: (s.wave ?? 1) * (free ? 0.75 + clamp(w.wind / 28) * 1.1 : 1),
      uAn: s.anvil ?? [puffs[0]?.[0] ?? 0, 0.6, puffs[0]?.[2] ?? 0, 1],
      uRc: s.rain?.at ?? [0.04, 0.05, 0.6, 0.24],
      uG0: s.ground[0],
      uG1: s.ground[1],
      uT: 0,
      uTurn: 0,
    },
    lists: { ...lit, uP: puffs.flat(), uF: funnels.flat() },
    bolts,
  };
}
