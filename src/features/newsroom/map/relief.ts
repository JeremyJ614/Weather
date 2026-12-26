import type { Raster } from "@/features/radar/glide/GlideLayer";
import type { Flow } from "@/lib/targetfilm/flow";
import { latOf, xOf, yOf } from "@/lib/radar/glide";
import { EYE, lens, sees, type Box, type Cam } from "./camera";
import { makePlate } from "./hire";

/**
 * The studio's own map (Newsroom 9.1): shaded land from real elevation, coast, water, borders and
 * highways, city lights after dark, and the weather laid over the ground. It is made only from
 * public-domain data, so what it draws can be aired by any station. Drawn a frame at a time on
 * request, at any size, so a finished file is exactly what the screen showed.
 */
export type GroundLook = {
  /** Deep water, the shelf, low land, hills, high ground, peaks. */
  land: [string, string, string, string, string, string];
  shore: string;
  line: string;
  road: string;
  haze: string;
  lights: string;
};
export type Overlay = {
  a: Raster;
  b?: Raster | null;
  /** From the first to the second. */
  k?: number;
  flow?: Flow | null;
  /** 256 colors by the dot's step; three rows of them when `types` tells rain from snow and ice. */
  ink?: Uint8Array;
  types?: { a: TypeSheet; b?: TypeSheet | null } | null;
  alpha: number;
  /** How much it stands up from the map, as if lit. */
  gloss?: number;
};
export type TypeSheet = { w: number; h: number; px: Uint8Array; box: Box };
/** Drawn shapes (outlook areas, warnings), laid on the ground. */
export type Sheet = {
  art: HTMLCanvasElement | OffscreenCanvas;
  box: Box;
  alpha: number;
};
export type Scene = {
  cam: Cam;
  data?: Overlay | null;
  /** Finished pictures from space. */
  sky?: Overlay | null;
  sheet?: Sheet | null;
  /** 0 by day to 1 at night: city lights come up. */
  night?: number;
  /** The data washes in from one side: 0 none of it, 1 all; and the way it comes from, in degrees. */
  wash?: [number, number];
  /** Takes light out of the map, for words over it. */
  dim?: number;
};

const VERT = `#version 300 es
precision highp float;
layout(location=0) in vec2 a;
uniform vec4 u_rel, u_lens;
uniform vec3 u_aim;
uniform float u_tall;
uniform sampler2D u_ground;
out vec2 v;
out float away;
void main() {
  v = a;
  vec2 q = mix(u_rel.xy, u_rel.zw, a);
  vec2 p = vec2(q.x * u_lens.x - q.y * u_lens.y, q.x * u_lens.y + q.y * u_lens.x);
  float c = max(0.0, textureLod(u_ground, a, 2.0).b * 255.0 - 56.0) / 199.0;
  float z = c * c * 4400.0 * u_tall;
  float w = max(0.15, ${EYE} + p.y * u_lens.w - z * u_lens.z);
  float y = p.y * u_lens.z + z * u_lens.w;
  away = w / ${EYE};
  gl_Position = vec4(
    2.0 * (u_aim.x * w + p.x * ${EYE}),
    2.0 * u_aim.z * (y * ${EYE} - u_aim.y * w),
    1.0338983 * w - 0.4067797,
    w);
}`;

