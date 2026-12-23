import type { Stop } from "@/features/replay/radar/level2/palettes";
import { rampAt } from "@/features/replay/radar/level2/palettes";
import type { L3Scan } from "@/lib/chasefilm/level3";
import type { Light } from "@/lib/chasefilm/light";
import type { Motion } from "@/lib/chasefilm/picks";
import { mercX, mercY } from "@/lib/chasefilm/camera";
import { smooth } from "@/lib/chasefilm/story";
import { matrixOf, program, type GlMap } from "./gl";
import { buildPuffs, PUFF } from "./puffs";
import type { Pair } from "./RadarFilm";
import { FIELD, LAY, MARCH, QUAD, SHAPE } from "./stormShaders";

/**
 * The storms of a chase film in 3D (W16), over the sky of that minute. How high each one stands
 * is the radar's own measurement (echo tops), what falls out of it is the lowest scan, and the
 * light comes from where the sun was. Only the billows on the clouds are drawn by hand.
 *
 * Everything is worked out at a small size off the screen and laid over the map once, so the
 * cost stays the same whatever the picture's size.
 */
export type StormShow = {
  top: Pair | null;
  ref: Pair | null;
  motion: Motion | null;
  /** Latitude and longitude in the middle of the ground worked on, and km from there to its edge. */
  at: [number, number];
  half: number;
  light: Light;
  /** Degrees: clockwise from north, above the horizon. */
  sun: { az: number; alt: number };
  /** Where the light on the storms comes from after dark. */
  moon: { az: number; alt: number };
  /** 0 (gone) to 1. */
  solid: number;
  /** How much the radar's colors show through the towers, 0 to 1. */
  core: number;
  /** Heights are drawn this many times taller. */
  tall: number;
  /** How far the billows have moved with the storms (km), and how much they have changed. */
  drift: [number, number];
  boil: number;
  haze: number;
  /** Ground kept clear so the car, and the wind under the storm, are never hidden. */
  car: { at: [number, number]; km: number; k: number } | null;
  /** Storms stand only from `km` past the car (looking along `az`), rising to full over `ramp`. */
  cut: { az: number; km: number; ramp: number; k: number };
  /** How high their flat undersides are (km). */
  base: number;
  lens: { at: [number, number]; km: number; k: number } | null;
  /** The storm picture's strength over the map, and the title's behind it. */
  alpha: number;
  title: number;
};

type Prog = { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null> };
const WORLD_KM = 40075.016686;
const D = Math.PI / 180;
/** The way to a light in the sky, east, north and up. */
const toward = (az: number, alt: number) => [
  Math.sin(az * D) * Math.cos(alt * D),
  Math.cos(az * D) * Math.cos(alt * D),
  Math.sin(alt * D),
];

