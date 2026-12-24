import {
  borrowed,
  from,
  matrixOf,
  program,
  type GlMap,
} from "@/features/chasefilm/gl";

/**
 * What the Map film stands on the map (ZW5): each target's 50-mile ring lying on the ground, the
 * beam of light over it, the arc a retarget flies along, and the model's scan passing over the
 * country. Two map layers share one state: the ground's lies under the place names, the sky's in
 * front of everything. All of it is worked out from the film's second, nothing remembers.
 */
type RGB = [number, number, number];
/** Places are on the web map (0 to 1 each way), sizes in the same units. */
export type Disc = {
  x: number;
  y: number;
  /** The ring (50 miles). */
  r: number;
  color: RGB;
  a: number;
  /** How much of the ring is drawn, from the north round to the right. */
  draw: number;
  /** How strongly it glows inside. */
  fill: number;
  /** 0 a target in force, 1 one the model has left (dashed, empty). */
  ghost: number;
  /** Turns of the light going round in it. */
  spin: number;
  /** 0 to 1: the wave of something landing (1: gone). */
  shock: number;
};
export type Beam = {
  x: number;
  y: number;
  color: RGB;
  a: number;
  /** How tall it stands on the picture, in short sides. */
  tall: number;
  /** 1 still up in the sky, 0 down on the ground. */
  drop: number;
  /** The flash of its landing. */
  hot: number;
};
export type Arc = {
  a: [number, number];
  b: [number, number];
  /** How high it goes, in its own lengths. */
  h: number;
  color: RGB;
  alpha: number;
  head: number;
  tail: number;
  /** Lies on the ground as a dashed line (where a target came from). */
  trail?: boolean;
};
export type Scan = {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** 0 at its west end, 1 at its east end. */
  at: number;
  color: RGB;
  a: number;
};
export type Scene = {
  /** How far the map steps back behind all this. */
  dim: number;
  /** Seconds, for what moves by itself. */
  t: number;
  /** The camera's zoom (what stands up is as tall on the picture at any). */
  zoom: number;
  discs: Disc[];
  beams: Beam[];
  arcs: Arc[];
  scan: Scan | null;
};

const HEAD = `#version 300 es
precision highp float;
uniform mat4 u_m;
uniform vec2 u_px;
uniform float u_unit;
`;
const COMMON = `#version 300 es
precision highp float;
uniform float u_unit, u_a, u_t;
uniform vec3 u_color;
out vec4 o;
const float TAU = 6.2831853;
`;