const FRAG = `#version 300 es
precision highp float;
uniform sampler2D u_ground, u_marks, u_lut;
uniform sampler2D u_a, u_b, u_flow, u_ink, u_ta, u_tb;
uniform sampler2D u_sa, u_sb, u_sflow, u_sheet;
uniform vec4 u_duv, u_tuv, u_suv, u_puv;  // where each lies on this plate: scale, then offset
uniform vec4 u_d;      // data: how strong, how far to the second, there is a second, it moves
uniform vec4 u_s;      // the same for the picture from space
uniform vec2 u_dpx, u_spx;
uniform float u_gloss, u_rows, u_p;
uniform vec4 u_wash;   // how far, which way (x, y), on
uniform vec3 u_shore, u_line, u_road, u_haze, u_lights;
uniform float u_night, u_base, u_dim, u_fine;
uniform vec2 u_res;
in vec2 v;
in float away;
out vec4 o;

vec4 one(sampler2D t, vec2 p) {
  vec2 q = step(vec2(0.0), p) * step(p, vec2(1.0));
  return textureLod(t, p, 0.0) * q.x * q.y;
}
vec4 four(sampler2D t, vec2 p, vec2 px) {
  vec2 h = px * 0.62;
  return 0.25 * (one(t, p - h) + one(t, p + h) + one(t, p + vec2(h.x, -h.y)) + one(t, p + vec2(-h.x, h.y)));
}
vec4 blend(sampler2D ta, sampler2D tb, sampler2D tf, vec2 p, vec2 px, vec4 d) {
  vec2 f = d.w > 0.5 ? textureLod(tf, clamp(p, 0.0, 1.0), 0.0).rg : vec2(0.0);
  vec4 c = four(ta, p - f * d.y * d.z, px);
  if (d.z > 0.5) c = mix(c, four(tb, p + f * (1.0 - d.y), px), d.y);
  return c;
}
float bump(vec2 p) {
  vec2 f = u_d.w > 0.5 ? textureLod(u_flow, clamp(p, 0.0, 1.0), 0.0).rg : vec2(0.0);
  float c = one(u_a, p - f * u_d.y * u_d.z).r;
  if (u_d.z > 0.5) c = mix(c, one(u_b, p + f * (1.0 - u_d.y)).r, u_d.y);
  return c;
}
void main() {
  vec4 g = texture(u_ground, v);
  vec3 mk = texture(u_marks, v).rgb;
  float code = g.b * 255.0;
  float wet = smoothstep(0.32, 0.68, g.a);
  vec2 e = (g.rg * 255.0 - 127.5) / 127.0;
  vec2 s = e / max(vec2(0.02), 1.0 - abs(e));
  vec3 N = normalize(vec3(-s, 1.0));
  // The mapmaker's light, from the northwest, with a weaker one across from it.
  float key = max(0.0, dot(N, vec3(-0.59, 0.552, 0.589)));
  float fill = max(0.0, dot(N, vec3(0.64, -0.38, 0.667)));
  float lit = 0.26 + 1.06 * key + 0.17 * fill;
  vec3 land = texture(u_lut, vec2((max(code, 56.0) + 0.5) / 256.0, 0.5)).rgb;
  vec3 c = land * lit + land * pow(key, 5.0) * 0.55;
  float depth = code < 56.0 ? code : 52.0;
  vec3 sea = texture(u_lut, vec2((depth + 0.5) / 256.0, 0.5)).rgb * (0.86 + 0.14 * lit);
  float shore = 1.0 - textureLod(u_ground, v, 4.6).a;
  sea += u_shore * shore * shore * 0.62;
  c = mix(c, sea, wet);
  // The coast itself: one bright thread.
  float edge = 1.0 - abs(g.a - 0.5) * 2.0;
  c += u_shore * smoothstep(0.1, 1.0, edge) * 0.5 * u_fine;

  float town = pow(mk.r, 1.7) * 1.9 + textureLod(u_marks, v, 3.0).r * mix(0.7, 0.3, u_fine);
  // Lights glow from far up; close in they stay a warm haze the map can be read through.
  town = (1.0 - exp(-town * 1.15)) * mix(1.0, 0.46, u_fine);
  c = mix(c, c * 0.72, u_night * 0.55);
  c += u_lights * town * u_night * (1.0 - wet * 0.6);
  c *= 1.0 - u_dim;

  vec2 dir = u_wash.yz;
  vec2 dp = v * u_duv.xy + u_duv.zw;
  vec2 pp = v * u_puv.xy + u_puv.zw;
  float seen = 1.0;
  float front = 0.0;
  if (u_wash.w > 0.5) {
    vec2 at = gl_FragCoord.xy / u_res;
    float q = dot(at - 0.5, dir) + 0.5;
    q += 0.018 * sin(at.y * 21.0 + at.x * 9.0) + 0.011 * sin(at.y * 47.0 - at.x * 23.0);
    float x = u_wash.x * 1.34 - 0.17;
    seen = 1.0 - smoothstep(x - 0.05, x, q);
    front = exp(-pow((q - x) / 0.012, 2.0)) + 0.35 * exp(-pow((q - x) / 0.06, 2.0));
  }

  if (u_s.x > 0.0) {
    vec2 sp = v * u_suv.xy + u_suv.zw;
    vec4 k = blend(u_sa, u_sb, u_sflow, sp, u_spx, u_s);
    vec2 in2 = smoothstep(vec2(0.0), vec2(0.03), sp) * smoothstep(vec2(0.0), vec2(0.03), 1.0 - sp);
    float a = u_s.x * in2.x * in2.y * seen;
    c = c * (1.0 - k.a * a) + k.rgb * a;
  }
  if (u_p > 0.0) {
    vec4 k = one(u_sheet, pp) * u_p * seen;
    // Color laid over ground keeps the ground's light and shadow.
    vec3 lay = k.rgb * mix(1.0, lit, 0.55);
    c = c * (1.0 - k.a) + lay;
  }
  if (u_d.x > 0.0) {
    vec4 k = blend(u_a, u_b, u_flow, dp, u_dpx, u_d);
    if (k.g > 0.02) {
      float at = (k.r / k.g * 255.0 + 0.5) / 256.0;
      vec4 i = texture(u_ink, vec2(at, 0.5 / u_rows));
      if (u_rows > 2.5) {
        vec2 tp = v * u_tuv.xy + u_tuv.zw;
        vec2 t = mix(four(u_ta, tp, vec2(0.004)).rg, four(u_tb, tp, vec2(0.004)).rg, u_d.y * u_d.z);
        t = smoothstep(0.3, 0.7, t);
        i = mix(i, texture(u_ink, vec2(at, 0.5)), t.x);
        i = mix(i, texture(u_ink, vec2(at, 2.5 / 3.0)), t.y);
      }
      vec3 col = i.rgb;
      if (u_gloss > 0.0) {
        vec2 h = u_dpx * 1.6;
        float gx = bump(dp + vec2(h.x, 0.0)) - bump(dp - vec2(h.x, 0.0));
        float gy = bump(dp + vec2(0.0, h.y)) - bump(dp - vec2(0.0, h.y));
        vec3 M = normalize(vec3(-gx * 3.4, gy * 3.4, 1.0));
        float l = dot(M, vec3(-0.5, 0.62, 0.605));
        float spec = pow(max(0.0, dot(M, vec3(-0.27, 0.34, 0.9))), 30.0);
        col = mix(col, col * (0.62 + 0.64 * l) + spec * 0.16, u_gloss);
      }
      float a = i.a * smoothstep(0.08, 0.6, k.g) * u_d.x * seen;
      c = mix(c, col, a);
    }
  }
  // Borders and roads stay on top of the weather, with a little shadow to stand on.
  float halo = max(textureLod(u_marks, v, 1.7).g, textureLod(u_marks, v, 2.4).b * 0.4);
  c *= 1.0 - 0.55 * smoothstep(0.02, 0.5, halo);
  c = mix(c, u_road, smoothstep(0.1, 0.95, mk.b) * 0.42 * u_fine);
  c = mix(c, u_line, smoothstep(0.06, 0.92, mk.g) * 0.86);
  c += (u_shore * 0.6 + 0.4) * front * 0.55 * step(0.002, u_wash.x) * step(u_wash.x, 0.998);

  c = mix(c, u_haze, clamp((away - 1.12) * 1.5, 0.0, 0.9));
  vec2 m = gl_FragCoord.xy / u_res - 0.5;
  c *= 1.0 - 0.42 * pow(dot(m, m) * 2.0, 1.3);
  vec2 f = min(v, 1.0 - v);
  float a = u_base > 0.5 ? 1.0 : smoothstep(0.0, 0.05, min(f.x, f.y));
  o = vec4(c * a, a);
}`;

