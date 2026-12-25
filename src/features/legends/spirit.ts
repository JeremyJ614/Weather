import { CARD, NOISE, SKULL, VERT } from "./shaders";

/**
 * Draws ghost cards. One of these serves a whole deck: its canvas sits in the card being looked
 * at, and the others wear a still picture it painted for them. Plain WebGL2, no library.
 */
export type RGB = [number, number, number];
export type Look = {
  /** The bright color of its light, and the deep one under it. */
  edge: RGB;
  base: RGB;
  eye: RGB;
  metal: RGB;
  seed: number;
  /** The real paths: pairs of x and y, 0 to 1 with north up. The first is the one it walks. */
  tracks: number[][];
};
export type Lean = { x: number; y: number };

const MAP = 512;
/** Seconds to walk the path, and to stand at its end. */
const WALK = 20;
const REST = 4;

/** Red: a path. Green over red: how far along it. */
function paintMap(tracks: number[][]) {
  const c = document.createElement("canvas");
  c.width = c.height = MAP;
  const g = c.getContext("2d")!;
  g.fillStyle = "#000";
  g.fillRect(0, 0, MAP, MAP);
  g.lineCap = g.lineJoin = "round";
  const at = (t: number[], i: number): [number, number] => [
    t[i * 2] * MAP,
    (1 - t[i * 2 + 1]) * MAP,
  ];
  for (const t of tracks.slice(1)) {
    g.strokeStyle = "rgb(110 110 0)";
    g.lineWidth = 3;
    g.beginPath();
    for (let i = 0; i < t.length / 2; i++) g.lineTo(...at(t, i));
    g.stroke();
  }
  const main = tracks[0];
  const far = lengths(main);
  const all = far.at(-1)!;
  for (const [w, a] of [
    [16, 0.2],
    [5.5, 1],
  ])
    for (let i = 1; i < far.length; i++) {
      const [p, q] = [at(main, i - 1), at(main, i)];
      const s = g.createLinearGradient(...p, ...q);
      const col = (f: number) => `rgb(255 ${Math.round(f * 250)} 0 / ${a})`;
      s.addColorStop(0, col(far[i - 1] / all));
      s.addColorStop(1, col(far[i] / all));
      g.strokeStyle = s;
      g.lineWidth = w;
      g.beginPath();
      g.moveTo(...p);
      g.lineTo(...q);
      g.stroke();
    }
  return c;
}
/** How far along the path each point is. */
export function lengths(t: number[]) {
  const out = [0];
  for (let i = 1; i < t.length / 2; i++)
    out.push(
      out[i - 1] +
        Math.max(
          1e-6,
          Math.hypot(t[i * 2] - t[i * 2 - 2], t[i * 2 + 1] - t[i * 2 - 1]),
        ),
    );
  return out;
}
/** The point `f` of the way along, 0 to 1. */
export function along(t: number[], far: number[], f: number): [number, number] {
  const d = Math.min(1, Math.max(0, f)) * far.at(-1)!;
  let i = 1;
  while (i < far.length - 1 && far[i] < d) i++;
  const k = (d - far[i - 1]) / (far[i] - far[i - 1]);
  const mix = (o: number) =>
    t[i * 2 - 2 + o] + (t[i * 2 + o] - t[i * 2 - 2 + o]) * k;
  return [mix(0), mix(1)];
}

type Prog = { p: WebGLProgram; u: (n: string) => WebGLUniformLocation | null };

export class Spirit {
  readonly canvas = document.createElement("canvas");
  private gl: WebGL2RenderingContext;
  private skull: Prog;
  private face: Prog;
  private noise: WebGLTexture;
  private map: WebGLTexture;
  private head: WebGLTexture;
  private buf: WebGLFramebuffer;
  private far: number[] = [0, 1];
  private look!: Look;

