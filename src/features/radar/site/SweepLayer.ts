import {
  borrowed,
  from as moved,
  matrixOf,
  program,
} from "@/features/chasefilm/gl";
import type { Cells, Flow } from "@/lib/targetfilm/flow";
import type { Sweep } from "@/features/replay/radar/level2/sweep";
import type { SiteMap } from "@/lib/radar/site";
import { spotAt } from "@/lib/radar/live2";
import type { Part, Turn } from "./feed";

/**
 * One radar's picture on the map, painted straight from what the antenna measured: every pixel
 * works out its bearing and distance and reads the cell there, so it stays sharp at any zoom. A
 * new turn is swept in over the old one behind a line of light, at the antenna's own speed while
 * it is being made. Works on both map engines.
 */
const KM = 1.609344;
const REACH = 470; // km: as far as a radar listens
const SPAN = 520; // km across the square the storms' way is worked out in
const GRID = 40;

const VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec4 a; // web map from the radar, km east and north of it
uniform mat4 u_m;
out vec2 v_km;
void main() {
  v_km = a.zw;
  gl_Position = u_m * vec4(a.xy, 0.0, 1.0);
}`;

const FRAG = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 v_km;
// The turn on screen (a) and the one being swept in over it (b); each with the reflectivity that
// tells the debris map where there is anything to compare.
uniform sampler2D u_a, u_b, u_am, u_bm, u_ai, u_bi; // ai, bi: their color scales
uniform vec4 u_ag, u_bg, u_amg, u_bmg; // first cell km, cell km, cells, rows (0 rows: not there)
uniform vec3 u_ac, u_bc, u_amc, u_bmc; // scale, offset, 1 / cos(tilt)
uniform vec4 u_as, u_bs; // the scale's ends, how far apart cells may be and still blend, masked
uniform vec4 u_motion;   // the storms' own motion taken out, m/s east and north, for a and for b
uniform float u_smooth, u_solid, u_px;
uniform vec4 u_folded;
uniform vec3 u_beam;    // where the new turn began, how far it has come (degrees), its light
uniform vec3 u_light;
uniform sampler2D u_flow; // the way the storms went, in shares of the square around the radar
uniform vec4 u_glide;     // between two turns: on, how far, has a way, how solid
out vec4 o;

float cell(sampler2D t, vec4 g, int i, int row) {
  if (i < 0 || float(i) >= g.z) return 0.0;
  int n = int(g.w);
  return floor(texelFetch(t, ivec2(i, (row + n) % n), 0).r * 255.0 + 0.5);
}
// The value at a spot and how much of it was measured (-1: too far off to place).
vec2 at(sampler2D t, vec4 g, vec3 k, float jump, float ground, float az) {
  float gf = (ground * k.z - g.x) / g.y;
  float rf = az / 360.0 * g.w;
  float c = cell(t, g, int(floor(gf + 0.5)), int(floor(rf)));
  if (c > 0.5 && c < 1.5) return vec2(0.0, -1.0);
  float v = (c - k.y) / k.x;
  if (u_smooth < 0.5) return vec2(v, c < 1.5 ? 0.0 : 1.0);
  rf -= 0.5;
  int i = int(floor(gf)), r = int(floor(rf));
  float x = gf - floor(gf), y = rf - floor(rf);
  // Rounder than straight lines between cells.
  x = x * x * (3.0 - 2.0 * x);
  y = y * y * (3.0 - 2.0 * y);
  float sum = 0.0, all = 0.0, lo = 1e9, hi = -1e9;
  for (int n = 0; n < 4; n++) {
    int a = n & 1, b = n >> 1;
    float q = cell(t, g, i + a, r + b);
    if (q < 1.5) continue;
    float w = (a == 1 ? x : 1.0 - x) * (b == 1 ? y : 1.0 - y);
    float u = (q - k.y) / k.x;
    sum += u * w;
    all += w;
    lo = min(lo, u);
    hi = max(hi, u);
  }
  if (all < 0.01) return vec2(0.0);
  // Winds that clash are the thing to see: never averaged into calm.
  float much = smoothstep(0.3, 0.62, all);
  if (hi - lo > jump) return vec2(c < 1.5 ? sum / all : v, much);
  return vec2(sum / all, much);
}
vec4 turn(sampler2D t, vec4 g, vec3 k, sampler2D m, vec4 mg, vec3 mk, sampler2D ink, vec4 scale, vec2 motion, float ground, float az) {
  if (g.w < 0.5) return vec4(0.0);
  vec2 s = at(t, g, k, scale.z, ground, az);
  // From far out a pixel spans several cells: a second look keeps thin lines whole.
  if (u_px > g.y * 1.7 && u_smooth > 0.5 && s.y >= 0.0) {
    vec2 q = at(t, g, k, scale.z, ground + u_px * 0.5, az);
    if (q.y > 0.0) s = s.y > 0.0 && abs(q.x - s.x) < scale.z ? vec2(mix(s.x, q.x, 0.5), max(s.y, q.y)) : (s.y > q.y ? s : q);
  }
  if (s.y == 0.0) return vec4(0.0);
  if (scale.w > 0.5 && mg.w > 0.5) {
    vec2 r = at(m, mg, mk, 1e6, ground, az);
    if (r.y <= 0.0 || r.x < 12.0) return vec4(0.0);
  }
  if (s.y < 0.0) return u_folded;
  float v = s.x - dot(motion, vec2(sin(radians(az)), cos(radians(az))));
  vec4 c = texture(ink, vec2(clamp((v - scale.x) / (scale.y - scale.x), 0.001, 0.999), 0.5));
  return vec4(c.rgb, c.a * s.y);
}
vec2 polar(vec2 p) {
  float az = degrees(atan(p.x, p.y));
  return vec2(length(p), az < 0.0 ? az + 360.0 : az);
}
void main() {
  float ground = length(v_km);
  if (ground > ${REACH.toFixed(1)}) discard;
  float az = degrees(atan(v_km.x, v_km.y));
  if (az < 0.0) az += 360.0;
  float swung = mod(az - u_beam.x + 360.0, 360.0);
  bool fresh = u_bg.w > 0.5 && swung < u_beam.y;
  vec4 c;
  if (u_glide.x > 0.5) {
    vec2 f = vec2(0.0);
    if (u_glide.z > 0.5) {
      f = textureLod(u_flow, vec2(v_km.x, -v_km.y) / ${SPAN.toFixed(1)} + 0.5, 0.0).rg * ${SPAN.toFixed(1)};
      f.y = -f.y;
    }
    vec2 p = polar(v_km - f * u_glide.y);
    c = turn(u_a, u_ag, u_ac, u_am, u_amg, u_amc, u_ai, u_as, u_motion.xy, p.x, p.y);
    c.rgb *= c.a;
    if (u_bg.w > 0.5) {
      p = polar(v_km + f * (1.0 - u_glide.y));
      vec4 d = turn(u_b, u_bg, u_bc, u_bm, u_bmg, u_bmc, u_bi, u_bs, u_motion.zw, p.x, p.y);
      c = mix(c, vec4(d.rgb * d.a, d.a), u_glide.y);
    }
    c.rgb /= max(c.a, 0.001);
    c.a *= u_glide.w;
  } else c = fresh
    ? turn(u_b, u_bg, u_bc, u_bm, u_bmg, u_bmc, u_bi, u_bs, u_motion.zw, ground, az)
    : turn(u_a, u_ag, u_ac, u_am, u_amg, u_amc, u_ai, u_as, u_motion.xy, ground, az);
  float a = c.a * u_solid;
  vec3 rgb = c.rgb * a;
  // Rings every 50 miles, a hair thick.
  float mi = ground / ${KM};
  float ring = abs(mi - floor(mi / 50.0 + 0.5) * 50.0) * ${KM} / u_px;
  if (mi > 25.0 && mi < 275.0) {
    float l = (1.0 - smoothstep(0.35, 1.25, ring)) * 0.13;
    rgb += vec3(l) * (1.0 - a);
    a = a + l * (1.0 - a);
  }
  if (u_beam.z > 0.002) {
    float d = mod(u_beam.x + u_beam.y - az + 540.0, 360.0) - 180.0;
    float off = ground * sin(radians(min(90.0, abs(d)))) / u_px;
    float end = 1.0 - smoothstep(${(REACH * 0.55).toFixed(1)}, ${(REACH * 0.98).toFixed(1)}, ground);
    float tail = d >= 0.0 ? exp(-d / 11.0) : 0.0;
    float line = abs(d) < 90.0 ? exp(-off * off / 2.2) : 0.0;
    float halo = abs(d) < 90.0 ? exp(-off / 9.0) * 0.32 : 0.0;
    float lit = u_beam.z * end;
    // What the beam has just passed glows, then settles.
    rgb += c.rgb * a * tail * 0.75 * lit;
    rgb += u_light * (tail * 0.17 + halo + line * 0.85) * lit;
    a = max(a, line * 0.8 * lit);
  }
  if (a < 0.003 && u_beam.z <= 0.002) discard;
  o = vec4(rgb, a);
}`;