/** Tells admin → Errors why the ground didn't come, once a visit. */
let told = false;
function report(why: string) {
  if (told || navigator.onLine === false) return;
  told = true;
  setTimeout(() => {
    throw new Error(`Newsroom ground: ${why.slice(0, 160)}`);
  });
}

type Plate = {
  key: string;
  box: Box;
  ground: WebGLTexture;
  marks: WebGLTexture;
  used: number;
  /** Bigger ones first. */
  size: number;
};
const COLS = 176;
const ROWS = 100;
/** The lower 48 and a little around them. */
export const NATION: Box = [xOf(-131.5), yOf(53.2), xOf(-60.5), yOf(21.2)];

const rgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
/** The ground's colors by height, sea floor to summits. */
function groundInk(l: GroundLook) {
  const at: [number, string][] = [
    [0, l.land[0]],
    [36, l.land[0]],
    [55, l.land[1]],
    [56, l.land[2]],
    [96, l.land[2]],
    [140, l.land[3]],
    [188, l.land[4]],
    [255, l.land[5]],
  ];
  const out = new Uint8Array(1024);
  for (let i = 0; i < 256; i++) {
    let q = 0;
    while (q < at.length - 2 && at[q + 1][0] <= i) q++;
    const [a, ca] = at[q];
    const [b, cb] = at[q + 1];
    const k = Math.max(0, Math.min(1, (i - a) / Math.max(1, b - a)));
    const [x, y] = [rgb(ca), rgb(cb)];
    for (let c = 0; c < 3; c++)
      out[i * 4 + c] = Math.round((x[c] + (y[c] - x[c]) * k) * 255);
    out[i * 4 + 3] = 255;
  }
  return out;
}