  /** Throws where the device can't draw it; the card then keeps its plain face. */
  constructor(private detail = 320) {
    const gl = this.canvas.getContext("webgl2", {
      alpha: true,
      antialias: false,
      depth: false,
      powerPreference: "low-power",
      // Stills are copied out of it.
      preserveDrawingBuffer: true,
    });
    if (!gl) throw new Error("no WebGL2");
    this.gl = gl;
    const quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]),
      gl.STATIC_DRAW,
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.buf = gl.createFramebuffer()!;
    this.noise = this.texture(256, gl.REPEAT);
    this.head = this.texture(detail, gl.CLAMP_TO_EDGE);
    this.map = this.texture(0, gl.CLAMP_TO_EDGE);
    const cloud = this.program(NOISE);
    this.into(this.noise, 256);
    gl.useProgram(cloud.p);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.mips(this.noise);
    gl.deleteProgram(cloud.p);
    this.skull = this.program(SKULL);
    this.face = this.program(CARD);
  }
  private program(fs: string): Prog {
    const { gl } = this;
    const p = gl.createProgram()!;
    for (const [type, src] of [
      [gl.VERTEX_SHADER, VERT],
      [gl.FRAGMENT_SHADER, fs],
    ] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(p, s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost())
        throw new Error(gl.getShaderInfoLog(s) ?? "shader");
    }
    gl.bindAttribLocation(p, 0, "a");
    gl.linkProgram(p);
    const seen = new Map<string, WebGLUniformLocation | null>();
    return {
      p,
      u: (n) => {
        if (!seen.has(n)) seen.set(n, gl.getUniformLocation(p, n));
        return seen.get(n)!;
      },
    };
  }
  private texture(size: number, wrap: number) {
    const { gl } = this;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    if (size)
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        size,
        size,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        null,
      );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      gl.LINEAR_MIPMAP_LINEAR,
    );
    return t;
  }
  private into(t: WebGLTexture | null, size = 0) {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, t ? this.buf : null);
    if (t)
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,
        t,
        0,
      );
    gl.viewport(0, 0, size || this.canvas.width, size || this.canvas.height);
  }
  private mips(t: WebGLTexture) {
    this.gl.bindTexture(this.gl.TEXTURE_2D, t);
    this.gl.generateMipmap(this.gl.TEXTURE_2D);
  }

  /** In device pixels. */
  size(w: number, h: number) {
    if (this.canvas.width === w && this.canvas.height === h) return;
    this.canvas.width = w;
    this.canvas.height = h;
  }
  wear(look: Look) {
    if (this.look === look) return;
    const { gl } = this;
    this.look = look;
    this.far = lengths(look.tracks[0]);
    gl.bindTexture(gl.TEXTURE_2D, this.map);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      paintMap(look.tracks),
    );
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    this.mips(this.map);
  }
  /** `t` in seconds since it woke; `lean` -1 to 1 each way. */
  draw(t: number, lean: Lean) {
    const { gl, look, skull, face } = this;
    if (gl.isContextLost()) return;
    const s = t + (look.seed % 97);
    // Its mind wanders: the head turns by itself a little, and more when the card is tilted.
    const yaw =
      Math.sin(s * 0.37) * 0.2 + Math.sin(s * 0.83) * 0.05 - lean.x * 0.5;
    const pitch = Math.sin(s * 0.29 + 1) * 0.06 + lean.y * 0.3 + 0.03;
    this.into(this.head, this.detail);
    gl.useProgram(skull.p);
    gl.uniform2f(skull.u("uLook"), yaw, pitch);
    gl.uniform2f(skull.u("uGaze"), lean.x * 0.05 + yaw * 0.12, -lean.y * 0.04);
    gl.uniform1f(
      skull.u("uJaw"),
      0.05 +
        0.1 * Math.max(0, Math.sin(s * 0.31)) ** 3 +
        0.012 * Math.sin(s * 1.7),
    );
    gl.uniform1f(skull.u("uPx"), 2.26 / this.detail);
    gl.uniform1i(skull.u("uNoise"), 0);
    gl.bindTexture(gl.TEXTURE_2D, this.noise);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.into(null);
    for (const [i, x] of [this.head, this.noise, this.map].entries()) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, x);
      if (!i) gl.generateMipmap(gl.TEXTURE_2D);
    }
    gl.activeTexture(gl.TEXTURE0);
    const turn = (t + WALK * 0.55) % (WALK + REST);
    const walk = Math.min(1, turn / WALK);
    const [fx, fy] = along(look.tracks[0], this.far, walk);
    // Far lightning, a few times a minute: up quickly, down slowly, never a flicker.
    const f = (s % 9.7) - 1;
    const flash = f > 0 ? Math.min(1, f * 9) * Math.exp(-f * 2.6) : 0;
    const { width: w, height: h } = this.canvas;
    gl.useProgram(face.p);
    gl.uniform1i(face.u("uSkull"), 0);
    gl.uniform1i(face.u("uNoise"), 1);
    gl.uniform1i(face.u("uMap"), 2);
    gl.uniform2f(face.u("uHalf"), w / h, 1);
    gl.uniform2f(face.u("uTilt"), lean.x, lean.y);
    gl.uniform2f(face.u("uFoot"), fx, fy);
    gl.uniform1f(face.u("uT"), s);
    gl.uniform1f(face.u("uWalk"), walk);
    gl.uniform1f(face.u("uPx"), 2 / h);
    gl.uniform1f(face.u("uFlash"), flash);
    gl.uniform3fv(face.u("uEdge"), look.edge);
    gl.uniform3fv(face.u("uBase"), look.base);
    gl.uniform3fv(face.u("uEye"), look.eye);
    gl.uniform3fv(face.u("uMetal"), look.metal);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  free() {
    this.canvas.remove();
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
