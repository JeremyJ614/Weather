import type { L3Scan } from "@/lib/chasefilm/level3";
import type { Motion } from "@/lib/chasefilm/picks";
import type { Stop } from "@/features/replay/radar/level2/palettes";
import { rampAt } from "@/features/replay/radar/level2/palettes";
import { borrowed, from, matrixOf, program, type GlMap } from "./gl";
import { mercX, mercY } from "@/lib/chasefilm/camera";
import { polar } from "@/lib/chasefilm/level3";

/**
 * The radar of a chase film on the map (W15), drawn from the scans themselves. Between two
 * scans the storms slide along their own motion while one scan turns into the next, so the
 * picture moves with the clock on every frame instead of stepping (or being late). Velocity is
 * storm-relative and shown where there is rain or debris to measure.
 */
export type Pair = { a: L3Scan; b: L3Scan; k: number };
export type Show = {
  ref: Pair | null;
  vel: Pair | null;
  /** Storm motion toward the east and north, m/s (none: scans only fade into each other). */
  motion: Motion | null;
  /** 0 to 1: the rain, and the wind (which has less of its own light to spare). */
  alpha: number;
  velAlpha: number;
  /**
   * How much of the picture shows velocity: 0 none, 1 all; between, everything to the right of
   * a slanted line that far from the right edge.
   */
  vel01: number;
  /** The line's slant (its lean in fractions of the picture's width). */
  slant: number;
  /** A circle on the ground: velocity inside it, reflectivity around it (`vel01` is ignored). */
  ring?: { at: [number, number]; km: number } | null;
};

/** A round window onto the radar anywhere on the picture (the scope in the corner). */
export type Scope = {
  pair: Pair;
  kind: "ref" | "vel";
  mask: Pair | null;
  motion: Motion | null;
  /** Latitude and longitude in the middle, and km from there to the rim. */
  at: [number, number];
  km: number;
  /** Its middle and radius, as shares of the picture's width and height (radius: of the width). */
  x: number;
  y: number;
  r: number;
  alpha: number;
};

const REF: [number, number] = [-10, 80];
const VEL: [number, number] = [-55, 55];
const CELLS = 48;
const EARTH = 6371.0088;

const VERT = `#version 300 es
precision highp float;
layout(location=0) in vec2 a_off;
layout(location=1) in vec2 a_km;
uniform mat4 u_m;
out vec2 v_km;
void main() {
  v_km = a_km;
  gl_Position = u_m * vec4(a_off, 0.0, 1.0);
}`;

const FRAG = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 v_km;
uniform sampler2D u_a, u_b, u_ma, u_mb, u_lut;
uniform vec4 u_ga, u_gb, u_gma, u_gmb;   // first gate km, spacing km, gates, rows
uniform vec2 u_ca, u_cb, u_cma, u_cmb;   // value of code 2, step
uniform vec4 u_shift, u_mshift;          // km A and B are slid by
uniform vec2 u_k;                        // how far from A to B: the scan, the mask
uniform vec2 u_motion;                   // m/s east, north
uniform vec2 u_scale;                    // lowest value, 1 / range, for the color table
uniform float u_alpha, u_mask;
uniform int u_kind;                      // 0 reflectivity, 1 storm-relative velocity, 2 the scope's dark face
uniform vec3 u_disc;                     // the scope: middle and radius (pixels), radius 0 when it is the map
uniform vec2 u_rain;                     // dBZ where velocity starts to show and is fully there
uniform vec4 u_clip;                     // side, x at the bottom, x at the top, height (pixels)
uniform vec2 u_reach;
uniform vec4 u_ring;                     // km from the radar, radius, 1 inside only, -1 outside only
out vec4 outColor;

float code(sampler2D t, vec4 g, int gate, int row) {
  if (gate < 0 || float(gate) >= g.z) return 0.0;
  int rows = int(g.w);
  row = row < 0 ? row + rows : row >= rows ? row - rows : row;
  // Not texelFetch: some phones' graphics chips read the wrong place with it.
  return floor(textureLod(t, (vec2(float(gate), float(row)) + 0.5) / g.zw, 0.0).r * 255.0 + 0.5);
}