/** The usual 4x4 inverse, in doubles. */
function invert(m: ArrayLike<number>): Float64Array | null {
  const s = new Float64Array(6);
  const c = new Float64Array(6);
  const g = (r: number, k: number) => m[k * 4 + r];
  s[0] = g(0, 0) * g(1, 1) - g(1, 0) * g(0, 1);
  s[1] = g(0, 0) * g(1, 2) - g(1, 0) * g(0, 2);
  s[2] = g(0, 0) * g(1, 3) - g(1, 0) * g(0, 3);
  s[3] = g(0, 1) * g(1, 2) - g(1, 1) * g(0, 2);
  s[4] = g(0, 1) * g(1, 3) - g(1, 1) * g(0, 3);
  s[5] = g(0, 2) * g(1, 3) - g(1, 2) * g(0, 3);
  c[5] = g(2, 2) * g(3, 3) - g(3, 2) * g(2, 3);
  c[4] = g(2, 1) * g(3, 3) - g(3, 1) * g(2, 3);
  c[3] = g(2, 1) * g(3, 2) - g(3, 1) * g(2, 2);
  c[2] = g(2, 0) * g(3, 3) - g(3, 0) * g(2, 3);
  c[1] = g(2, 0) * g(3, 2) - g(3, 0) * g(2, 2);
  c[0] = g(2, 0) * g(3, 1) - g(3, 0) * g(2, 1);
  const det =
    s[0] * c[5] -
    s[1] * c[4] +
    s[2] * c[3] +
    s[3] * c[2] -
    s[4] * c[1] +
    s[5] * c[0];
  if (!det || !Number.isFinite(det)) return null;
  const o = new Float64Array(16);
  const set = (r: number, k: number, v: number) => {
    o[k * 4 + r] = v / det;
  };
  set(0, 0, g(1, 1) * c[5] - g(1, 2) * c[4] + g(1, 3) * c[3]);
  set(0, 1, -g(0, 1) * c[5] + g(0, 2) * c[4] - g(0, 3) * c[3]);
  set(0, 2, g(3, 1) * s[5] - g(3, 2) * s[4] + g(3, 3) * s[3]);
  set(0, 3, -g(2, 1) * s[5] + g(2, 2) * s[4] - g(2, 3) * s[3]);
  set(1, 0, -g(1, 0) * c[5] + g(1, 2) * c[2] - g(1, 3) * c[1]);
  set(1, 1, g(0, 0) * c[5] - g(0, 2) * c[2] + g(0, 3) * c[1]);
  set(1, 2, -g(3, 0) * s[5] + g(3, 2) * s[2] - g(3, 3) * s[1]);
  set(1, 3, g(2, 0) * s[5] - g(2, 2) * s[2] + g(2, 3) * s[1]);
  set(2, 0, g(1, 0) * c[4] - g(1, 1) * c[2] + g(1, 3) * c[0]);
  set(2, 1, -g(0, 0) * c[4] + g(0, 1) * c[2] - g(0, 3) * c[0]);
  set(2, 2, g(3, 0) * s[4] - g(3, 1) * s[2] + g(3, 3) * s[0]);
  set(2, 3, -g(2, 0) * s[4] + g(2, 1) * s[2] - g(2, 3) * s[0]);
  set(3, 0, -g(1, 0) * c[3] + g(1, 1) * c[1] - g(1, 2) * c[0]);
  set(3, 1, g(0, 0) * c[3] - g(0, 1) * c[1] + g(0, 2) * c[0]);
  set(3, 2, -g(3, 0) * s[3] + g(3, 1) * s[1] - g(3, 2) * s[0]);
  set(3, 3, g(2, 0) * s[3] - g(2, 1) * s[1] + g(2, 2) * s[0]);
  return o;
}

export class StormFilm {
  readonly id: string;
  readonly type = "custom" as const;
  readonly renderingMode = "2d" as const;
  /** It could not be drawn on this device: the film goes on without it. */
  broken = false;
  private s: StormShow | null = null;
  private words: { img: HTMLCanvasElement | null; fresh: boolean } = {
    img: null,
    fresh: false,
  };
  private field: Prog | null = null;
  private shape: Prog | null = null;
  private march: Prog | null = null;
  private lay: Prog | null = null;
  private quad: WebGLVertexArrayObject | null = null;
  private buf: WebGLBuffer | null = null;
  private puff: WebGLTexture | null = null;
  private lut: WebGLTexture | null = null;
  private none: WebGLTexture | null = null;
  private title: WebGLTexture | null = null;
  private tex = new Map<L3Scan, WebGLTexture>();
  private a: { t: WebGLTexture; f: WebGLFramebuffer } | null = null;
  private b: { t: WebGLTexture; f: WebGLFramebuffer } | null = null;
  private pic: {
    c: WebGLTexture;
    t: WebGLTexture;
    f: WebGLFramebuffer;
    w: number;
    h: number;
  } | null = null;
  private drawn = false;
  /** The map's matrix as of the last frame, for putting words on things in the air. */
  matrix: Float64Array | null = null;
  /** How much of its height a storm at a place is drawn with (the cut above), 0 to 1. */
  stands: (lat: number, lon: number) => number = () => 1;
  /** A fixed place on the ground the billows are drawn from, so they never slide with the camera. */
  private from: [number, number, number] | null = null;
  /** 1 full quality; less while a phone can't keep up. */
  private ease = 1;
  private was = 0;
  private slow = 0;
  private quick = 0;