/* A ring on the ground. */
const DISC_V = `${HEAD}
layout(location=0) in vec2 a;
uniform vec2 u_at;
uniform float u_r, u_far;
out vec2 v;
void main() { v = a * u_far; gl_Position = u_m * vec4(u_at + v * u_r, 0.0, 1.0); }`;
const DISC_F = `${COMMON}
uniform float u_draw, u_fill, u_ghost, u_spin, u_shock;
in vec2 v;
void main() {
  float r = length(v);
  float px = max(1e-6, length(vec2(dFdx(r), dFdy(r))));
  float turn = fract(atan(v.x, -v.y) / TAU);
  float on = u_draw >= 1.0 ? 1.0 : 1.0 - smoothstep(u_draw - 0.004, u_draw, turn);
  float tip = u_draw < 1.0 && u_draw > 0.0 ? exp(-pow(max(0.0, u_draw - turn) * 22.0, 1.0)) * on : 0.0;
  float d = abs(r - 1.0) / px / u_unit;
  float dash = smoothstep(0.02, 0.10, 0.27 - abs(fract(turn * 44.0) - 0.5));
  float cut = mix(1.0, dash, u_ghost);
  float line = (1.0 - smoothstep(1.5, 2.9, d)) * cut;
  float glow = exp(-d * 0.085) * (1.0 - u_ghost * 0.75);
  // Ticks like a compass, the thirds of a quarter longer.
  float away = abs(fract(turn * 36.0 + 0.5) - 0.5) / 36.0 * TAU * r / px / u_unit;
  float big = step(abs(fract(turn * 12.0 + 0.5) - 0.5) / 12.0, 0.004);
  float out_ = (r - 1.0) / px / u_unit;
  float tick = (1.0 - smoothstep(0.7, 1.7, away)) * step(6.0, out_) * (1.0 - step(mix(13.0, 22.0, big), out_)) * (1.0 - u_ghost);
  float half_ = (1.0 - smoothstep(0.6, 1.6, abs(r - 0.5) / px / u_unit)) * smoothstep(0.0, 0.06, 0.24 - abs(fract(turn * 60.0) - 0.5)) * (1.0 - u_ghost);
  float in_ = 1.0 - smoothstep(1.0 - 1.5 * px, 1.0, r);
  float heat = in_ * u_fill * (0.055 + 0.2 * pow(r, 6.0));
  float s = fract(turn - u_spin);
  float sweep = in_ * u_fill * pow(s, 5.0) * 0.26 * smoothstep(0.02, 0.2, r);
  float spot = r / px / u_unit;
  float dot_ = (1.0 - smoothstep(5.0, 6.4, spot)) * (1.0 - u_ghost * 0.4);
  float halo = exp(-spot * 0.075) * 0.55 * (1.0 - u_ghost);
  vec3 lit = u_color * (line * 0.95 * on + glow * 0.42 * on + tick * 0.6 * on + half_ * 0.34 * on + sweep + halo);
  lit += vec3(1.0) * (line * tip * 0.9 + dot_ * 0.95 + glow * tip * 0.4);
  float solid = clamp(line * on * 0.8 + dot_, 0.0, 1.0);
  vec3 c = lit + u_color * heat;
  if (u_shock < 1.0) {
    float at = 0.12 + u_shock * 1.75;
    float w = 0.05 + 0.10 * u_shock;
    float z = (r - at) / w;
    float k = pow(1.0 - u_shock, 1.6);
    c += mix(u_color, vec3(1.0), 0.35) * exp(-z * z) * k * 0.85;
    c += u_color * smoothstep(at, 0.0, r) * k * 0.22;
  }
  if (max(max(c.r, c.g), c.b) * u_a < 0.004) discard;
  o = vec4(c * u_a, solid * u_a);
}`;

/* The model's grid, lit where its scan has just been. */
const GRID_V = `${HEAD}
layout(location=0) in vec2 a;
uniform vec2 u_size;
out vec2 v;
out vec2 w;
void main() { v = a * 0.5 + 0.5; w = v * u_size; gl_Position = u_m * vec4(w, 0.0, 1.0); }`;
const GRID_F = `${COMMON}
uniform float u_at, u_gap;
in vec2 v;
in vec2 w;
void main() {
  vec2 q = (fract(w / u_gap) - 0.5) * u_gap;
  float px = max(1e-12, 0.5 * (length(dFdx(w)) + length(dFdy(w))));
  float d = length(q) / px / u_unit;
  float back = u_at - v.x;
  float lit = back > 0.0 ? exp(-back * 5.5) : 0.0;
  float edge = back > 0.0 ? exp(-back * 60.0) : exp(back * 220.0);
  vec2 l = abs(q) / px / u_unit;
  // The lines run through the points: half a step from the middle of each square.
  float line = 1.0 - smoothstep(0.4, 1.3, min(l.x, l.y));
  float far = smoothstep(0.0, 0.08, v.y) * smoothstep(0.0, 0.08, 1.0 - v.y) * smoothstep(0.0, 0.05, v.x) * smoothstep(0.0, 0.05, 1.0 - v.x);
  float k = (1.0 - smoothstep(2.0, 3.4, d)) * lit * 0.95 + line * lit * 0.16 + edge * 0.5 + exp(-d * 0.22) * lit * 0.14;
  k *= far * u_a;
  if (k < 0.004) discard;
  o = vec4(mix(u_color, vec3(1.0), edge * 0.5) * k, 0.0);
}`;