// Reflectivity between four gates. Nothing measured counts as well below the scale, so an edge
// closes in on itself instead of ending in steps.
float dbz(sampler2D t, vec4 g, vec2 c, vec2 p) {
  float r = length(p);
  float az = degrees(atan(p.x, p.y));
  if (az < 0.0) az += 360.0;
  vec2 q = vec2((r - g.x) / g.y, az * g.w / 360.0 - 0.5);
  vec2 f = fract(q);
  ivec2 i = ivec2(floor(q));
  vec4 v = vec4(code(t, g, i.x, i.y), code(t, g, i.x + 1, i.y), code(t, g, i.x, i.y + 1), code(t, g, i.x + 1, i.y + 1));
  v = mix(vec4(-14.0), c.x + (v - 2.0) * c.y, step(1.5, v));
  return mix(mix(v.x, v.y, f.x), mix(v.z, v.w, f.x), f.y);
}

// Wind along the beam, less the storm's own share of it. x: m/s, y: 0 to 1 measured.
vec2 wind(sampler2D t, vec4 g, vec2 c, vec2 p) {
  float r = length(p);
  float az = degrees(atan(p.x, p.y));
  if (az < 0.0) az += 360.0;
  vec2 q = vec2((r - g.x) / g.y, az * g.w / 360.0 - 0.5);
  vec2 f = fract(q);
  ivec2 i = ivec2(floor(q));
  vec4 v = vec4(code(t, g, i.x, i.y), code(t, g, i.x + 1, i.y), code(t, g, i.x, i.y + 1), code(t, g, i.x + 1, i.y + 1));
  vec4 on = step(1.5, v);
  v = c.x + (v - 2.0) * c.y;
  vec4 w = vec4((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y) * on;
  float sum = w.x + w.y + w.z + w.w;
  if (sum < 0.02) return vec2(0.0);
  vec4 lo4 = mix(vec4(999.0), v, on), hi4 = mix(vec4(-999.0), v, on);
  float lo = min(min(lo4.x, lo4.y), min(lo4.z, lo4.w));
  float hi = max(max(hi4.x, hi4.y), max(hi4.z, hi4.w));
  float s;
  // Air going both ways gate to gate is a tornado's couplet: averaging it would hide it.
  if (hi - lo > 22.0) {
    float m = max(max(w.x, w.y), max(w.z, w.w));
    s = w.x == m ? v.x : w.y == m ? v.y : w.z == m ? v.z : v.w;
  } else s = dot(v, w) / sum;
  return vec2(s - dot(u_motion, p / max(r, 0.001)), sum);
}

void main() {
  float edge = 1.0;
  if (u_disc.z > 0.0) edge = 1.0 - smoothstep(u_disc.z - 1.5, u_disc.z, length(gl_FragCoord.xy - u_disc.xy));
  if (edge <= 0.0) discard;
  if (u_kind == 2) {
    outColor = vec4(vec3(0.016, 0.027, 0.051) * u_alpha * edge, u_alpha * edge);
    return;
  }
  float x = mix(u_clip.y, u_clip.z, gl_FragCoord.y / u_clip.w);
  if (u_clip.x > 0.5 && gl_FragCoord.x < x) discard;
  if (u_clip.x < -0.5 && gl_FragCoord.x >= x) discard;
  float far = length(v_km);
  if (far > u_reach.y) discard;
  if (u_ring.w != 0.0) {
    float q = smoothstep(u_ring.z - 0.12, u_ring.z + 0.12, length(v_km - u_ring.xy));
    edge *= u_ring.w > 0.0 ? 1.0 - q : q;
    if (edge <= 0.0) discard;
  }
  float a = edge * u_alpha * (1.0 - smoothstep(u_reach.x, u_reach.y, far));
  float v;
  if (u_kind == 0) {
    v = dbz(u_a, u_ga, u_ca, v_km - u_shift.xy);
    if (u_k.x > 0.0) v = mix(v, dbz(u_b, u_gb, u_cb, v_km - u_shift.zw), u_k.x);
    if (v < -4.0) discard;
  } else {
    vec2 p = wind(u_a, u_ga, u_ca, v_km - u_shift.xy);
    if (u_k.x > 0.0) {
      vec2 q = wind(u_b, u_gb, u_cb, v_km - u_shift.zw);
      float both = step(0.02, p.y) * step(0.02, q.y);
      float s = both < 0.5 ? (p.y > q.y ? p.x : q.x)
        : abs(p.x - q.x) < 20.0 ? mix(p.x, q.x, u_k.x)
        : (u_k.x < 0.5 ? p.x : q.x);
      p = vec2(s, mix(p.y, q.y, u_k.x));
    }
    if (p.y < 0.02) discard;
    v = p.x;
    // Light wind steps back a little, so the turn beside a tornado is what the eye finds.
    a *= smoothstep(0.1, 0.6, p.y) * mix(0.88, 1.0, smoothstep(2.0, 14.0, abs(v)));
    if (u_mask > 0.5) {
      float d = dbz(u_ma, u_gma, u_cma, v_km - u_mshift.xy);
      if (u_k.y > 0.0) d = mix(d, dbz(u_mb, u_gmb, u_cmb, v_km - u_mshift.zw), u_k.y);
      a *= smoothstep(u_rain.x, u_rain.y, d);
    }
  }
  vec4 c = texture(u_lut, vec2(clamp((v - u_scale.x) * u_scale.y, 0.002, 0.998), u_kind == 0 ? 0.25 : 0.75));
  a *= c.a;
  if (a < 0.004) discard;
  outColor = vec4(c.rgb * a, a);
}`;

type Mesh = { vao: WebGLVertexArrayObject; buf: WebGLBuffer };
/** Where a pair of scans is drawn: on the map, or on the scope's `face`. */
type On = {
  m: ArrayLike<number>;
  motion: Motion | null;
  alpha: number;
  face?: (s: L3Scan) => void;
  ring?: { at: [number, number]; km: number };
  side?: -1 | 1;
};
const SAME = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

export class RadarFilm {
  readonly id: string;
  readonly type = "custom" as const;
  readonly renderingMode = "2d" as const;
  private map: GlMap | null = null;
  private p: WebGLProgram | null = null;
  private u: Record<string, WebGLUniformLocation | null> = {};
  private idx: WebGLBuffer | null = null;
  private lut: WebGLTexture | null = null;
  private none: WebGLTexture | null = null;
  private mesh = new Map<string, Mesh>();
  private tex = new Map<L3Scan, WebGLTexture>();
  private s: Show | null = null;
  private sc: Scope | null = null;
  private quad: { vao: WebGLVertexArrayObject; buf: WebGLBuffer } | null = null;
  /** The scope, drawn over everything else on the map. */
  readonly scope = {
    id: "film-scope",
    type: "custom" as const,
    renderingMode: "2d" as const,
    render: (gl: WebGL2RenderingContext) => {
      if (this.broken || !this.p || !this.sc) return;
      try {
        borrowed(gl, () => this.drawScope(gl, this.sc!));
      } catch (e) {
        this.broken = true;
        console.error("film-scope: switched off after a drawing error", e);
      }
    },
  };
  private broken = false;
  private next: L3Scan[] = [];
  /** The scan last looked at for a first proof that the radar shows, and whether there is one. */
  private tried: L3Scan | null = null;
  private proved = false;

  constructor(
    id: string,
    private refStops: readonly Stop[],
    private velStops: readonly Stop[],
    /** The radar can't be drawn on this device, and why. */
    private onFault: (why: string) => void = () => {},
  ) {
    this.id = id;
  }

  /** `next`: scans about to be needed, put on the graphics card a frame at a time before they are. */
  set(s: Show | null, scope: Scope | null = null, next: L3Scan[] = []) {
    this.s = s;
    this.sc = scope;
    this.next = next;
  }

  private fault(gl: WebGL2RenderingContext, why: string) {
    const x = gl.getExtension("WEBGL_debug_renderer_info");
    const chip = String(
      gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? "",
    );
    this.onFault(`${why} [${chip}]`);
  }

  /**
   * Draws the strongest rain of a scan into a few pixels of its own and reads them back: a phone
   * whose graphics chip draws nothing says nothing, and the film would play without its radar.
   */
  private prove(gl: WebGL2RenderingContext, s: L3Scan) {
    this.tried = s;
    let top = 0;
    let at = -1;
    for (let i = 0; i < s.data.length; i += 7)
      if (s.data[i] > top) {
        top = s.data[i];
        at = i;
      }
    // A dry scan proves nothing: the next one is looked at.
    if (s.lo + (top - 2) * s.step < 25) return;
    this.proved = true;
    const az = ((Math.floor(at / s.gates) + 0.5) / s.rows) * Math.PI * 2;
    const r = (s.first + ((at % s.gates) + 0.5) * s.spacing) / 1000;
    const N = 8;
    const was = gl.getParameter(gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer;
    const port = gl.getParameter(gl.VIEWPORT) as Int32Array;
    const cut = gl.isEnabled(gl.SCISSOR_TEST);
    const t = gl.createTexture();
    const f = gl.createFramebuffer();
    gl.activeTexture(gl.TEXTURE0);
    this.keepUnpack(gl, () => {
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        N,
        N,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        null,
      );
      this.params(gl, gl.NEAREST);
    });
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      t,
      0,
    );
    gl.viewport(0, 0, N, N);
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.p);
    gl.uniform3f(this.u.u_disc, 0, 0, 0);
    gl.uniform2f(this.u.u_rain, 4, 17);
    gl.uniformMatrix4fv(this.u.u_m, false, SAME);
    gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE);
    this.one(
      gl,
      {
        m: SAME,
        motion: null,
        alpha: 1,
        face: () =>
          this.square(gl, 0, 0, 1, 1, Math.sin(az) * r, Math.cos(az) * r, 0.2),
      },
      { a: s, b: s, k: 0 },
      0,
      [0, 0, 0, N],
      null,
      1,
      { a: s, b: s, k: 0 },
    );
    const px = new Uint8Array(N * N * 4);
    gl.readPixels(0, 0, N, N, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.bindFramebuffer(gl.FRAMEBUFFER, was);
    gl.viewport(port[0], port[1], port[2], port[3]);
    if (cut) gl.enable(gl.SCISSOR_TEST);
    gl.deleteFramebuffer(f);
    gl.deleteTexture(t);
    if (!px.some((x) => x > 8)) this.fault(gl, "the chip draws it blank");
  }

  onAdd(map: GlMap, gl: WebGL2RenderingContext) {
    this.map = map;
    this.broken = false;
    this.mesh.clear();
    this.tex.clear();
    this.p = program(gl, this.id, VERT, FRAG);
    if (!this.p) {
      this.fault(gl, "the chip refuses its drawing code");
      return;
    }
    const n = gl.getProgramParameter(this.p, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < n; i++) {
      const a = gl.getActiveUniform(this.p, i)!;
      this.u[a.name] = gl.getUniformLocation(this.p, a.name);
    }
    const ids: number[] = [];
    const W = CELLS + 1;
    for (let y = 0; y < CELLS; y++)
      for (let x = 0; x < CELLS; x++) {
        // Corners of the square past the scan's reach are never drawn.
        const d = Math.hypot(
          Math.abs(x + 0.5 - CELLS / 2) - 0.5,
          Math.abs(y + 0.5 - CELLS / 2) - 0.5,
        );
        if (d > CELLS / 2 + 0.5) continue;
        const i = y * W + x;
        ids.push(i, i + 1, i + W, i + 1, i + W + 1, i + W);
      }
    this.idx = gl.createBuffer();
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.idx);
    gl.bufferData(
      gl.ELEMENT_ARRAY_BUFFER,
      new Uint16Array(ids),
      gl.STATIC_DRAW,
    );
    this.count = ids.length;

    const N = 512;
    const px = new Uint8Array(N * 2 * 4);
    [
      [this.refStops, REF],
      [this.velStops, VEL],
    ].forEach(([stops, range], row) => {
      const [lo, hi] = range as [number, number];
      for (let i = 0; i < N; i++) {
        const c = rampAt(
          stops as readonly Stop[],
          lo + ((i + 0.5) / N) * (hi - lo),
        );
        px.set([c.r, c.g, c.b, Math.round(c.a * 255)], (row * N + i) * 4);
      }
    });
    this.lut = gl.createTexture();
    this.keepUnpack(gl, () => {
      gl.bindTexture(gl.TEXTURE_2D, this.lut);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        N,
        2,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        px,
      );
      this.params(gl, gl.LINEAR);
      this.none = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.none);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.R8,
        1,
        1,
        0,
        gl.RED,
        gl.UNSIGNED_BYTE,
        new Uint8Array(1),
      );
      this.params(gl, gl.NEAREST);
    });
  }
  private count = 0;

  private params(gl: WebGL2RenderingContext, f: number) {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  /** The map leaves its own upload settings (flipped, premultiplied) on: plain ones for ours, then its back. */
  private keepUnpack(gl: WebGL2RenderingContext, f: () => void) {
    const flip = gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL) as boolean;
    const pre = gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL) as boolean;
    const al = gl.getParameter(gl.UNPACK_ALIGNMENT) as number;
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    f();
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flip);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, pre);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, al);
  }

  onRemove(_m: GlMap, gl: WebGL2RenderingContext) {
    for (const t of this.tex.values()) gl.deleteTexture(t);
    for (const m of this.mesh.values()) {
      gl.deleteVertexArray(m.vao);
      gl.deleteBuffer(m.buf);
    }
    this.tex.clear();
    this.mesh.clear();
    for (const t of [this.lut, this.none]) if (t) gl.deleteTexture(t);
    if (this.idx) gl.deleteBuffer(this.idx);
    if (this.quad) {
      gl.deleteVertexArray(this.quad.vao);
      gl.deleteBuffer(this.quad.buf);
      this.quad = null;
    }
    if (this.p) gl.deleteProgram(this.p);
    this.p = null;
    this.map = null;
  }

  /** The newest few scans stay on the graphics card; the rest are a copy away in memory. */
  private texture(gl: WebGL2RenderingContext, s: L3Scan): WebGLTexture {
    const hit = this.tex.get(s);
    if (hit) {
      this.tex.delete(s);
      this.tex.set(s, hit);
      return hit;
    }
    if (this.tex.size >= 14) {
      const [old, t] = this.tex.entries().next().value!;
      gl.deleteTexture(t);
      this.tex.delete(old);
    }
    const t = gl.createTexture()!;
    this.keepUnpack(gl, () => {
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.R8,
        s.gates,
        s.rows,
        0,
        gl.RED,
        gl.UNSIGNED_BYTE,
        s.data,
      );
      this.params(gl, gl.NEAREST);
    });
    this.tex.set(s, t);
    return t;
  }

  /** A grid round one radar: each corner's place on the map and its kilometers from the antenna. */
  private meshOf(gl: WebGL2RenderingContext, s: L3Scan): Mesh {
    const key = `${s.lat},${s.lon}`;
    const hit = this.mesh.get(key);
    if (hit) return hit;
    const W = CELLS + 1;
    const v = new Float32Array(W * W * 4);
    const ox = mercX(s.lon);
    const oy = mercY(s.lat);
    const D = Math.PI / 180;
    const p1 = s.lat * D;
    const R = 306;
    for (let y = 0; y < W; y++)
      for (let x = 0; x < W; x++) {
        const e = ((x / CELLS) * 2 - 1) * R;
        const n = (1 - (y / CELLS) * 2) * R;
        const c = Math.hypot(e, n) / EARTH;
        const az = Math.atan2(e, n);
        const lat = Math.asin(
          Math.sin(p1) * Math.cos(c) +
            Math.cos(p1) * Math.sin(c) * Math.cos(az),
        );
        const lon =
          s.lon +
          Math.atan2(
            Math.sin(az) * Math.sin(c) * Math.cos(p1),
            Math.cos(c) - Math.sin(p1) * Math.sin(lat),
          ) /
            D;
        v.set([mercX(lon) - ox, mercY(lat / D) - oy, e, n], (y * W + x) * 4);
      }
    const vao = gl.createVertexArray()!;
    const buf = gl.createBuffer()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.idx);
    gl.bindVertexArray(null);
    const m = { vao, buf };
    this.mesh.set(key, m);
    return m;
  }

  render(gl: WebGL2RenderingContext, o: unknown) {
    if (this.broken || !this.p || !this.s || !this.map) return;
    try {
      borrowed(gl, () => {
        const first = this.proved ? null : this.s!.ref?.a;
        if (first && first !== this.tried) this.prove(gl, first);
        this.draw(gl, matrixOf(o));
        // One a frame, so the scan that comes next is never sent in the frame that shows it.
        const s = this.next.find((x) => !this.tex.has(x));
        if (s) {
          gl.activeTexture(gl.TEXTURE0);
          this.texture(gl, s);
        }
      });
    } catch (e) {
      this.broken = true;
      console.error(`${this.id}: switched off after a drawing error`, e);
      this.fault(gl, `drawing stopped: ${e instanceof Error ? e.message : e}`);
    }
  }

  private draw(gl: WebGL2RenderingContext, m: ArrayLike<number>) {
    const s = this.s!;
    if (s.alpha < 0.01) return;
    gl.useProgram(this.p);
    gl.uniform3f(this.u.u_disc, 0, 0, 0);
    gl.uniform2f(this.u.u_rain, 1, 11);
    gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
    const W = gl.drawingBufferWidth;
    const H = gl.drawingBufferHeight;
    const v = s.vel ? s.vel01 : 0;
    // The line's x at the bottom and the top of the picture (it leans).
    const lean = s.slant * W;
    const at = (1 - v) * (W + Math.abs(lean)) - Math.abs(lean) / 2;
    const clip = (side: number) => [side, at - lean / 2, at + lean / 2, H];
    const on = { m, motion: s.motion, alpha: s.alpha };
    const wind = { ...on, alpha: s.velAlpha };
    const all = [0, 0, 0, H];
    if (s.ring && s.vel) {
      if (s.ref)
        this.pair(gl, { ...on, ring: s.ring, side: -1 }, s.ref, 0, all, null);
      this.pair(gl, { ...wind, ring: s.ring, side: 1 }, s.vel, 1, all, s.ref);
      return;
    }
    if (s.ref && v < 0.999)
      this.pair(gl, on, s.ref, 0, clip(v > 0.001 ? -1 : 0), null);
    if (s.vel && v > 0.001)
      this.pair(gl, wind, s.vel, 1, clip(v < 0.999 ? 1 : 0), s.ref);
  }

  /** A square of the picture (its middle and half sides) showing the ground round (e, n) km from a radar. */
  private square(
    gl: WebGL2RenderingContext,
    x: number,
    y: number,
    rx: number,
    ry: number,
    e: number,
    n: number,
    km: number,
  ) {
    if (!this.quad) {
      const vao = gl.createVertexArray()!;
      const buf = gl.createBuffer()!;
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, 64, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8);
      gl.bindVertexArray(null);
      this.quad = { vao, buf };
    }
    const v: number[] = [];
    for (const [i, j] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ])
      v.push(x + i * rx, y + j * ry, e + i * km, n + j * km);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad.buf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Float32Array(v));
    gl.bindVertexArray(this.quad.vao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  private drawScope(gl: WebGL2RenderingContext, s: Scope) {
    if (s.alpha < 0.01) return;
    const W = gl.drawingBufferWidth;
    const H = gl.drawingBufferHeight;
    const r = s.r * W;
    gl.useProgram(this.p);
    gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
    gl.uniform3f(this.u.u_disc, s.x * W, (1 - s.y) * H, r);
    gl.uniform2f(this.u.u_rain, -2, 10);
    /** The scope's square on the picture, and the ground under it in km from a radar. */
    const face = (scan: L3Scan) => {
      const c = polar(scan, s.at[0], s.at[1]);
      const a = (c.az * Math.PI) / 180;
      this.square(
        gl,
        s.x * 2 - 1,
        1 - s.y * 2,
        s.r * 2,
        (r / H) * 2,
        (Math.sin(a) * c.range) / 1000,
        (Math.cos(a) * c.range) / 1000,
        s.km,
      );
    };
    gl.uniformMatrix4fv(this.u.u_m, false, SAME);
    gl.uniform1i(this.u.u_kind, 2);
    gl.uniform1f(this.u.u_alpha, 0.94 * s.alpha);
    this.blank(gl);
    face(s.pair.a);
    this.pair(
      gl,
      { m: SAME, motion: s.motion, alpha: s.alpha, face },
      s.pair,
      s.kind === "vel" ? 1 : 0,
      [0, 0, 0, H],
      s.mask,
    );
  }

  /** Something bound to every sampler, for a draw that reads none of them. */
  private blank(gl: WebGL2RenderingContext) {
    ["u_a", "u_b", "u_ma", "u_mb", "u_lut"].forEach((n, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, i === 4 ? this.lut : this.none);
      gl.uniform1i(this.u[n], i);
    });
  }

  private pair(
    gl: WebGL2RenderingContext,
    on: On,
    q: Pair,
    kind: 0 | 1,
    clip: number[],
    mask: Pair | null,
  ) {
    const same = q.a.site === q.b.site;
    // One radar handing over to the next: each is drawn on its own ground, one fading into the other.
    if (!same && q.k > 0 && q.k < 1) {
      this.one(gl, on, { a: q.a, b: q.a, k: 0 }, kind, clip, mask, 1 - q.k, q);
      this.one(gl, on, { a: q.b, b: q.b, k: 0 }, kind, clip, mask, q.k, q);
    } else this.one(gl, on, q, kind, clip, mask, 1, q);
  }

  private one(
    gl: WebGL2RenderingContext,
    on: On,
    q: Pair,
    kind: 0 | 1,
    clip: number[],
    mask: Pair | null,
    weight: number,
    whole: Pair,
  ) {
    const u = this.u;
    const { a, b, k } = q;
    const now = whole.a.time + (whole.b.time - whole.a.time) * whole.k;
    const km = (scan: L3Scan) => {
      // A gap of an hour or more is a new storm, not the same one an hour on.
      const dt = Math.max(-2400, Math.min(2400, now - scan.time));
      return on.motion
        ? [(on.motion.e * dt) / 1000, (on.motion.n * dt) / 1000]
        : [0, 0];
    };
    if (!on.face)
      gl.uniformMatrix4fv(u.u_m, false, from(on.m, mercX(a.lon), mercY(a.lat)));
    const bind = (unit: number, name: string, scan: L3Scan | null) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, scan ? this.texture(gl, scan) : this.none);
      gl.uniform1i(u[name], unit);
    };
    const geom = (g: string, c: string, scan: L3Scan) => {
      gl.uniform4f(
        u[g],
        scan.first / 1000,
        scan.spacing / 1000,
        scan.gates,
        scan.rows,
      );
      gl.uniform2f(u[c], scan.lo, scan.step);
    };
    // Velocity's mask is only good from the same radar.
    const mk =
      kind === 1 && mask && mask.a.site === a.site && mask.b.site === a.site
        ? mask
        : null;
    bind(0, "u_a", a);
    bind(1, "u_b", b);
    bind(2, "u_ma", mk?.a ?? null);
    bind(3, "u_mb", mk?.b ?? null);
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, this.lut);
    gl.uniform1i(u.u_lut, 4);
    geom("u_ga", "u_ca", a);
    geom("u_gb", "u_cb", b);
    if (mk) {
      geom("u_gma", "u_cma", mk.a);
      geom("u_gmb", "u_cmb", mk.b);
      gl.uniform4f(
        u.u_mshift,
        ...(km(mk.a) as [number, number]),
        ...(km(mk.b) as [number, number]),
      );
    }
    gl.uniform1f(u.u_mask, mk ? 1 : 0);
    gl.uniform4f(
      u.u_shift,
      ...(km(a) as [number, number]),
      ...(km(b) as [number, number]),
    );
    gl.uniform2f(u.u_k, k, mk ? mk.k : 0);
    gl.uniform2f(u.u_motion, on.motion?.e ?? 0, on.motion?.n ?? 0);
    const r = kind ? VEL : REF;
    gl.uniform2f(u.u_scale, r[0], 1 / (r[1] - r[0]));
    if (on.ring) {
      const c = polar(a, on.ring.at[0], on.ring.at[1]);
      const z = (c.az * Math.PI) / 180;
      const r = c.range / 1000;
      gl.uniform4f(
        u.u_ring,
        Math.sin(z) * r,
        Math.cos(z) * r,
        on.ring.km,
        on.side!,
      );
    } else gl.uniform4f(u.u_ring, 0, 0, 0, 0);
    gl.uniform1f(u.u_alpha, on.alpha * weight);
    gl.uniform1i(u.u_kind, kind);
    gl.uniform4f(u.u_clip, clip[0], clip[1], clip[2], clip[3]);
    const reach = (a.first + a.spacing * a.gates) / 1000;
    gl.uniform2f(u.u_reach, reach * 0.9, Math.min(303, reach));
    if (on.face) return on.face(a);
    gl.bindVertexArray(this.meshOf(gl, a).vao);
    gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
  }
}