  constructor(
    id: string,
    private stops: readonly Stop[],
    /** Pixels worked out a frame, looks along each, and the ground square's side. */
    private budget: { px: number; steps: number; side: number },
  ) {
    this.id = id;
  }

  set(s: StormShow | null) {
    this.s = s;
  }
  /** What is written on the sky (drawn at the picture's size). */
  write(img: HTMLCanvasElement | null) {
    this.words = { img, fresh: true };
  }

  onAdd(_map: GlMap, gl: WebGL2RenderingContext) {
    this.broken = false;
    this.tex.clear();
    this.a = this.b = this.pic = null;
    this.title = null;
    this.words.fresh = true;
    const make = (name: string, frag: string): Prog | null => {
      const p = program(gl, `${this.id} ${name}`, QUAD, frag);
      if (!p) return null;
      const u: Prog["u"] = {};
      const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
      for (let i = 0; i < n; i++) {
        const a = gl.getActiveUniform(p, i)!;
        u[a.name] = gl.getUniformLocation(p, a.name);
      }
      return { p, u };
    };
    this.field = make("field", FIELD);
    this.shape = make("shape", SHAPE);
    this.march = make("march", MARCH);
    this.lay = make("lay", LAY);
    if (!this.field || !this.shape || !this.march || !this.lay) {
      this.broken = true;
      return;
    }
    this.quad = gl.createVertexArray();
    this.buf = gl.createBuffer();
    gl.bindVertexArray(this.quad);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW,
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    this.plain(gl, () => {
      this.puff = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_3D, this.puff);
      gl.texImage3D(
        gl.TEXTURE_3D,
        0,
        gl.RGBA8,
        PUFF,
        PUFF,
        PUFF,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        buildPuffs(),
      );
      gl.generateMipmap(gl.TEXTURE_3D);
      gl.texParameteri(
        gl.TEXTURE_3D,
        gl.TEXTURE_MIN_FILTER,
        gl.LINEAR_MIPMAP_LINEAR,
      );
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R])
        gl.texParameteri(gl.TEXTURE_3D, w, gl.REPEAT);
      const N = 256;
      const px = new Uint8Array(N * 4);
      for (let i = 0; i < N; i++) {
        const c = rampAt(this.stops, -10 + ((i + 0.5) / N) * 90);
        px.set([c.r, c.g, c.b, 255], i * 4);
      }
      this.lut = this.flat(gl, N, 1, gl.RGBA8, gl.RGBA, px, gl.LINEAR);
      this.none = this.flat(
        gl,
        1,
        1,
        gl.R8,
        gl.RED,
        new Uint8Array(1),
        gl.NEAREST,
      );
    });
  }

  private flat(
    gl: WebGL2RenderingContext,
    w: number,
    h: number,
    inside: number,
    format: number,
    px: Uint8Array | null,
    filter: number,
  ) {
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      inside,
      w,
      h,
      0,
      format,
      gl.UNSIGNED_BYTE,
      px,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  /** The map leaves its own upload settings on: plain ones for ours, then its back. */
  private plain(gl: WebGL2RenderingContext, f: () => void) {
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
    this.tex.clear();
    for (const t of [this.puff, this.lut, this.none, this.title])
      if (t) gl.deleteTexture(t);
    this.puff = this.lut = this.none = this.title = null;
    this.drop(gl);
    for (const x of [this.a, this.b])
      if (x) {
        gl.deleteTexture(x.t);
        gl.deleteFramebuffer(x.f);
      }
    this.a = this.b = null;
    if (this.quad) gl.deleteVertexArray(this.quad);
    if (this.buf) gl.deleteBuffer(this.buf);
    for (const p of [this.field, this.shape, this.march, this.lay])
      if (p) gl.deleteProgram(p.p);
    this.field = this.shape = this.march = this.lay = null;
    this.quad = this.buf = null;
    this.matrix = null;
  }
  private drop(gl: WebGL2RenderingContext) {
    if (!this.pic) return;
    gl.deleteTexture(this.pic.c);
    gl.deleteTexture(this.pic.t);
    gl.deleteFramebuffer(this.pic.f);
    this.pic = null;
  }

  private scan(gl: WebGL2RenderingContext, s: L3Scan) {
    const hit = this.tex.get(s);
    if (hit) {
      this.tex.delete(s);
      this.tex.set(s, hit);
      return hit;
    }
    if (this.tex.size >= 10) {
      const [old, t] = this.tex.entries().next().value!;
      gl.deleteTexture(t);
      this.tex.delete(old);
    }
    let t: WebGLTexture;
    this.plain(gl, () => {
      t = this.flat(gl, s.gates, s.rows, gl.R8, gl.RED, s.data, gl.NEAREST);
    });
    this.tex.set(s, t!);
    return t!;
  }

  /** How much of the picture's budget this device gets now: less while frames come late. */
  private pace() {
    const now = performance.now();
    const gap = now - this.was;
    this.was = now;
    if (window.__sswxClock?.running()) return 1;
    if (gap > 400) return this.ease;
    if (gap > 44) {
      this.quick = 0;
      if (++this.slow > 14) {
        this.ease = Math.max(0.3, this.ease * 0.72);
        this.slow = 0;
      }
    } else {
      this.slow = Math.max(0, this.slow - 1);
      if (gap < 22 && this.ease < 1 && ++this.quick > 240) {
        this.ease = Math.min(1, this.ease * 1.2);
        this.quick = 0;
      }
    }
    return this.ease;
  }

  /** Works the picture out off the screen, before the map draws. */
  prerender(gl: WebGL2RenderingContext, o: unknown) {
    this.drawn = false;
    const s = this.s;
    const m = matrixOf(o);
    this.matrix = Float64Array.from(m);
    if (this.broken || !this.march || !s || s.alpha < 0.01) return;
    const fbo = gl.getParameter(gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer;
    const vp = gl.getParameter(gl.VIEWPORT) as Int32Array;
    const on = [
      gl.BLEND,
      gl.DEPTH_TEST,
      gl.STENCIL_TEST,
      gl.CULL_FACE,
      gl.SCISSOR_TEST,
    ].filter((x) => gl.isEnabled(x));
    for (const x of on) gl.disable(x);
    gl.colorMask(true, true, true, true);
    try {
      this.work(gl, m, s);
      this.drawn = true;
    } catch (e) {
      this.broken = true;
      console.error(`${this.id}: switched off after a drawing error`, e);
    } finally {
      gl.bindVertexArray(null);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.viewport(vp[0], vp[1], vp[2], vp[3]);
      for (const x of on) gl.enable(x);
    }
  }

  private bind(
    gl: WebGL2RenderingContext,
    q: Prog,
    unit: number,
    name: string,
    t: WebGLTexture | null,
    kind: number = gl.TEXTURE_2D,
  ) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(kind, t);
    gl.uniform1i(q.u[name] ?? null, unit);
  }

  private square(gl: WebGL2RenderingContext) {
    const side = this.budget.side;
    const t = this.flat(gl, side, side, gl.RGBA8, gl.RGBA, null, gl.LINEAR);
    const f = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      t,
      0,
    );
    return { t, f };
  }

  private picture(gl: WebGL2RenderingContext, w: number, h: number) {
    if (this.pic && this.pic.w === w && this.pic.h === h) return this.pic;
    this.drop(gl);
    const c = this.flat(gl, w, h, gl.RGBA8, gl.RGBA, null, gl.LINEAR);
    const t = this.flat(gl, w, h, gl.RGBA8, gl.RGBA, null, gl.LINEAR);
    const f = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    [c, t].forEach((x, i) =>
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0 + i,
        gl.TEXTURE_2D,
        x,
        0,
      ),
    );
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
      throw new Error("no picture to draw on");
    this.pic = { c, t, f, w, h };
    return this.pic;
  }

  private work(gl: WebGL2RenderingContext, m: ArrayLike<number>, s: StormShow) {
    const ox = mercX(s.at[1]);
    const oy = mercY(s.at[0]);
    const S = 1 / (WORLD_KM * Math.cos(s.at[0] * D));
    const draw = (q: Prog) => {
      gl.bindVertexArray(this.quad);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return q;
    };
    this.from ??= [ox, oy, S];
    const ground = [
      (ox - this.from[0]) / this.from[2],
      -(oy - this.from[1]) / this.from[2],
    ];
    const local = (at: [number, number]): [number, number] => [
      (mercX(at[1]) - ox) / S,
      -(mercY(at[0]) - oy) / S,
    ];
    if (!this.a) this.a = this.square(gl);
    if (!this.b) this.b = this.square(gl);
    const side = this.budget.side;
    // Toward the sun; once it is down the last light still comes in flat from there.
    const S0 = toward(s.sun.az, Math.max(-1, s.sun.alt));
    // The storms' own light goes over to the moon as it gets dark.
    const dark = s.light.moon;
    const mo = toward(s.moon.az, s.moon.alt);
    const mix = S0.map((v, n) => v * (1 - dark) + mo[n] * dark);
    const size = Math.hypot(...mix) || 1;
    const L = mix.map((v) => v / size);

    /* The scans on a square of ground. */
    let q = this.field!;
    gl.useProgram(q.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.a.f);
    gl.viewport(0, 0, side, side);
    gl.uniform1f(q.u.u_R, s.half);
    gl.uniform3f(q.u.u_o, ox, oy, S);
    const put = (
      pair: Pair | null,
      unit: number,
      [ta, tb]: [string, string],
    ) => {
      const now = pair ? pair.a.time + (pair.b.time - pair.a.time) * pair.k : 0;
      [pair?.a, pair?.b].forEach((x, i) => {
        const n = i ? tb : ta;
        this.bind(gl, q, unit + i, `u_${n}`, x ? this.scan(gl, x) : this.none);
        if (!x) return;
        const dt = Math.max(-2400, Math.min(2400, now - x.time));
        gl.uniform4f(
          q.u[`u_g${n}`],
          x.first / 1000,
          x.spacing / 1000,
          x.gates,
          x.rows,
        );
        gl.uniform2f(q.u[`u_c${n}`], x.lo, x.step);
        gl.uniform4f(
          q.u[`u_s${n}`],
          x.lat * D,
          x.lon * D,
          s.motion ? (s.motion.e * dt) / 1000 : 0,
          s.motion ? (s.motion.n * dt) / 1000 : 0,
        );
      });
    };
    put(s.top, 0, ["ta", "tb"]);
    put(s.ref, 2, ["ra", "rb"]);
    gl.uniform2f(q.u.u_k, s.top?.k ?? 0, s.ref?.k ?? 0);
    gl.uniform2f(q.u.u_on, s.top ? 1 : 0, s.ref ? 1 : 0);
    const cx = Math.sin(s.cut.az * D);
    const cy = Math.cos(s.cut.az * D);
    const me = s.car ? local(s.car.at) : [0, 0];
    const cut = [
      cx,
      cy,
      me[0] * cx + me[1] * cy + s.cut.km,
      Math.max(0.5, s.cut.ramp),
    ] as const;
    gl.uniform4f(q.u.u_cut, ...cut);
    gl.uniform3f(q.u.u_ground, ground[0], ground[1], s.cut.k);
    this.stands = (lat, lon) => {
      const [x, y] = local([lat, lon]);
      const [e, n] = [x + ground[0], y + ground[1]];
      const rag =
        Math.sin(e * 0.31 + n * 0.17) * 0.5 +
        Math.sin(e * -0.42 + n * 0.63 + 1.7) * 0.32 +
        Math.sin(e * 0.93 + n * -0.71) * 0.18;
      const past =
        (x * cx + y * cy - (me[0] * cx + me[1] * cy + s.cut.km)) /
          Math.max(0.5, s.cut.ramp) +
        rag * 0.34;
      return 1 - s.cut.k * (1 - smooth(0, 1, past));
    };
    draw(q);

    q = this.shape!;
    gl.useProgram(q.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.b.f);
    this.bind(gl, q, 0, "u_f", this.a.t);
    gl.uniform1f(q.u.u_R, s.half);
    gl.uniform1f(q.u.u_tall, s.tall);
    gl.uniform3f(q.u.u_L, L[0], L[1], L[2]);
    this.bind(gl, q, 1, "u_puff", this.puff, gl.TEXTURE_3D);
    gl.uniform3f(
      q.u.u_slide,
      ground[0] - s.drift[0],
      ground[1] - s.drift[1],
      s.boil * 0.12,
    );
    draw(q);

    /* The camera, in kilometers from the middle of that square. */
    const M = new Float64Array(16);
    for (let r = 0; r < 4; r++) {
      M[r] = m[r] * S;
      M[4 + r] = -m[4 + r] * S;
      M[8 + r] = m[8 + r] * S;
      M[12 + r] = m[r] * ox + m[4 + r] * oy + m[12 + r];
    }
    const I = invert(M);
    if (!I) throw new Error("the camera has no way back");
    const at = (x: number, y: number, z: number, w: number) => {
      const v = [0, 1, 2, 3].map(
        (r) => I[r] * x + I[4 + r] * y + I[8 + r] * z + I[12 + r] * w,
      );
      return [v[0] / v[3], v[1] / v[3], v[2] / v[3]];
    };
    const eye = at(0, 0, 1, 0);
    const far = at(0, 0, 1, 1).map((v, i) => v - eye[i]);
    const len = Math.hypot(far[0], far[1], far[2]) || 1;
    const dir = (x: number, y: number) =>
      at(x, y, 1, 1).map((v, i) => (v - eye[i]) / len);
    const d0 = dir(0, 0);
    const dx = dir(1, 0).map((v, i) => v - d0[i]);
    const dy = dir(0, 1).map((v, i) => v - d0[i]);

    const W = gl.drawingBufferWidth;
    const H = gl.drawingBufferHeight;
    const still = window.__sswxClock?.running() ? 1.15 : 1;
    const k = Math.min(
      0.75,
      Math.sqrt((this.budget.px * still * this.pace()) / (W * H)),
    );
    const pic = this.picture(
      gl,
      Math.max(64, Math.round((W * k) / 8) * 8),
      Math.max(64, Math.round((H * k) / 8) * 8),
    );
    q = this.march!;
    gl.useProgram(q.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, pic.f);
    gl.viewport(0, 0, pic.w, pic.h);
    this.bind(gl, q, 0, "u_shape", this.b.t);
    this.bind(gl, q, 1, "u_lut", this.lut);
    this.bind(gl, q, 2, "u_puff", this.puff, gl.TEXTURE_3D);
    const v3 = (n: string, v: ArrayLike<number>) =>
      gl.uniform3f(q.u[n] ?? null, v[0], v[1], v[2]);
    const f1 = (n: string, v: number) => gl.uniform1f(q.u[n] ?? null, v);
    v3("u_d0", d0);
    v3("u_dx", dx);
    v3("u_dy", dy);
    v3("u_eye", eye);
    v3("u_L", L);
    v3("u_S", S0);
    v3("u_zen", s.light.zenith);
    v3("u_hor", s.light.horizon);
    v3("u_beh", s.light.behind);
    v3("u_sun", s.light.sun);
    v3("u_fill", s.light.fill);
    // How far it is to the ground in the middle of the picture.
    const c0 = Math.hypot(...d0);
    const down = d0[2] < -1e-3 ? (-eye[2] / d0[2]) * c0 : 90;
    f1("u_R", s.half);
    gl.uniform4f(q.u.u_cut ?? null, ...cut);
    f1("u_low", s.cut.k);
    f1("u_base", s.base);
    // How wide one of the picture's own pixels is a kilometer away.
    f1("u_grainKm", (2 * Math.hypot(...dy)) / (pic.h * Math.hypot(...d0)));
    f1("u_tall", s.tall);
    f1("u_evo", s.boil);
    f1("u_solid", s.solid);
    f1("u_core", s.core);
    f1("u_haze", s.haze);
    f1("u_hazeKm", 1.3 * down + 55);
    f1("u_stars", s.light.stars);
    f1("u_shadeKm", s.light.shade || -9);
    f1("u_near", Math.max(1, down * 0.1));
    f1("u_shadow", s.solid * 0.72);
    f1("u_up", smooth(-7, -2.5, s.sun.alt));
    gl.uniform2f(
      q.u.u_drift ?? null,
      s.drift[0] - ground[0],
      s.drift[1] - ground[1],
    );
    for (const [n, h] of [
      ["u_car", s.car],
      ["u_lens", s.lens],
    ] as const) {
      const p = h ? local(h.at) : [0, 0];
      gl.uniform4f(q.u[n] ?? null, p[0], p[1], h?.km ?? 1, h?.k ?? 0);
    }
    gl.uniform1i(q.u.u_steps, this.budget.steps);
    draw(q);
  }

  render(gl: WebGL2RenderingContext, o: unknown) {
    this.matrix = Float64Array.from(matrixOf(o));
    const s = this.s;
    if (this.broken || !this.drawn || !s || !this.pic || !this.lay) return;
    const q = this.lay;
    if (this.words.fresh && s.title > 0) {
      this.words.fresh = false;
      if (this.title) gl.deleteTexture(this.title);
      this.title = null;
      const img = this.words.img;
      if (img)
        this.plain(gl, () => {
          this.title = this.flat(gl, 1, 1, gl.RGBA8, gl.RGBA, null, gl.LINEAR);
          gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
          gl.texImage2D(
            gl.TEXTURE_2D,
            0,
            gl.RGBA8,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            img,
          );
        });
    }
    const on = [gl.DEPTH_TEST, gl.STENCIL_TEST, gl.CULL_FACE].filter((x) =>
      gl.isEnabled(x),
    );
    for (const x of on) gl.disable(x);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    // The map leaves the sky past its last tiles see-through: this fills it in, alpha and all.
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(q.p);
    this.bind(gl, q, 0, "u_c", this.pic.c);
    this.bind(gl, q, 1, "u_t", this.pic.t);
    this.bind(gl, q, 2, "u_title", this.title ?? this.none);
    gl.uniform2f(q.u.u_px, 1 / this.pic.w, 1 / this.pic.h);
    gl.uniform1f(q.u.u_a, s.alpha);
    gl.uniform1f(q.u.u_words, this.title ? s.title : 0);
    gl.bindVertexArray(this.quad);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
    for (const x of on) gl.enable(x);
  }

  /**
   * Where a place `km` up in the air is on a picture `w` by `h`, or null behind the camera.
   */
  spot(lat: number, lon: number, km: number, w: number, h: number) {
    const m = this.matrix;
    if (!m) return null;
    const x = mercX(lon);
    const y = mercY(lat);
    const z = km / (WORLD_KM * Math.cos(lat * D));
    const c = (r: number) => m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r];
    const cw = c(3);
    if (cw <= 1e-9) return null;
    return {
      x: ((c(0) / cw) * 0.5 + 0.5) * w,
      y: (0.5 - (c(1) / cw) * 0.5) * h,
    };
  }
}