/* The scan's own curtain of light. */
const WALL_V = `${HEAD}
layout(location=0) in vec2 a;
uniform vec2 u_size;
uniform float u_at, u_tall;
out vec2 v;
void main() { v = a * 0.5 + 0.5; gl_Position = u_m * vec4(u_at * u_size.x, v.x * u_size.y, v.y * u_tall, 1.0); }`;
const WALL_F = `${COMMON}
in vec2 v;
void main() {
  float ends = smoothstep(0.0, 0.1, v.x) * smoothstep(0.0, 0.1, 1.0 - v.x);
  float rays = 0.72 + 0.28 * sin(v.x * 190.0 + u_t * 3.0) * sin(v.x * 71.0 - u_t * 2.0);
  float k = (pow(1.0 - v.y, 2.6) * 0.42 * rays + exp(-v.y * 42.0) * 0.9) * ends * u_a;
  if (k < 0.004) discard;
  o = vec4(mix(u_color, vec3(1.0), exp(-v.y * 30.0) * 0.6) * k, 0.0);
}`;

/* A beam standing on a target. */
const BEAM_V = `${HEAD}
layout(location=0) in vec2 a;
uniform vec2 u_at;
uniform float u_tall, u_wide;
out vec2 v;
vec2 spot(float z) { vec4 p = u_m * vec4(u_at, z, 1.0); return (p.xy / max(p.w, 1e-6) * 0.5 + 0.5) * u_px; }
void main() {
  v = vec2(a.x, a.y * 0.5 + 0.5);
  vec2 b = spot(0.0), t = spot(u_tall);
  vec2 d = t - b;
  float n = length(d);
  d = n > 1.0 ? d / n : vec2(0.0, 1.0);
  vec2 q = mix(b, t, v.y) + vec2(-d.y, d.x) * a.x * u_wide * u_unit;
  gl_Position = vec4(q / u_px * 2.0 - 1.0, 0.0, 1.0);
}`;
const BEAM_F = `${COMMON}
uniform float u_drop, u_hot;
in vec2 v;
void main() {
  float s = v.x * v.x;
  float up = 1.0 - v.y;
  float seen = smoothstep(u_drop - 0.03, u_drop + 0.12, v.y);
  float run = 0.86 + 0.14 * sin(v.y * 34.0 + u_t * 7.0);
  float core = exp(-s * 520.0) * (0.75 + u_hot);
  float mid = exp(-s * 60.0) * 0.55;
  float wide = exp(-s * 7.0) * (0.12 + 0.35 * u_hot);
  float k = pow(up, 1.35) * seen * run;
  // The front of it as it comes down.
  float tip = u_drop > 0.001 ? exp(-abs(v.y - u_drop) * 26.0) * exp(-s * 90.0) * 1.3 : 0.0;
  vec3 c = u_color * (mid + wide) * k + vec3(1.0) * (core * k * 0.85 + tip);
  c *= u_a * smoothstep(1.0, 0.85, abs(v.x));
  if (max(max(c.r, c.g), c.b) < 0.004) discard;
  o = vec4(c, 0.0);
}`;

