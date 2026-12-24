import { rampAt, type Stop } from "@/features/replay/radar/level2/palettes";
import type { Flow } from "@/lib/targetfilm/flow";
import { TILE, type Region } from "@/lib/targetfilm/sky";
import {
  borrowed,
  from,
  matrixOf,
  program,
  type GlMap,
} from "@/features/chasefilm/gl";
import type { Pair, Sheet } from "./reel";

/**
 * The day's radar on the ground (ZW5). Two archived pictures are slid along the storms' own way
 * into one, smoothed, and lit like relief so the cores stand up out of the rain. The sliding is
 * done once per frame off screen at the radar's own size; the map only draws the result.
 */
export type RadarShow = {
  pair: Pair;
  alpha: number;
  /** The sharp picture laid over the storm in a close-up, and how much of it shows. */
  patch: { sheet: Sheet; alpha: number } | null;
};

/* Off screen: the two pictures into one, with its slope (for the light). */
const SLIDE_V = `#version 300 es
precision highp float;
layout(location=0) in vec2 a;
out vec2 v;
void main() { v = a; gl_Position = vec4(a * 2.0 - 1.0, 0.0, 1.0); }`;
const SLIDE_F = `#version 300 es
precision highp float;
uniform sampler2D u_a, u_b, u_flow;
uniform vec2 u_px;      // one pixel of the picture
uniform float u_k;      // from the first to the second
uniform bool u_moves;
in vec2 v;
out vec4 o;
vec4 four(sampler2D t, vec2 p) {
  vec2 h = u_px * 0.75;
  return vec4(textureLod(t, p + vec2(-h.x, -h.y), 0.0).r, textureLod(t, p + vec2(h.x, -h.y), 0.0).r,
              textureLod(t, p + vec2(-h.x, h.y), 0.0).r, textureLod(t, p + h, 0.0).r);
}
void main() {
  vec2 f = u_moves ? textureLod(u_flow, v, 0.0).rg : vec2(0.0);
  vec4 q = mix(four(u_a, v - f * u_k), four(u_b, v + f * (1.0 - u_k)), u_k);
  float x = dot(q, vec4(0.25)) * 255.0;
  vec2 g = vec2(q.y + q.w - q.x - q.z, q.z + q.w - q.x - q.y) * 2.4;
  // The value in two bytes, so the light on it shows no steps.
  o = vec4(floor(x) / 255.0, fract(x), clamp(g * 0.5 + 0.5, 0.0, 1.0));
}`;

const VERT = `#version 300 es
precision highp float;
layout(location=0) in vec2 a;
uniform mat4 u_m;
uniform vec2 u_size;
out vec2 v;
void main() { v = a; gl_Position = u_m * vec4(a * u_size, 0.0, 1.0); }`;
const FRAG = `#version 300 es
precision highp float;
uniform sampler2D u_t, u_lut;
uniform vec2 u_n;       // the picture's size
uniform float u_alpha, u_edge;
uniform vec4 u_cut;     // where the sharp one lies in this one (x, y, w, h)
uniform float u_cutA;
in vec2 v;
out vec4 o;
float feather(vec2 p, float e) {
  vec2 q = smoothstep(vec2(0.0), vec2(e), p) * smoothstep(vec2(0.0), vec2(e), 1.0 - p);
  return q.x * q.y;
}
// A smooth curve through the pixels (cubic), in four looks.
vec4 soft(vec2 p) {
  vec2 x = p * u_n - 0.5, i = floor(x), f = x - i;
  vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0;
  vec2 w1 = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0;
  vec2 w3 = f * f * f / 6.0;
  vec2 w2 = 1.0 - w0 - w1 - w3;
  vec2 a = w0 + w1, b = w2 + w3;
  vec2 h0 = (i - 0.5 + w1 / a) / u_n, h1 = (i + 1.5 + w3 / b) / u_n;
  return a.y * (a.x * textureLod(u_t, h0, 0.0) + b.x * textureLod(u_t, vec2(h1.x, h0.y), 0.0))
       + b.y * (a.x * textureLod(u_t, vec2(h0.x, h1.y), 0.0) + b.x * textureLod(u_t, h1, 0.0));
}
void main() {
  vec2 quick = textureLod(u_t, v, 0.0).rg;
  vec4 s = soft(v);
  float x = s.r * 255.0 + s.g;
  if (max(x, quick.r * 255.0) < 40.0) discard;
  vec4 c = textureLod(u_lut, vec2((x + 0.5) / 256.0, 0.5), 0.0);
  vec2 g = (s.ba * 2.0 - 1.0);
  // Low light from the northwest: the cores stand up, and catch it on their shoulders.
  vec3 n = normalize(vec3(-g * 1.9, 1.0));
  vec3 L = normalize(vec3(-0.62, -0.66, 0.62));
  float lit = dot(n, L);
  float shine = pow(max(0.0, dot(n, normalize(L + vec3(0.0, 0.0, 1.0)))), 26.0) * smoothstep(120.0, 178.0, x);
  vec3 col = c.rgb * (0.42 + 0.94 * max(0.0, lit)) + vec3(1.0, 0.97, 0.9) * shine * 0.16;
  float A = c.a * u_alpha * feather(v, u_edge);
  if (u_cutA > 0.0) {
    vec2 q = (v - u_cut.xy) / u_cut.zw;
    if (q.x > 0.0 && q.y > 0.0 && q.x < 1.0 && q.y < 1.0) A *= 1.0 - u_cutA * feather(q, 0.12);
  }
  if (A < 0.004) discard;
  o = vec4(min(vec3(1.0), col) * A, A);
}`;

