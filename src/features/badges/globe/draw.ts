import { strikeAgain, type Brew } from "./brew";
import {
  BLUR_FRAG,
  BRIGHT_FRAG,
  FINISH_FRAG,
  globeFrag,
  LIVE_FRAG,
  NOISE_FRAG,
  VERT,
  windowFrag,
} from "./glsl";

/**
 * Paints a globe on a canvas. One picture is a few billion sums, so it is painted in small tiles
 * with a breath between them: the phone stays smooth and its graphics driver never trips.
 */
type Any = OffscreenCanvas | HTMLCanvasElement;
export type DrawOptions = {
  /** Pixels on a side of the finished picture. */
  size: number;
  /** Steps through the storm: more is finer. */
  steps: number;
  /** Painted this much larger, then brought down: smooth edges. */
  over?: number;
  tile?: number;
  signal?: AbortSignal;
  /** Asked before every tile: holds the brush while somebody is scrolling. */
  pause?: () => Promise<unknown> | null;
};

/** The smallest live storm, in pixels on a side. */
const FLOOR = 150;
/** Workers have animation frames too, except on a few older browsers. */
const raf = (f: (t: number) => void) =>
  typeof requestAnimationFrame === "function"
    ? requestAnimationFrame(f)
    : setTimeout(() => f(performance.now()), 33);

export class GlobeMaker {
  private gl: WebGL2RenderingContext;
  private noise: WebGLTexture;
  private vao: WebGLVertexArrayObject;
  private made = new Map<string, WebGLProgram>();

  constructor(private cv: Any) {
    const gl = cv.getContext("webgl2", {
      alpha: true,
      antialias: false,
      depth: false,
      premultipliedAlpha: true,
      preserveDrawingBuffer: true,
      powerPreference: "high-performance",
    }) as WebGL2RenderingContext | null;
    if (!gl) throw new Error("no WebGL 2");
    if (
      !gl.getExtension("EXT_color_buffer_float") &&
      !gl.getExtension("EXT_color_buffer_half_float")
    )
      throw new Error("no float pictures");
    this.gl = gl;
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    gl.disable(gl.DEPTH_TEST);
    this.noise = this.makeNoise();
  }