/* The way of a retarget, through the air or along the ground. */
const ARC_V = `${HEAD}
uniform vec2 u_b;
uniform float u_h, u_wide;
out vec2 v;
out float along;
const float N = 72.0;
vec4 at(float t) { return u_m * vec4(u_b * t, 4.0 * t * (1.0 - t) * u_h, 1.0); }
vec2 spot(vec4 p) { return (p.xy / max(p.w, 1e-6) * 0.5 + 0.5) * u_px; }
void main() {
  float t = float(gl_VertexID / 2) / N;
  float side = float(gl_VertexID % 2) * 2.0 - 1.0;
  vec2 p = spot(at(t));
  vec2 d = spot(at(min(1.0, t + 0.01))) - spot(at(max(0.0, t - 0.01)));
  float n = length(d);
  d = n > 0.01 ? d / n : vec2(1.0, 0.0);
  v = vec2(t, side);
  along = t * length(spot(at(1.0)) - spot(at(0.0))) / u_unit;
  gl_Position = vec4((p + vec2(-d.y, d.x) * side * u_wide * u_unit) / u_px * 2.0 - 1.0, 0.0, 1.0);
}`;
const ARC_F = `${COMMON}
uniform float u_head, u_tail, u_wide;
uniform int u_kind;     // 0 its shadow, 1 the arc, 2 a trail on the ground
in vec2 v;
in float along;
void main() {
  float on = smoothstep(u_tail - 0.001, u_tail + 0.12, v.x) * (1.0 - smoothstep(u_head - 0.006, u_head, v.x));
  if (u_tail <= 0.0) on = 1.0 - smoothstep(u_head - 0.006, u_head, v.x);
  float d = abs(v.y) * u_wide;
  if (u_kind == 0) {
    float k = exp(-d * d * 0.012) * on * 0.55 * u_a;
    if (k < 0.004) discard;
    o = vec4(0.0, 0.0, 0.0, k);
  } else if (u_kind == 2) {
    float k = (1.0 - smoothstep(1.1, 2.3, d)) * smoothstep(0.0, 2.0, 7.0 - abs(mod(along, 22.0) - 11.0)) * on * u_a;
    if (k < 0.004) discard;
    o = vec4(u_color * k, k * 0.4);
  } else {
    float hot = exp(-max(0.0, u_head - v.x) * 7.0);
    float line = 1.0 - smoothstep(2.4, 4.0, d);
    vec3 c = u_color * (line + exp(-d * 0.16) * (0.3 + 0.5 * hot)) + vec3(1.0) * line * (0.35 + 0.6 * hot);
    c *= on * u_a;
    if (max(max(c.r, c.g), c.b) < 0.004) discard;
    o = vec4(c, line * on * u_a * 0.6);
  }
}`;

/* A glow standing at one spot in the air (the arc's head). */
const GLOW_V = `${HEAD}
layout(location=0) in vec2 a;
uniform vec3 u_p;
uniform float u_wide;
out vec2 v;
void main() {
  v = a;
  vec4 p = u_m * vec4(u_p, 1.0);
  gl_Position = vec4(p.xy / max(p.w, 1e-6) + a * u_wide * u_unit / u_px * 2.0, 0.0, 1.0);
}`;
const GLOW_F = `${COMMON}
in vec2 v;
void main() {
  float r = length(v);
  float k = max(0.0, 1.0 - r);
  float star = exp(-abs(v.x) * 34.0) * exp(-abs(v.y) * 3.4) + exp(-abs(v.y) * 34.0) * exp(-abs(v.x) * 3.4);
  vec3 c = u_color * k * k * k * 1.1 + vec3(1.0) * (exp(-r * r * 130.0) * 1.2 + star * 0.5 * k);
  o = vec4(c * u_a, 0.0);
}`;

const DIM_V = `#version 300 es
layout(location=0) in vec2 a;
void main() { gl_Position = vec4(a, 0.0, 1.0); }`;
const DIM_F = `#version 300 es
precision mediump float;
uniform float u_a;
out vec4 o;
void main() { o = vec4(vec3(0.012, 0.018, 0.035) * u_a, u_a); }`;

const PROGRAMS = {
  disc: [DISC_V, DISC_F],
  grid: [GRID_V, GRID_F],
  wall: [WALL_V, WALL_F],
  beam: [BEAM_V, BEAM_F],
  arc: [ARC_V, ARC_F],
  glow: [GLOW_V, GLOW_F],
  dim: [DIM_V, DIM_F],
} as const;
type Name = keyof typeof PROGRAMS;
type Built = {
  p: WebGLProgram;
  u: Record<string, WebGLUniformLocation | null>;
};

export class Stage {
  private s: Scene | null = null;
  private built: Partial<Record<Name, Built>> = {};
  private vao: WebGLVertexArrayObject | null = null;
  private bare: WebGLVertexArrayObject | null = null;
  private quad: WebGLBuffer | null = null;
  private on = 0;
  private broken = false;

  constructor(private id: string) {}

  set(s: Scene | null) {
    this.s = s;
  }