type Shot = { tex: WebGLTexture; fb: WebGLFramebuffer; w: number; h: number };

export class DayRadar {
  readonly id: string;
  readonly type = "custom" as const;
  readonly renderingMode = "2d" as const;
  private s: RadarShow | null = null;
  private map: GlMap | null = null;
  private slide: WebGLProgram | null = null;
  private p: WebGLProgram | null = null;
  private us: Record<string, WebGLUniformLocation | null> = {};
  private u: Record<string, WebGLUniformLocation | null> = {};
  private vao: WebGLVertexArrayObject | null = null;
  private quad: WebGLBuffer | null = null;
  private lut: WebGLTexture | null = null;
  /** Pictures on the graphics card, oldest use first. */
  private tex = new Map<string, WebGLTexture>();
  private flowTex: WebGLTexture | null = null;
  private flowOn: Flow | null = null;
  private main: Shot | null = null;
  private side: Shot | null = null;
  private sideKey = "";
  private broken = false;

  constructor(
    id: string,
    private stops: readonly Stop[],
    private fault: (why: string) => void = () => {},
  ) {
    this.id = id;
  }

  set(s: RadarShow | null) {
    this.s = s;
  }

  onAdd(map: GlMap, gl: WebGL2RenderingContext) {
    this.map = map;
    this.broken = false;
    this.tex.clear();
    this.flowOn = null;
    this.main = this.side = null;
    this.sideKey = "";
    this.slide = program(gl, `${this.id}-slide`, SLIDE_V, SLIDE_F);
    this.p = program(gl, this.id, VERT, FRAG);
    if (!this.slide || !this.p) {
      this.broken = true;
      this.fault("the chip refuses its drawing code");
      return;
    }
    for (const [p, u] of [
      [this.slide, this.us],
      [this.p, this.u],
    ] as const) {
      const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
      for (let i = 0; i < n; i++) {
        const a = gl.getActiveUniform(p, i)!;
        u[a.name] = gl.getUniformLocation(p, a.name);
      }
    }
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    this.quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]),
      gl.STATIC_DRAW,
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    const px = new Uint8Array(256 * 4);
    for (let i = 0; i < 256; i++) {
      const c = rampAt(this.stops, -32 + i / 2);
      px.set([c.r, c.g, c.b, Math.round(c.a * 255)], i * 4);
    }
    this.lut = this.make(gl, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, 256, 1, px);
  }

  onRemove(_m: GlMap, gl: WebGL2RenderingContext) {
    for (const p of [this.slide, this.p]) if (p) gl.deleteProgram(p);
    if (this.vao) gl.deleteVertexArray(this.vao);
    if (this.quad) gl.deleteBuffer(this.quad);
    for (const t of [this.lut, this.flowTex, ...this.tex.values()])
      if (t) gl.deleteTexture(t);
    for (const s of [this.main, this.side])
      if (s) {
        gl.deleteTexture(s.tex);
        gl.deleteFramebuffer(s.fb);
      }
    this.tex.clear();
    this.main = this.side = null;
    this.slide = this.p = this.lut = this.flowTex = null;
  }

  /** A texture with plain upload settings (the map leaves its own on). */
  private make(
    gl: WebGL2RenderingContext,
    inside: number,
    format: number,
    type: number,
    w: number,
    h: number,
    px: ArrayBufferView | null,
  ) {
    const flip = gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL) as boolean;
    const pre = gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL) as boolean;
    const al = gl.getParameter(gl.UNPACK_ALIGNMENT) as number;
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, inside, w, h, 0, format, type, px);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flip);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, pre);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, al);
    return t;
  }

  private sheet(gl: WebGL2RenderingContext, s: Sheet): WebGLTexture {
    let t = this.tex.get(s.key);
    if (t) this.tex.delete(s.key);
    else {
      const w = s.region.nx * TILE;
      const h = s.region.ny * TILE;
      t = this.make(gl, gl.R8, gl.RED, gl.UNSIGNED_BYTE, w, h, s.data);
      while (this.tex.size > 4) {
        const [k, old] = this.tex.entries().next().value!;
        gl.deleteTexture(old);
        this.tex.delete(k);
      }
    }
    this.tex.set(s.key, t);
    return t;
  }

  private shot(gl: WebGL2RenderingContext, was: Shot | null, r: Region): Shot {
    const w = r.nx * TILE;
    const h = r.ny * TILE;
    if (was && was.w === w && was.h === h) return was;
    if (was) {
      gl.deleteTexture(was.tex);
      gl.deleteFramebuffer(was.fb);
    }
    const tex = this.make(gl, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, w, h, null);
    const fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      tex,
      0,
    );
    return { tex, fb, w, h };
  }

  /** Which part of the pictures the map shows (in their own pixels), with some to spare. */
  private seen(r: Region): [number, number, number, number] | null {
    const W = r.nx * TILE;
    const H = r.ny * TILE;
    const b = (
      this.map as unknown as {
        getBounds?: () => {
          getWest(): number;
          getEast(): number;
          getNorth(): number;
          getSouth(): number;
        };
      }
    ).getBounds?.();
    if (!b) return [0, 0, W, H];
    const n = 2 ** r.z;
    const x = (lon: number) => (((lon + 180) / 360) * n - r.x) * TILE;
    const y = (lat: number) => {
      const s = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180);
      return (
        ((0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n - r.y) * TILE
      );
    };
    const x0 = Math.max(0, Math.floor(x(b.getWest())) - 8);
    const x1 = Math.min(W, Math.ceil(x(b.getEast())) + 8);
    const y0 = Math.max(0, Math.floor(y(b.getNorth())) - 8);
    const y1 = Math.min(H, Math.ceil(y(b.getSouth())) + 8);
    return x1 > x0 && y1 > y0 ? [x0, y0, x1 - x0, y1 - y0] : null;
  }

  private slideInto(
    gl: WebGL2RenderingContext,
    to: Shot,
    pair: Pair,
    cut: [number, number, number, number] | null,
  ) {
    const u = this.us;
    const a = this.sheet(gl, pair.a);
    const b = pair.b === pair.a ? a : this.sheet(gl, pair.b);
    const moves = !!pair.flow && pair.k > 0;
    if (moves && this.flowOn !== pair.flow) {
      if (this.flowTex) gl.deleteTexture(this.flowTex);
      const f = pair.flow!;
      this.flowTex = this.make(gl, gl.RG16F, gl.RG, gl.FLOAT, f.w, f.h, f.d);
      this.flowOn = f;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, to.fb);
    gl.viewport(0, 0, to.w, to.h);
    gl.disable(gl.BLEND);
    if (cut) {
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(...cut);
    } else gl.disable(gl.SCISSOR_TEST);
    gl.useProgram(this.slide);
    [a, b, moves ? this.flowTex : a].forEach((t, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
    });
    gl.uniform1i(u.u_a, 0);
    gl.uniform1i(u.u_b, 1);
    gl.uniform1i(u.u_flow, 2);
    gl.uniform2f(u.u_px, 1 / to.w, 1 / to.h);
    gl.uniform1f(u.u_k, pair.k);
    gl.uniform1i(u.u_moves, moves ? 1 : 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.enable(gl.BLEND);
  }

  prerender(gl: WebGL2RenderingContext) {
    const s = this.s;
    if (this.broken || !this.slide || !s || s.alpha < 0.01) return;
    const was = gl.getParameter(gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer;
    const port = gl.getParameter(gl.VIEWPORT) as Int32Array;
    const cut = gl.isEnabled(gl.SCISSOR_TEST);
    const box = gl.getParameter(gl.SCISSOR_BOX) as Int32Array;
    try {
      borrowed(gl, () => {
        gl.bindVertexArray(this.vao);
        const r = s.pair.a.region;
        const seen = this.seen(r);
        this.main = this.shot(gl, this.main, r);
        if (seen) this.slideInto(gl, this.main, s.pair, seen);
        const p = s.patch;
        if (p && this.sideKey !== p.sheet.key) {
          this.side = this.shot(gl, this.side, p.sheet.region);
          this.slideInto(
            gl,
            this.side,
            { a: p.sheet, b: p.sheet, k: 0, flow: null },
            null,
          );
          this.sideKey = p.sheet.key;
        }
      });
    } catch (e) {
      this.broken = true;
      console.error(`${this.id}: switched off after a drawing error`, e);
      this.fault("a drawing error");
    } finally {
      gl.bindFramebuffer(gl.FRAMEBUFFER, was);
      gl.viewport(port[0], port[1], port[2], port[3]);
      gl.scissor(box[0], box[1], box[2], box[3]);
      if (cut) gl.enable(gl.SCISSOR_TEST);
      else gl.disable(gl.SCISSOR_TEST);
    }
  }

  render(gl: WebGL2RenderingContext, o: unknown) {
    const s = this.s;
    if (this.broken || !this.p || !s || !this.main || s.alpha < 0.01) return;
    try {
      borrowed(gl, () => {
        const u = this.u;
        gl.useProgram(this.p);
        gl.bindVertexArray(this.vao);
        gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, this.lut);
        gl.uniform1i(u.u_lut, 1);
        gl.uniform1i(u.u_t, 0);
        gl.activeTexture(gl.TEXTURE0);
        const lay = (shot: Shot, r: Region, alpha: number, edge: number) => {
          const n = 2 ** r.z;
          gl.bindTexture(gl.TEXTURE_2D, shot.tex);
          gl.uniformMatrix4fv(
            u.u_m,
            false,
            from(matrixOf(o), r.x / n, r.y / n),
          );
          gl.uniform2f(u.u_size, r.nx / n, r.ny / n);
          gl.uniform2f(u.u_n, shot.w, shot.h);
          gl.uniform1f(u.u_alpha, alpha);
          gl.uniform1f(u.u_edge, edge);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        };
        const r = s.pair.a.region;
        const p = s.patch;
        const sharp = p && this.side && p.alpha > 0.003 ? p : null;
        if (sharp) {
          const q = sharp.sheet.region;
          const k = 2 ** (r.z - q.z);
          gl.uniform4f(
            u.u_cut,
            (q.x * k - r.x) / r.nx,
            (q.y * k - r.y) / r.ny,
            (q.nx * k) / r.nx,
            (q.ny * k) / r.ny,
          );
        }
        gl.uniform1f(u.u_cutA, sharp ? sharp.alpha : 0);
        lay(this.main!, r, s.alpha, 0.05);
        if (sharp) {
          gl.uniform1f(u.u_cutA, 0);
          lay(this.side!, sharp.sheet.region, s.alpha * sharp.alpha, 0.12);
        }
      });
    } catch (e) {
      this.broken = true;
      console.error(`${this.id}: switched off after a drawing error`, e);
      this.fault("a drawing error");
    }
  }
}