  private program(frag: string) {
    const gl = this.gl;
    const had = this.made.get(frag);
    if (had) return had;
    const p = gl.createProgram();
    const add = (kind: number, src: string) => {
      const s = gl.createShader(kind)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(p, s);
      return s;
    };
    const v = add(gl.VERTEX_SHADER, VERT);
    const f = add(gl.FRAGMENT_SHADER, frag);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS))
      throw new Error(
        `globe shader: ${gl.getShaderInfoLog(f) || gl.getShaderInfoLog(v) || gl.getProgramInfoLog(p) || "did not link"}`.slice(
          0,
          600,
        ),
      );
    gl.deleteShader(v);
    gl.deleteShader(f);
    this.made.set(frag, p);
    return p;
  }

  private makeNoise() {
    const gl = this.gl;
    const n = 128;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_3D, t);
    gl.texStorage3D(gl.TEXTURE_3D, 1, gl.RGBA8, n, n, n);
    for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R])
      gl.texParameteri(gl.TEXTURE_3D, w, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const p = this.program(NOISE_FRAG);
    const at = gl.getUniformLocation(p, "uZ");
    const fb = gl.createFramebuffer();
    gl.useProgram(p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.viewport(0, 0, n, n);
    for (let z = 0; z < n; z++) {
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, t, 0, z);
      gl.uniform1i(at, z);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fb);
    return t;
  }

  private room(w: number, h: number) {
    const gl = this.gl;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      t,
      0,
    );
    return { t, f, w, h };
  }

  private label(cv: TexImageSource | null) {
    const gl = this.gl;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    if (cv)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
    else
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        1,
        1,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        new Uint8Array(4),
      );
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  private set(p: WebGLProgram, name: string, v: number | number[]) {
    const gl = this.gl;
    const at = gl.getUniformLocation(p, name);
    if (!at) return;
    if (typeof v === "number") gl.uniform1f(at, v);
    else if (v.length === 2) gl.uniform2fv(at, v);
    else if (v.length === 3) gl.uniform3fv(at, v);
    else gl.uniform4fv(at, v);
  }

  /** Wait until the graphics chip has caught up, without holding the page. */
  private async caughtUp(signal?: AbortSignal) {
    const gl = this.gl;
    const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    for (;;) {
      await new Promise((k) => setTimeout(k, 1));
      if (signal?.aborted) throw signal.reason;
      if (gl.isContextLost()) throw new Error("graphics context lost");
      if (!f) return;
      const s = gl.clientWaitSync(f, 0, 0);
      if (s !== gl.TIMEOUT_EXPIRED) break;
    }
    gl.deleteSync(f);
  }

  /** Hands the shader a storm: its noise, its engraving, its numbers. */
  private load(p: WebGLProgram, b: Brew, tag: WebGLTexture, n: number) {
    const gl = this.gl;
    gl.useProgram(p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_3D, this.noise);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, tag);
    gl.uniform1i(gl.getUniformLocation(p, "uNZ"), 0);
    gl.uniform1i(gl.getUniformLocation(p, "uTex"), 1);
    gl.uniform1f(gl.getUniformLocation(p, "uN"), n);
    for (const [k, v] of Object.entries(b.u)) this.set(p, k, v);
    this.pour(p, b.lists);
  }
  private pour(p: WebGLProgram, lists: Record<string, number[]>) {
    const gl = this.gl;
    for (const [k, v] of Object.entries(lists)) {
      const at = gl.getUniformLocation(p, k);
      if (at && v.length) gl.uniform4fv(at, v);
    }
  }

  private pass(
    frag: string,
    to: { f: WebGLFramebuffer | null; w: number; h: number },
    from: WebGLTexture[],
    u: Record<string, number | number[]>,
  ) {
    const gl = this.gl;
    const q = this.program(frag);
    gl.useProgram(q);
    gl.bindFramebuffer(gl.FRAMEBUFFER, to.f);
    gl.viewport(0, 0, to.w, to.h);
    ["uI", "uB1", "uB2", "uM"].forEach((name, i) => {
      if (!from[i]) return;
      gl.activeTexture(gl.TEXTURE1 + i);
      gl.bindTexture(gl.TEXTURE_2D, from[i]);
      gl.uniform1i(gl.getUniformLocation(q, name), 1 + i);
    });
    for (const [k, v] of Object.entries(u)) this.set(q, k, v);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** The rooms one picture needs: itself, and what shines in it, close around and wide. */
  private rooms(n: number, size: number) {
    const near = Math.max(64, Math.round(size * 0.5));
    const wide = Math.max(32, Math.round(size * 0.14));
    return [
      this.room(n, n),
      this.room(near, near),
      this.room(near, near),
      this.room(wide, wide),
      this.room(wide, wide),
    ];
  }
  private finish(
    r: ReturnType<GlobeMaker["rooms"]>,
    size: number,
    live?: { window: WebGLTexture; hit: number },
  ) {
    const [big, n1, n2, w1, w2] = r;
    for (const [one, two] of [
      [n1, n2],
      [w1, w2],
    ]) {
      this.pass(BRIGHT_FRAG, one, [big.t], { uTo: one.w });
      this.pass(BLUR_FRAG, two, [one.t], { uD: [1, 0] });
      this.pass(BLUR_FRAG, one, [two.t], { uD: [0, 1] });
    }
    this.pass(
      live ? LIVE_FRAG : FINISH_FRAG,
      { f: null, w: size, h: size },
      [big.t, n1.t, w1.t, ...(live ? [live.window] : [])],
      { uR: [size, size], uHit: live?.hit ?? 0 },
    );
  }
  private empty(bin: ReturnType<GlobeMaker["rooms"]>) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    for (const r of bin) {
      gl.deleteTexture(r.t);
      gl.deleteFramebuffer(r.f);
    }
  }

  /** The picture ends up on the canvas this maker was given. */
  async draw(b: Brew, label: TexImageSource | null, o: DrawOptions) {
    const gl = this.gl;
    const { size, signal } = o;
    const n = Math.round(size * (o.over ?? 1.5));
    this.cv.width = size;
    this.cv.height = size;
    const p = this.program(globeFrag(b.on, o.steps));
    const rooms = this.rooms(n, size);
    const big = rooms[0];
    const tag = this.label(label);
    try {
      this.load(p, b, tag, n);
      gl.enable(gl.SCISSOR_TEST);
      const tile = o.tile ?? 160;
      for (let y = 0; y < n; y += tile)
        for (let x = 0; x < n; x += tile) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, big.f);
          gl.useProgram(p);
          gl.viewport(0, 0, n, n);
          gl.scissor(x, y, tile, tile);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
          await this.caughtUp(signal);
          await o.pause?.();
        }
      gl.disable(gl.SCISSOR_TEST);

      this.finish(rooms, size);
      await this.caughtUp(signal);
    } finally {
      gl.disable(gl.SCISSOR_TEST);
      this.empty(rooms);
      gl.deleteTexture(tag);
    }
  }

  /**
   * The storm running: turned by hand, lightning striking on its own time. Only what is seen
   * through the glass is painted; the badge's still picture lies under it with its stand. It
   * starts small and takes as many pixels as the phone paints easily, 30 times a second (60 under
   * a finger), so there is always time left for the page. A phone that can't keep even the
   * smallest one smooth is `tired`: the storm stops and the picture stays.
   */
  live(
    b: Brew,
    o: {
      size: number;
      steps: number;
      signal: AbortSignal;
      first?: () => void;
      strike?: () => void;
      tired?: () => void;
    },
  ) {
    const gl = this.gl;
    const { size, signal } = o;
    this.cv.width = size;
    this.cv.height = size;
    const p = this.program(globeFrag({ ...b.on, LIVE: 1 }, o.steps));
    const n1 = Math.round(size * 1.5);
    const glass = this.room(n1, n1);
    this.pass(windowFrag(b.on.TIER ?? 0), glass, [], { uN: n1 });
    let n = Math.round(size * 0.5);
    let rooms = this.rooms(n, size);
    const hand = { turn: 0 };
    let seen = 0;
    let begun = -99;
    let worn = 0;
    const base = b.u.uFp as number[];
    const born = performance.now();
    let next = 1.1;
    let hit = -9;
    let count = 0;
    let told = false;
    let slow = 0;
    let quick = 0;
    let waiting: { f: WebGLSync; t: number } | null = null;
    const frame = (now: number) => {
      if (signal.aborted || gl.isContextLost()) {
        if (!gl.isContextLost()) this.empty([...rooms, glass]);
        return;
      }
      if (!rooms.length) return;
      raf(frame);
      // One picture at a time: the next starts only when the chip has finished this one.
      if (waiting) {
        const s = gl.clientWaitSync(waiting.f, 0, 0);
        if (s === gl.TIMEOUT_EXPIRED) return;
        gl.deleteSync(waiting.f);
        const took = now - waiting.t;
        waiting = null;
        if (!told) {
          told = true;
          o.first?.();
        }
        // Slower than half a frame's time: fewer pixels. Plenty of time left: more.
        slow = took > 34 ? slow + 1 : 0;
        quick = took < 18 ? quick + 1 : 0;
        worn = n <= FLOOR * 1.25 && took > 60 ? worn + 1 : 0;
        if (worn > 12 && o.tired) {
          o.tired();
          this.empty([...rooms, glass]);
          rooms = [];
          return;
        }
        const want =
          slow > 3 ? n * 0.8 : quick > 24 ? Math.min(size, n * 1.15) : n;
        if (want !== n && want >= FLOOR) {
          this.empty(rooms);
          n = Math.round(want);
          rooms = this.rooms(n, size);
          slow = quick = 0;
        }
      }
      // Thirty pictures a second are plenty for a storm; a hand turning it gets all there are.
      if (hand.turn === seen && now - begun < 30) return;
      seen = hand.turn;
      begun = now;
      const t = (now - born) / 1000;
      this.load(p, b, glass.t, n);
      this.set(p, "uT", t);
      this.set(p, "uTurn", hand.turn);
      let k = 0;
      if (b.bolts.length) {
        if (t > next) {
          hit = t;
          next = t + 1.6 + ((count * 0.618) % 1) * 3.4;
          count++;
          o.strike?.();
        }
        // A strike: one hard flash, a second stroke, and its afterglow.
        const x = t - hit;
        k =
          x < 0.9
            ? Math.max(
                Math.exp(-x * 9),
                x > 0.13 ? 0.85 * Math.exp(-(x - 0.13) * 6) : 0,
              )
            : 0;
        const l = strikeAgain(b, `${count}`)!;
        for (let i = 3; i < l.uA.length; i += 4) l.uA[i] *= k;
        this.pour(p, l);
        this.set(p, "uFp", [base[0], base[1], base[2], base[3] * k * 1.25]);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, rooms[0].f);
      gl.viewport(0, 0, n, n);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      this.finish(rooms, size, { window: glass.t, hit: k });
      const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      if (f) waiting = { f, t: now };
    };
    raf(frame);
    return hand;
  }

  close() {
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
    this.made.clear();
  }
}