  /** Under the place names. */
  readonly ground = this.layer("ground", (gl, m, s) => {
    if (s.dim > 0.004) {
      this.use(gl, "dim", m, [0, 0], (u) => {
        gl.uniform1f(u.u_a, s.dim);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      });
    }
    if (s.scan && s.scan.a > 0.004) this.grid(gl, m, s.scan);
    for (const a of s.arcs) {
      if (a.alpha < 0.004) continue;
      this.arc(gl, m, a, a.trail ? 2 : 0);
    }
    for (const d of s.discs) {
      if (d.a < 0.004) continue;
      this.use(gl, "disc", m, [d.x, d.y], (u) => {
        gl.uniform2f(u.u_at, 0, 0);
        gl.uniform1f(u.u_r, d.r);
        gl.uniform1f(u.u_far, d.shock < 1 ? 2.15 : 1.42);
        gl.uniform3f(u.u_color, ...d.color);
        gl.uniform1f(u.u_a, d.a);
        gl.uniform1f(u.u_draw, d.draw);
        gl.uniform1f(u.u_fill, d.fill);
        gl.uniform1f(u.u_ghost, d.ghost);
        gl.uniform1f(u.u_spin, d.spin - Math.floor(d.spin));
        gl.uniform1f(u.u_shock, d.shock);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      });
    }
  });

  /** In front of everything on the map. */
  readonly sky = this.layer("sky", (gl, m, s) => {
    const W = 512 * 2 ** s.zoom;
    /** A height on the picture (short sides) as one on the web map. */
    const up = (k: number) =>
      (k *
        Math.min(gl.drawingBufferWidth, gl.drawingBufferHeight) *
        (this.css(gl) || 1)) /
      W;
    const c = s.scan;
    if (c && c.a > 0.004)
      this.use(gl, "wall", m, [c.x0, c.y0], (u) => {
        gl.uniform2f(u.u_size, c.x1 - c.x0, c.y1 - c.y0);
        gl.uniform1f(u.u_at, c.at);
        gl.uniform1f(u.u_tall, up(0.17));
        gl.uniform3f(u.u_color, ...c.color);
        gl.uniform1f(u.u_a, c.a);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      });
    for (const b of s.beams) {
      if (b.a < 0.004) continue;
      this.use(gl, "beam", m, [b.x, b.y], (u) => {
        gl.uniform2f(u.u_at, 0, 0);
        gl.uniform1f(u.u_tall, up(b.tall));
        gl.uniform1f(u.u_wide, 74);
        gl.uniform3f(u.u_color, ...b.color);
        gl.uniform1f(u.u_a, b.a);
        gl.uniform1f(u.u_drop, b.drop);
        gl.uniform1f(u.u_hot, b.hot);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      });
    }
    for (const a of s.arcs) {
      if (a.alpha < 0.004 || a.trail) continue;
      this.arc(gl, m, a, 1);
      const t = a.head;
      if (t <= 0 || t >= 1) continue;
      this.use(gl, "glow", m, a.a, (u) => {
        const [dx, dy] = [a.b[0] - a.a[0], a.b[1] - a.a[1]];
        gl.uniform3f(
          u.u_p,
          dx * t,
          dy * t,
          4 * t * (1 - t) * a.h * Math.hypot(dx, dy),
        );
        gl.uniform1f(u.u_wide, 92);
        gl.uniform3f(u.u_color, ...a.color);
        gl.uniform1f(u.u_a, a.alpha);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      });
    }
  });

  /** CSS pixels in one of the drawing's. */
  private css(gl: WebGL2RenderingContext) {
    const c = gl.canvas as HTMLCanvasElement;
    return c.clientWidth ? c.clientWidth / gl.drawingBufferWidth : 1;
  }

  private grid(gl: WebGL2RenderingContext, m: ArrayLike<number>, c: Scan) {
    this.use(gl, "grid", m, [c.x0, c.y0], (u) => {
      gl.uniform2f(u.u_size, c.x1 - c.x0, c.y1 - c.y0);
      gl.uniform1f(u.u_at, c.at);
      gl.uniform1f(u.u_gap, 0.35 / 360);
      gl.uniform3f(u.u_color, ...c.color);
      gl.uniform1f(u.u_a, c.a);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    });
  }