const NAMES = [
  "u_m",
  "u_a",
  "u_b",
  "u_am",
  "u_bm",
  "u_ai",
  "u_bi",
  "u_ag",
  "u_bg",
  "u_amg",
  "u_bmg",
  "u_ac",
  "u_bc",
  "u_amc",
  "u_bmc",
  "u_as",
  "u_bs",
  "u_motion",
  "u_smooth",
  "u_solid",
  "u_px",
  "u_folded",
  "u_beam",
  "u_light",
  "u_flow",
  "u_glide",
];

export type Wear = {
  m: SiteMap;
  /** The scale as pixels, and the color of cells whose distance isn't known. */
  ink: Uint8Array;
  folded: string;
  /** The page's accent, for the beam. */
  light: string;
  smooth: boolean;
  solid: number;
  /** The storms' own motion, m/s east and north. */
  motion: [number, number];
};
type Mp = {
  triggerRepaint: () => void;
  getZoom: () => number;
};
type At = { lat: number; lon: number };

const mercX = (lon: number) => (lon + 180) / 360;
const mercY = (lat: number) => {
  const s = Math.sin((lat * Math.PI) / 180);
  return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
};
const rgb = (h: string) =>
  [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

export const SWEEP = "site-sweep";
/** Degrees a second when the beam only fans a picture open. */
const QUICK = 420;
/** A turn as one of the maps shows it. */
/** A turn with where its storms are, for the loop (see `turnSheet`). */
export type TurnSheet = { turn: Turn; cells: Cells };
/** Cells across the square around the radar when looking for the storms' way. */
const ACROSS = 200;
export const DOT_KM = SPAN / (ACROSS * 4);

export function turnSheet(turn: Turn): TurnSheet {
  const d = new Float32Array(ACROSS * ACROSS);
  const q = turn.sweeps.REF;
  if (q) {
    const size = SPAN / ACROSS;
    const slant = 1000 / Math.cos((turn.angle * Math.PI) / 180);
    for (let j = 0; j < ACROSS; j++)
      for (let i = 0; i < ACROSS; i++) {
        let s = 0;
        for (let n = 0; n < 4; n++) {
          const x = (i + 0.25 + (n & 1) * 0.5) * size - SPAN / 2;
          const y = SPAN / 2 - (j + 0.25 + (n >> 1) * 0.5) * size;
          const gate = Math.round(
            (Math.hypot(x, y) * slant - q.first) / q.spacing,
          );
          if (gate < 0 || gate >= q.gates) continue;
          const az = Math.atan2(x, y) / (2 * Math.PI);
          const row = Math.floor((az < 0 ? az + 1 : az) * q.rows) % q.rows;
          const c = q.data[row * q.gates + gate];
          // From 13 dBZ up, in half steps, as the mosaic counts them.
          const v = c < 2 ? 0 : ((c - q.offset) / q.scale + 32) * 2 - 90;
          if (v > 0) s += v;
        }
        d[j * ACROSS + i] = s / 400;
      }
  }
  return { turn, cells: { w: ACROSS, h: ACROSS, d } };
}
type Side = { key: string; turn: Turn; m: SiteMap; ink: Uint8Array };

export class SweepLayer {
  readonly id = SWEEP;
  readonly type = "custom" as const;
  readonly renderingMode = "2d" as const;

  private map: Mp | null = null;
  private gl: WebGL2RenderingContext | null = null;
  private prog: WebGLProgram | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private pts: WebGLBuffer | null = null;
  private u: Record<string, WebGLUniformLocation | null> = {};
  private none: WebGLTexture | null = null;
  private inks = new Map<Uint8Array, WebGLTexture>();
  private tex = new Map<Sweep, WebGLTexture>();
  private broken = false;
  private count = 0;

  private radar: At | null = null;
  private laid: At | null = null;
  private wear: Wear;
  /** What the feed has: the newest finished turn, and the one coming in. */
  private newest: Turn | null = null;
  private part: Part | null = null;
  /** On screen, and what the beam is sweeping in over it. */
  private a: Side | null = null;
  private b: Side | null = null;
  private begun = 0;
  private head = 0;
  private goal = 0;
  private rate = QUICK;
  /** The beam's light, and when it last moved. */
  private lit = 0;
  private then = 0;
  private due: ReturnType<typeof setTimeout> | null = null;
  /** An older frame of the loop, standing in for the live picture. */
  private held: Turn | null = null;
  private glide: {
    a: Turn;
    b: Turn | null;
    k: number;
    flow: Flow | null;
    alpha: number;
  } | null = null;
  private ways = new Map<Flow, WebGLTexture>();

  constructor(
    wear: Wear,
    /** Milliseconds between frames while the beam swings; 0 shows new pieces at once. */
    private step: number,
  ) {
    this.wear = wear;
  }

  /** Another map of the same radar is swept in by the beam, like a new turn. */
  setWear(w: Wear) {
    this.wear = w;
    for (const x of [this.a, this.b])
      if (x?.m.id === w.m.id) Object.assign(x, { m: w.m, ink: w.ink });
    this.sync();
  }
  /** Another radar: nothing of the last one stays. */
  setRadar(at: At) {
    if (this.radar?.lat === at.lat && this.radar.lon === at.lon) return;
    this.radar = at;
    this.newest = this.part = this.a = this.b = this.held = this.glide = null;
    this.head = this.goal = this.lit = 0;
    this.map?.triggerRepaint();
  }
  feed(newest: Turn | null, part: Part | null) {
    this.newest = newest;
    this.part = part;
    this.sync();
  }
  /** A moment of the smooth loop, between two turns (upgrade 7.3); none: the live picture. */
  show(
    a: TurnSheet | null,
    b: TurnSheet | null,
    k: number,
    flow: Flow | null,
    alpha: number,
  ) {
    this.glide = a && { a: a.turn, b: b?.turn ?? null, k, flow, alpha };
    this.map?.triggerRepaint();
  }
  /** A turn's own pictures are let go by themselves (see `draw`). */
  drop() {}
  /** One frame of the loop, or the live picture. */
  hold(t: Turn | null) {
    this.held = t;
    this.map?.triggerRepaint();
  }

  private side(t: Turn): Side | null {
    const { m, ink } = this.wear;
    return t.sweeps[m.moment]
      ? { key: `${t.id}|${m.id}`, turn: t, m, ink }
      : null;
  }
  /** Decides what the beam sweeps in: first the newest finished turn, then the one being made. */
  private sync() {
    const whole = this.newest && this.side(this.newest);
    const live = this.part && this.side(this.part.turn);
    if (whole && this.a?.key !== whole.key) this.sweep(whole, 360, QUICK, 0);
    else if (live && this.part)
      this.sweep(
        live,
        this.part.deg,
        this.part.now ? this.part.rate : QUICK,
        this.part.from,
      );
    else if (this.b && whole) this.b = null;
    this.map?.triggerRepaint();
  }
  private sweep(x: Side, goal: number, rate: number, from: number) {
    if (this.b?.key === x.key) {
      // The same turn, further along: it goes on at its own pace.
      this.b = x;
      this.goal = goal;
    } else {
      this.b = x;
      this.goal = goal;
      this.rate = rate;
      this.begun = from;
      this.head = 0;
      this.then = 0;
      this.lit = this.step ? 1 : 0;
    }
    if (!this.step) {
      this.head = goal;
      if (goal >= 360) this.landed();
    }
  }
  /** The beam has come all the way round. */
  private landed() {
    this.a = this.b;
    this.b = null;
    this.head = this.goal = this.begun = 0;
  }

  onAdd(map: unknown, gl: WebGL2RenderingContext) {
    this.map = map as Mp;
    this.gl = gl;
    // This runs again when the phone hands the page a new graphics context: start clean.
    this.tex.clear();
    this.inks.clear();
    this.ways.clear();
    this.laid = null;
    this.prog = program(gl, this.id, VERT, FRAG);
    if (!this.prog) return;
    for (const n of NAMES) this.u[n] = gl.getUniformLocation(this.prog, n);
    this.vao = gl.createVertexArray();
    this.pts = gl.createBuffer();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pts);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
    const tri: number[] = [];
    const W = GRID + 1;
    for (let j = 0; j < GRID; j++)
      for (let i = 0; i < GRID; i++) {
        const k = j * W + i;
        tri.push(k, k + 1, k + W, k + 1, k + W + 1, k + W);
      }
    this.count = tri.length;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(
      gl.ELEMENT_ARRAY_BUFFER,
      new Uint16Array(tri),
      gl.STATIC_DRAW,
    );
    gl.bindVertexArray(null);
    this.none = this.texture(gl, 1, 1, gl.R8, gl.RED, new Uint8Array(1));
  }
  onRemove(_: unknown, gl: WebGL2RenderingContext) {
    if (this.due) clearTimeout(this.due);
    for (const t of [
      ...this.tex.values(),
      ...this.inks.values(),
      ...this.ways.values(),
    ])
      gl.deleteTexture(t);
    if (this.none) gl.deleteTexture(this.none);
    if (this.vao) gl.deleteVertexArray(this.vao);
    if (this.pts) gl.deleteBuffer(this.pts);
    if (this.prog) gl.deleteProgram(this.prog);
    this.tex.clear();
    this.prog = null;
    this.map = null;
    this.gl = null;
  }

  private texture(
    gl: WebGL2RenderingContext,
    w: number,
    h: number,
    inside: number,
    format: number,
    data: Uint8Array,
    soft = false,
  ) {
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    // The map's own uploads leave these set.
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      inside,
      w,
      h,
      0,
      format,
      gl.UNSIGNED_BYTE,
      data,
    );
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    const f = soft ? gl.LINEAR : gl.NEAREST;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  private of(gl: WebGL2RenderingContext, s: Sweep | undefined) {
    if (!s) return this.none;
    let t = this.tex.get(s);
    if (!t) {
      t = this.texture(gl, s.gates, s.rows, gl.R8, gl.RED, s.data);
      this.tex.set(s, t);
    }
    return t;
  }

  /** The ground the radar covers, as a mesh that knows how far east and north it is. */
  private lay(gl: WebGL2RenderingContext, r: At) {
    const out = new Float32Array((GRID + 1) ** 2 * 4);
    const [cx, cy] = [mercX(r.lon), mercY(r.lat)];
    for (let j = 0, k = 0; j <= GRID; j++)
      for (let i = 0; i <= GRID; i++, k += 4) {
        const x = (i / GRID - 0.5) * 2 * REACH;
        const y = (0.5 - j / GRID) * 2 * REACH;
        const p = spotAt(
          r,
          Math.hypot(x, y) / KM,
          (Math.atan2(x, y) * 180) / Math.PI,
        );
        out.set([mercX(p.lon) - cx, mercY(p.lat) - cy, x, y], k);
      }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pts);
    gl.bufferData(gl.ARRAY_BUFFER, out, gl.STATIC_DRAW);
    this.laid = r;
  }

  /** Moves the beam on by the time since the last frame. */
  private swing() {
    const now = performance.now();
    const dt = this.then ? Math.min(0.25, (now - this.then) / 1000) : 0;
    this.then = now;
    if (this.b) {
      // Behind the pieces in hand it hurries a little, so it never falls back.
      const behind = this.goal - this.head;
      const v = Math.max(this.rate * 0.9, behind / 3.2);
      this.head = Math.min(this.goal, this.head + v * dt);
      if (this.head >= 360) {
        this.landed();
        this.sync();
      }
    } else if (this.lit > 0) this.lit = Math.max(0, this.lit - dt * 2.2);
    const waiting = this.b && this.head >= this.goal;
    if ((this.b && !waiting) || (!this.b && this.lit > 0)) this.soon();
    else this.then = 0;
  }
  private soon() {
    if (this.due) return;
    this.due = setTimeout(() => {
      this.due = null;
      this.map?.triggerRepaint();
    }, this.step);
  }

  render(gl: WebGL2RenderingContext, o: unknown) {
    if (this.broken || !this.prog || !this.vao || !this.radar) return;
    const g = this.glide;
    const still = g?.a ?? this.held;
    if (!still && this.step) this.swing();
    const a = still ? this.side(still) : this.a;
    const b = g
      ? g.b && g.k > 0
        ? this.side(g.b)
        : null
      : still
        ? null
        : this.b;
    if (!a && !b) return;
    try {
      borrowed(gl, () => this.draw(gl, matrixOf(o), a, b));
    } catch (e) {
      this.broken = true;
      console.error(`${this.id}: switched off after a drawing error`, e);
    }
  }

  /** The way between two turns, as a small picture. */
  private way(gl: WebGL2RenderingContext, f: Flow | null) {
    if (!f) return this.none;
    let t = this.ways.get(f);
    if (t) return t;
    for (const [k, old] of this.ways) {
      if (this.ways.size < 14) break;
      gl.deleteTexture(old);
      this.ways.delete(k);
    }
    t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RG16F,
      f.w,
      f.h,
      0,
      gl.RG,
      gl.FLOAT,
      f.d,
    );
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
      gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
      gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
    this.ways.set(f, t);
    return t;
  }

  private inkOf(gl: WebGL2RenderingContext, ink: Uint8Array | undefined) {
    if (!ink) return this.none;
    let t = this.inks.get(ink);
    if (!t) {
      t = this.texture(gl, ink.length / 4, 1, gl.RGBA, gl.RGBA, ink, true);
      this.inks.set(ink, t);
    }
    return t;
  }

  private draw(
    gl: WebGL2RenderingContext,
    m: ArrayLike<number>,
    a: Side | null,
    b: Side | null,
  ) {
    const r = this.radar!;
    const w = this.wear;
    const { u } = this;
    gl.activeTexture(gl.TEXTURE0);
    if (this.laid !== r) this.lay(gl, r);
    const data = (x: Side | null) => x?.turn.sweeps[x.m.moment];
    // The debris map is only drawn where there is rain or something else to compare.
    const mask = (x: Side | null) =>
      x?.m.moment === "RHO" ? x.turn.sweeps.REF : undefined;
    const sweeps = [data(a), data(b), mask(a), mask(b)];
    const pics = [
      ...sweeps.map((s) => this.of(gl, s)),
      this.inkOf(gl, a?.ink),
      this.inkOf(gl, b?.ink),
    ];
    // Turns no longer shown give their room back; the loop's last dozen stay.
    if (this.tex.size > 40)
      for (const [s, t] of this.tex) {
        if (this.tex.size <= 30) break;
        if (sweeps.includes(s)) continue;
        gl.deleteTexture(t);
        this.tex.delete(s);
      }
    gl.useProgram(this.prog);
    gl.bindVertexArray(this.vao);
    gl.uniformMatrix4fv(u.u_m, false, moved(m, mercX(r.lon), mercY(r.lat)));
    pics.forEach((t, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.uniform1i(u[`u_${["a", "b", "am", "bm", "ai", "bi"][i]}`], i);
    });
    const sides = [a, b, a, b];
    ["a", "b", "am", "bm"].forEach((n, i) => {
      const s = sweeps[i];
      const tilt = sides[i]?.turn.angle ?? 0;
      gl.uniform4f(
        u[`u_${n}g`],
        (s?.first ?? 0) / 1000,
        (s?.spacing ?? 250) / 1000,
        s?.gates ?? 0,
        s?.rows ?? 0,
      );
      gl.uniform3f(
        u[`u_${n}c`],
        s?.scale ?? 1,
        s?.offset ?? 0,
        1 / Math.cos((tilt * Math.PI) / 180),
      );
    });
    [a, b].forEach((x, i) =>
      gl.uniform4f(
        i ? u.u_bs : u.u_as,
        x?.m.lo ?? 0,
        x?.m.hi ?? 1,
        // Winds this far apart are a couplet or a fold, not one air.
        x?.m.moment === "VEL"
          ? Math.min(14, (sweeps[i]?.nyquist ?? 25) * 0.6)
          : 1e6,
        x?.m.moment === "RHO" ? 1 : 0,
      ),
    );
    const [e, n] = w.motion;
    gl.uniform4f(
      u.u_motion,
      a?.m.relative ? e : 0,
      a?.m.relative ? n : 0,
      b?.m.relative ? e : 0,
      b?.m.relative ? n : 0,
    );
    gl.uniform1f(u.u_smooth, w.smooth ? 1 : 0);
    gl.uniform1f(u.u_solid, w.solid);
    gl.uniform1f(
      u.u_px,
      (40075.017 * Math.cos((r.lat * Math.PI) / 180)) /
        (512 * 2 ** this.map!.getZoom()),
    );
    const f = rgb(w.folded);
    gl.uniform4f(u.u_folded, f[0], f[1], f[2], 0.55);
    const g = this.glide;
    gl.uniform3f(
      u.u_beam,
      this.begun,
      this.head,
      g || this.held ? 0 : this.lit,
    );
    gl.uniform4f(
      u.u_glide,
      g ? 1 : 0,
      g?.k ?? 0,
      g?.flow ? 1 : 0,
      g?.alpha ?? 1,
    );
    gl.activeTexture(gl.TEXTURE6);
    gl.bindTexture(gl.TEXTURE_2D, this.way(gl, g?.flow ?? null));
    gl.uniform1i(u.u_flow, 6);
    gl.activeTexture(gl.TEXTURE0);
    const l = rgb(w.light);
    gl.uniform3f(u.u_light, l[0], l[1], l[2]);
    gl.blendFuncSeparate(
      gl.ONE,
      gl.ONE_MINUS_SRC_ALPHA,
      gl.ONE,
      gl.ONE_MINUS_SRC_ALPHA,
    );
    gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
  }
}