export class Relief {
  readonly canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext | null = null;
  private prog: WebGLProgram | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private count = 0;
  private u = new Map<string, WebGLUniformLocation | null>();
  private plates = new Map<string, Plate>();
  private making = new Map<string, Promise<void>>();
  private tex = new Map<
    object,
    { t: WebGLTexture; used: number; v?: number }
  >();
  private none: WebGLTexture | null = null;
  private lut: Uint8Array;
  private frame = 0;
  private gone = false;
  /** Something new can be drawn (ground arrived). */
  onChange: () => void = () => {};

  constructor(
    private look: GroundLook,
    /** Dots across a plate. */
    private detail = 2048,
  ) {
    this.canvas = document.createElement("canvas");
    this.lut = groundInk(look);
    this.canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      this.gl = null;
    });
    this.canvas.addEventListener("webglcontextrestored", () => {
      this.plates.clear();
      this.making.clear();
      this.tex.clear();
      this.start();
      this.onChange();
    });
    this.start();
  }
  get works() {
    return !!this.gl && !!this.prog;
  }
  setLook(l: GroundLook) {
    if (l === this.look) return;
    this.look = l;
    this.lut = groundInk(l);
  }

  private start() {
    const gl = this.canvas.getContext("webgl2", {
      alpha: false,
      antialias: true,
      depth: true,
      powerPreference: "high-performance",
    });
    if (!gl) return;
    const make = (kind: number, src: string) => {
      const s = gl.createShader(kind)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
        console.error("studio map", gl.getShaderInfoLog(s));
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, make(gl.VERTEX_SHADER, VERT));
    gl.attachShader(p, make(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      console.error("studio map", gl.getProgramInfoLog(p));
      return;
    }
    this.gl = gl;
    this.prog = p;
    this.u.clear();
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    const pts = new Float32Array((COLS + 1) * (ROWS + 1) * 2);
    for (let y = 0, i = 0; y <= ROWS; y++)
      for (let x = 0; x <= COLS; x++) {
        pts[i++] = x / COLS;
        pts[i++] = y / ROWS;
      }
    const idx = new Uint16Array(COLS * ROWS * 6);
    for (let y = 0, i = 0; y < ROWS; y++)
      for (let x = 0; x < COLS; x++) {
        const a = y * (COLS + 1) + x;
        const b = a + COLS + 1;
        idx.set([a, b, a + 1, a + 1, b, b + 1], i);
        i += 6;
      }
    this.count = idx.length;
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, pts, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    this.none = this.upload(new Uint8Array(4), 1, 1, "rgba");
  }

  private loc(n: string) {
    let l = this.u.get(n);
    if (l === undefined) {
      l = this.gl!.getUniformLocation(this.prog!, n);
      this.u.set(n, l);
    }
    return l;
  }
  private upload(
    src: Uint8Array | Float32Array | TexImageSource,
    w: number,
    h: number,
    kind: "rgba" | "rg" | "flow",
    mips = false,
  ) {
    const gl = this.gl!;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    this.fill(src, w, h, kind);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (mips) gl.generateMipmap(gl.TEXTURE_2D);
    return t;
  }
  private fill(
    src: Uint8Array | Float32Array | TexImageSource,
    w: number,
    h: number,
    kind: "rgba" | "rg" | "flow",
  ) {
    const gl = this.gl!;
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    if (!ArrayBuffer.isView(src)) {
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, src);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      return;
    }
    const [inner, format, type] =
      kind === "rgba"
        ? [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE]
        : kind === "rg"
          ? [gl.RG8, gl.RG, gl.UNSIGNED_BYTE]
          : [gl.RG16F, gl.RG, gl.FLOAT];
    gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, format, type, src);
  }
  /** A texture for anything drawn from, kept while it is in use. */
  private of(
    key: object,
    src: Uint8Array | Float32Array | TexImageSource | null,
    w: number,
    h: number,
    kind: "rgba" | "rg" | "flow",
  ) {
    const have = this.tex.get(key);
    if (have) {
      have.used = this.frame;
      return have.t;
    }
    if (!src) return this.none!;
    const t = this.upload(src, w, h, kind);
    this.tex.set(key, { t, used: this.frame });
    // Long loops hold many pictures: the ones unused longest make room.
    if (this.tex.size > 90) {
      const old = [...this.tex].sort((a, b) => a[1].used - b[1].used);
      for (const [k, x] of old.slice(0, 30)) {
        if (x.used >= this.frame - 1) break;
        this.gl!.deleteTexture(x.t);
        this.tex.delete(k);
      }
    }
    return t;
  }
  /** A drawn sheet changed: send it to the graphics chip again. */
  redo(art: object) {
    const have = this.tex.get(art);
    if (!have || !this.gl) return;
    this.gl.deleteTexture(have.t);
    this.tex.delete(art);
  }

  /* ---------- ground */

  /** Gets the ground a view needs: the country, the land around, and the view itself up close. */
  async need(view: Box, states: string[] = []) {
    const w = view[2] - view[0];
    const inside =
      view[0] > NATION[0] - 0.01 &&
      view[2] < NATION[2] + 0.01 &&
      view[1] > NATION[1] - 0.012 &&
      view[3] < NATION[3] + 0.012;
    const wide = inside ? NATION : grown(view, Math.max(3, 0.16 / w));
    const jobs = [this.plate(wide, Math.round(this.detail * 0.94), [])];
    const span = wide[2] - wide[0];
    if (w < span * 0.7)
      jobs.push(this.plate(grown(view, 1.34), this.detail, states));
    if (w * 3.6 < span * 0.6)
      jobs.push(
        this.plate(grown(view, 3.9), Math.round(this.detail * 0.75), []),
      );
    const done = await Promise.allSettled(jobs);
    // The view itself is what counts; the country is for the way in.
    if (done.every((d) => d.status === "rejected")) {
      const why = String((done[0] as PromiseRejectedResult).reason);
      report(why);
      throw new Error(
        navigator.onLine === false
          ? "You're offline. The boards load by themselves when you're back."
          : "The map's ground didn't load. Trying again in a moment.",
      );
    }
  }
  private plate(box: Box, w: number, states: string[]) {
    const deg = (box[2] - box[0]) * 360;
    const key = `${box.map((n) => n.toFixed(6)).join()}|${w}|${states.join("")}`;
    const have = this.plates.get(key);
    if (have) {
      have.used = ++this.frame;
      return Promise.resolve();
    }
    let p = this.making.get(key);
    if (!p) {
      const at = (w: number) =>
        makePlate({
          box,
          w,
          h: Math.round((w * (box[3] - box[1])) / (box[2] - box[0])),
          counties: deg < 13,
          roads: deg < 4.2 ? 2 : deg < 30 ? 1 : 0,
          states: deg < 9 && states.length ? states.slice(0, 8) : undefined,
        });
      // A phone short on memory can still make a smaller one, with a fresh helper.
      p = at(w)
        .catch(() => {
          if (this.gone) throw new Error("closed");
          return at(Math.round(w * 0.55));
        })
        .then((o) => {
          if (this.gone || !this.gl) return void o.marks.close();
          const ground = this.upload(o.ground, o.w, o.h, "rgba", true);
          const marks = this.upload(o.marks, o.w, o.h, "rgba", true);
          o.marks.close();
          this.plates.set(key, {
            key,
            box,
            ground,
            marks,
            used: ++this.frame,
            size: box[2] - box[0],
          });
          this.trim();
          this.onChange();
        })
        .finally(() => this.making.delete(key));
      this.making.set(key, p);
    }
    return p;
  }
  private trim() {
    const spare = [...this.plates.values()]
      .filter((p) => p.box !== NATION)
      .sort((a, b) => a.used - b.used);
    while (spare.length > 5) {
      const p = spare.shift()!;
      this.gl?.deleteTexture(p.ground);
      this.gl?.deleteTexture(p.marks);
      this.plates.delete(p.key);
    }
  }
  /** Whether there is any ground under this view yet. */
  has(cam: Cam, aspect: number) {
    const v = sees(cam, aspect);
    for (const p of this.plates.values()) if (meets(p.box, v)) return true;
    return false;
  }

  /* ---------- a frame */

  private view: [number, number] = [2, 2];
  /**
   * The map at a size, copied onto a picture. The chip's own canvas only ever grows, and small
   * monitors use its corner: changing its size for every monitor would cost more than drawing.
   */
  onto(
    g: CanvasRenderingContext2D,
    s: Scene,
    w: number,
    h: number,
    dots: number,
  ) {
    const [W, H] = [Math.round(w * dots), Math.round(h * dots)];
    if (this.canvas.width < W) this.canvas.width = W;
    if (this.canvas.height < H) this.canvas.height = H;
    this.view = [W, H];
    g.drawImage(this.draw(s), 0, this.canvas.height - H, W, H, 0, 0, w, h);
  }

  draw(s: Scene) {
    const { gl, prog, look } = this;
    if (!gl || !prog) return this.canvas;
    this.frame++;
    const [W, H] = this.view;
    const { cam } = s;
    const haze = rgb(look.haze);
    gl.viewport(0, 0, W, H);
    gl.clearColor(haze[0], haze[1], haze[2], 1);
    gl.clearDepth(1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(prog);
    gl.bindVertexArray(this.vao);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    const f = (n: string, ...v: number[]) => {
      const l = this.loc(n);
      if (v.length === 1) gl.uniform1f(l, v[0]);
      else if (v.length === 2) gl.uniform2f(l, v[0], v[1]);
      else if (v.length === 3) gl.uniform3f(l, v[0], v[1], v[2]);
      else gl.uniform4f(l, v[0], v[1], v[2], v[3]);
    };
    const bind = (n: string, unit: number, t: WebGLTexture) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.uniform1i(this.loc(n), unit);
    };
    const raster = (r: Raster) =>
      this.of(r, r.px, r.w, r.h, r.rgba ? "rgba" : "rg");
    const flow = (x: Flow | null | undefined) =>
      x ? this.of(x, x.d, x.w, x.h, "flow") : this.none!;

    // The graphics chip is handed everything first, so binding order can't disturb a new upload.
    const d = s.data && s.data.alpha > 0.003 ? s.data : null;
    const k = s.sky && s.sky.alpha > 0.003 ? s.sky : null;
    const p = s.sheet && s.sheet.alpha > 0.003 ? s.sheet : null;
    gl.activeTexture(gl.TEXTURE15);
    const none = this.none!;
    const lut = this.of(this.lut, this.lut, 256, 1, "rgba");
    const da = d ? raster(d.a) : none;
    const db = d?.b ? raster(d.b) : da;
    const dt = d?.types;
    const rows = d?.ink ? d.ink.length / 1024 : 1;
    const set: [string, WebGLTexture][] = [
      ["u_lut", lut],
      ["u_a", da],
      ["u_b", db],
      ["u_flow", flow(d?.flow)],
      ["u_ink", d?.ink ? this.of(d.ink, d.ink, 256, rows, "rgba") : none],
      ["u_ta", dt ? this.of(dt.a, dt.a.px, dt.a.w, dt.a.h, "rg") : none],
      [
        "u_tb",
        dt
          ? this.of(dt.b ?? dt.a, (dt.b ?? dt.a).px, dt.a.w, dt.a.h, "rg")
          : none,
      ],
      ["u_sa", k ? raster(k.a) : none],
      ["u_sb", k?.b ? raster(k.b) : k ? raster(k.a) : none],
      ["u_sflow", flow(k?.flow)],
      ["u_sheet", p ? this.of(p.art, p.art, 0, 0, "rgba") : none],
    ];
    set.forEach(([n, t], i) => bind(n, i + 2, t));

    const aspect = W / H;
    const L = lens(cam);
    f("u_lens", L[0], L[1], L[2], L[3]);
    f("u_aim", cam.ox ?? 0, cam.oy ?? 0, aspect);
    const km = cam.span * 40075 * Math.cos((latOf(cam.y) * Math.PI) / 180);
    const tall = Math.max(2.6, Math.min(20, 3 * Math.sqrt(km / 100)));
    f("u_tall", tall / (km * 1000));
    f(
      "u_d",
      d?.alpha ?? 0,
      d?.b ? (d.k ?? 0) : 0,
      d?.b ? 1 : 0,
      d?.flow && d.b ? 1 : 0,
    );
    f(
      "u_s",
      k?.alpha ?? 0,
      k?.b ? (k.k ?? 0) : 0,
      k?.b ? 1 : 0,
      k?.flow && k.b ? 1 : 0,
    );
    f("u_dpx", d ? 1 / d.a.w : 1, d ? 1 / d.a.h : 1);
    f("u_spx", k ? 1 / k.a.w : 1, k ? 1 / k.a.h : 1);
    f("u_gloss", d?.gloss ?? 0);
    f("u_rows", dt ? rows : Math.min(rows, 1));
    f("u_p", p?.alpha ?? 0);
    const w = s.wash;
    const way = ((w?.[1] ?? 0) * Math.PI) / 180;
    f("u_wash", w?.[0] ?? 1, Math.cos(way), Math.sin(way), w ? 1 : 0);
    f("u_shore", ...rgb(look.shore));
    f("u_line", ...rgb(look.line));
    f("u_road", ...rgb(look.road));
    f("u_haze", ...haze);
    f("u_lights", ...rgb(look.lights));
    f("u_night", s.night ?? 0);
    f("u_dim", s.dim ?? 0);
    f("u_res", W, H);

    const view = sees(cam, aspect, 0.3);
    const list = [...this.plates.values()]
      .filter((x) => meets(x.box, view))
      .sort((a, b) => b.size - a.size);
    // A plate that covers the view hides everything under it.
    const full = list.findLastIndex((x) => covers(x.box, view));
    list.slice(Math.max(0, full)).forEach((x, i) => {
      x.used = this.frame;
      if (i) gl.clear(gl.DEPTH_BUFFER_BIT);
      bind("u_ground", 0, x.ground);
      bind("u_marks", 1, x.marks);
      f("u_base", i === 0 ? 1 : 0);
      const rel = (n: number, c: number) => (n - c) / cam.span;
      f(
        "u_rel",
        rel(x.box[0], cam.x),
        -rel(x.box[1], cam.y),
        rel(x.box[2], cam.x),
        -rel(x.box[3], cam.y),
      );
      // Fine threads fade where a plate is seen from far above what it was made for.
      f("u_fine", Math.min(1, Math.max(0.25, x.size / cam.span)));
      const on = (n: string, b: ArrayLike<number> | undefined) => {
        if (!b) return f(n, 0, 0, -1, -1);
        const [bw, bh] = [b[2] - b[0], b[3] - b[1]];
        f(
          n,
          (x.box[2] - x.box[0]) / bw,
          (x.box[3] - x.box[1]) / bh,
          (x.box[0] - b[0]) / bw,
          (x.box[1] - b[1]) / bh,
        );
      };
      on("u_duv", d?.a.box);
      on("u_tuv", dt?.a.box);
      on("u_suv", k?.a.box);
      on("u_puv", p?.box);
      gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
    });
    gl.bindVertexArray(null);
    return this.canvas;
  }

  close() {
    this.gone = true;
    this.plates.clear();
    this.tex.clear();
    this.gl?.getExtension("WEBGL_lose_context")?.loseContext();
    this.gl = null;
  }
}

export function grown(b: Box, k: number): Box {
  const [cx, cy] = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
  const [w, h] = [((b[2] - b[0]) / 2) * k, ((b[3] - b[1]) / 2) * k];
  return [cx - w, cy - h, cx + w, cy + h];
}
const meets = (a: Box, b: Box) =>
  a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
const covers = (a: Box, b: Box) =>
  a[0] <= b[0] && a[1] <= b[1] && a[2] >= b[2] && a[3] >= b[3];