  private arc(
    gl: WebGL2RenderingContext,
    m: ArrayLike<number>,
    a: Arc,
    kind: 0 | 1 | 2,
  ) {
    const [dx, dy] = [a.b[0] - a.a[0], a.b[1] - a.a[1]];
    this.use(
      gl,
      "arc",
      m,
      a.a,
      (u) => {
        gl.uniform2f(u.u_b, dx, dy);
        gl.uniform1f(u.u_h, kind === 1 ? a.h * Math.hypot(dx, dy) : 0);
        gl.uniform1f(u.u_wide, kind === 2 ? 5 : 30);
        gl.uniform1i(u.u_kind, kind);
        gl.uniform1f(u.u_head, a.head);
        gl.uniform1f(u.u_tail, a.tail);
        gl.uniform3f(u.u_color, ...a.color);
        gl.uniform1f(u.u_a, a.alpha);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 146);
      },
      true,
    );
  }

  private use(
    gl: WebGL2RenderingContext,
    name: Name,
    m: ArrayLike<number>,
    origin: [number, number],
    draw: (u: Built["u"]) => void,
    bare = false,
  ) {
    const b = this.built[name];
    if (!b) return;
    gl.useProgram(b.p);
    gl.bindVertexArray(bare ? this.bare : this.vao);
    const { u } = b;
    const W = gl.drawingBufferWidth;
    const H = gl.drawingBufferHeight;
    if (u.u_m) gl.uniformMatrix4fv(u.u_m, false, from(m, ...origin));
    if (u.u_px) gl.uniform2f(u.u_px, W, H);
    if (u.u_unit) gl.uniform1f(u.u_unit, Math.min(W, H) / 1080);
    if (u.u_t) gl.uniform1f(u.u_t, this.s?.t ?? 0);
    draw(u);
  }

  private layer(
    what: "ground" | "sky",
    draw: (gl: WebGL2RenderingContext, m: ArrayLike<number>, s: Scene) => void,
  ) {
    return {
      id: `${this.id}-${what}`,
      type: "custom" as const,
      renderingMode: "2d" as const,
      onAdd: (_m: GlMap, gl: WebGL2RenderingContext) => {
        this.broken = false;
        if (this.on++) return;
        for (const k of Object.keys(PROGRAMS) as Name[]) {
          const p = program(
            gl,
            `${this.id}-${k}`,
            PROGRAMS[k][0],
            PROGRAMS[k][1],
          );
          if (!p) continue;
          const u: Built["u"] = {};
          const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
          for (let i = 0; i < n; i++) {
            const a = gl.getActiveUniform(p, i)!;
            u[a.name] = gl.getUniformLocation(p, a.name);
          }
          this.built[k] = { p, u };
        }
        this.bare = gl.createVertexArray();
        this.vao = gl.createVertexArray();
        gl.bindVertexArray(this.vao);
        this.quad = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
        gl.bufferData(
          gl.ARRAY_BUFFER,
          new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
          gl.STATIC_DRAW,
        );
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        gl.bindVertexArray(null);
      },
      onRemove: (_m: GlMap, gl: WebGL2RenderingContext) => {
        if (--this.on > 0) return;
        this.on = 0;
        for (const b of Object.values(this.built)) gl.deleteProgram(b.p);
        this.built = {};
        for (const v of [this.vao, this.bare]) if (v) gl.deleteVertexArray(v);
        if (this.quad) gl.deleteBuffer(this.quad);
        this.vao = this.bare = this.quad = null;
      },
      render: (gl: WebGL2RenderingContext, o: unknown) => {
        const s = this.s;
        if (this.broken || !s || !this.vao) return;
        try {
          borrowed(gl, () => {
            // Light adds up; what is solid covers what is under it.
            gl.blendFuncSeparate(
              gl.ONE,
              gl.ONE_MINUS_SRC_ALPHA,
              gl.ZERO,
              gl.ONE,
            );
            draw(gl, matrixOf(o), s);
          });
        } catch (e) {
          this.broken = true;
          console.error(`${this.id}: switched off after a drawing error`, e);
        }
      },
    };
  }
}
