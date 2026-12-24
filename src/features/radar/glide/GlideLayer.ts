import {
  borrowed,
  from as moved,
  matrixOf,
  program,
} from "@/features/chasefilm/gl";
import type { Cells, Flow } from "@/lib/targetfilm/flow";

/**
 * The radar between its own scans (upgrade 7.3): two pictures slid along the way the storms went,
 * into one, on the graphics chip. The mosaic and NOAA's maps are blended as measurements and
 * colored afterwards, so a storm keeps its true colors on the way; ready-made pictures
 * (satellite) are blended as they are. Works on Mapbox and MapLibre.
 */
export const GLIDE = "radar-glide";

export type Raster = {
  w: number;
  h: number;
  /**
   * Two bytes a dot for measurements (the value and whether there is one), or four for a picture;
   * none once the graphics chip has it.
   */
  px: Uint8Array | null;
  /** A finished picture, not measurements. */
  rgba?: boolean;
  /** Its edges on the web map: west, north, east, south, 0 to 1. */
  box: number[];
  cells: Cells;
  /** How much of each measurement it has (see `tally`), for the live key (7.4). */
  tally?: Uint16Array;
};
/** What shows a moment: two pictures, how far from the first to the second, and the storms' way. */
export interface Painter<S> {
  show(
    a: S | null,
    b: S | null,
    k: number,
    flow: Flow | null,
    alpha: number,
  ): void;
  /** Coming up soon: hand it to the graphics chip ahead of time. */
  prime?(s: S): void;
  /** No longer needed on the graphics chip. */
  drop(s: S): void;
  /** The graphics chip lost its pictures: they have to be made again. */
  lost?: () => void;
}

const VERT = `#version 300 es
precision highp float;
layout(location=0) in vec2 a;
uniform mat4 u_m;
uniform vec2 u_size;
out vec2 v;
void main() { v = a; gl_Position = u_m * vec4(a * u_size, 0.0, 1.0); }`;
const FRAG = `#version 300 es
precision highp float;
uniform sampler2D u_a, u_b, u_flow, u_ink;
uniform vec2 u_px;     // one dot of the picture
uniform float u_k;     // from the first to the second
uniform float u_two;   // there is a second
uniform float u_moves;
uniform float u_alpha;
uniform float u_ready; // finished pictures, not measurements
in vec2 v;
out vec4 o;
vec4 one(sampler2D t, vec2 p) {
  vec2 q = step(vec2(0.0), p) * step(p, vec2(1.0));
  return textureLod(t, p, 0.0) * q.x * q.y;
}
// Four looks around a dot: round edges in place of the scan's little squares.
vec4 four(sampler2D t, vec2 p) {
  vec2 h = u_px * 0.6;
  return 0.25 * (one(t, p - h) + one(t, p + h) + one(t, p + vec2(h.x, -h.y)) + one(t, p + vec2(-h.x, h.y)));
}
void main() {
  vec2 f = u_moves > 0.5 ? textureLod(u_flow, v, 0.0).rg : vec2(0.0);
  vec4 c = four(u_a, v - f * u_k * u_two);
  if (u_two > 0.5) c = mix(c, four(u_b, v + f * (1.0 - u_k)), u_k);
  if (u_ready < 0.5) {
    if (c.g < 0.02) discard;
    vec4 i = texture(u_ink, vec2((c.r / c.g * 255.0 + 0.5) / 256.0, 0.5));
    c = vec4(i.rgb, 1.0) * i.a * smoothstep(0.06, 0.62, c.g);
  }
  o = c * u_alpha;
}`;
const NAMES = [
  "u_m",
  "u_size",
  "u_a",
  "u_b",
  "u_flow",
  "u_ink",
  "u_px",
  "u_k",
  "u_two",
  "u_moves",
  "u_alpha",
  "u_ready",
] as const;

type Mp = { triggerRepaint: () => void };
type Shown = {
  a: Raster;
  b: Raster | null;
  k: number;
  flow: Flow | null;
  alpha: number;
};

export class GlideLayer implements Painter<Raster> {
  readonly id = GLIDE;
  readonly type = "custom" as const;
  readonly renderingMode = "2d" as const;
  private map: Mp | null = null;
  private gl: WebGL2RenderingContext | null = null;
  private prog: WebGLProgram | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private u: Partial<
    Record<(typeof NAMES)[number], WebGLUniformLocation | null>
  > = {};
  private tex = new Map<object, WebGLTexture>();
  private gone: WebGLTexture[] = [];
  private due: Raster[] = [];
  private broken = false;
  lost?: () => void;
  private now: Shown | null = null;
  /** Colors by measurement, 256 of them; none for finished pictures. */
  ink: Uint8Array | null = null;
  opacity = 0.85;

  show(
    a: Raster | null,
    b: Raster | null,
    k: number,
    flow: Flow | null,
    alpha: number,
  ) {
    this.now = a && { a, b, k, flow, alpha };
    this.map?.triggerRepaint();
  }
  prime(s: Raster) {
    this.due.push(s);
    this.map?.triggerRepaint();
  }
  drop(s: Raster) {
    this.due = this.due.filter((x) => x !== s);
    const t = this.tex.get(s);
    if (!t) return;
    this.tex.delete(s);
    this.gone.push(t);
  }

  onAdd(map: unknown, gl: WebGL2RenderingContext) {
    this.map = map as Mp;
    this.gl = gl;
    // This runs again when the phone hands the page a new graphics context: start clean.
    const again = this.tex.size > 0;
    this.tex.clear();
    this.gone = [];
    this.due = [];
    if (again) {
      this.now = null;
      this.lost?.();
    }
    this.prog = program(gl, this.id, VERT, FRAG);
    if (!this.prog) return;
    for (const n of NAMES) this.u[n] = gl.getUniformLocation(this.prog, n);
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]),
      gl.STATIC_DRAW,
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
  }
  onRemove() {
    const { gl } = this;
    if (gl) {
      for (const t of [...this.tex.values(), ...this.gone]) gl.deleteTexture(t);
      if (this.prog) gl.deleteProgram(this.prog);
      if (this.vao) gl.deleteVertexArray(this.vao);
    }
    this.tex.clear();
    this.gone = [];
    this.map = this.gl = null;
  }

  private of(
    gl: WebGL2RenderingContext,
    key: object,
    w: number,
    h: number,
    [inside, format, type]: [number, number, number],
    data: ArrayBufferView,
  ) {
    let t = this.tex.get(key);
    if (t) return t;
    t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    // The map's own uploads leave these set.
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, inside, w, h, 0, format, type, data);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.tex.set(key, t);
    return t;
  }

  render(gl: WebGL2RenderingContext, o: unknown) {
    const n = this.now;
    if (this.broken || !this.prog || !this.vao) return;
    for (const t of this.gone.splice(0)) gl.deleteTexture(t);
    // One new picture a frame, so none of them holds the loop up.
    const s = this.due.shift();
    if (this.due.length) this.map?.triggerRepaint();
    const on = n && n.alpha > 0 ? n : null;
    if (!on && !s) return;
    try {
      borrowed(gl, () => {
        if (s) this.picture(gl, s);
        if (on) this.draw(gl, matrixOf(o), on);
      });
    } catch (e) {
      this.broken = true;
      console.error(`${this.id}: switched off after a drawing error`, e);
    }
  }
  /** A picture on the graphics chip; its own copy goes, which halves what a loop takes. */
  private picture(gl: WebGL2RenderingContext, s: Raster) {
    if (!s.px) return this.tex.get(s) ?? null;
    gl.activeTexture(gl.TEXTURE0);
    const t = this.of(
      gl,
      s,
      s.w,
      s.h,
      s.rgba
        ? [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE]
        : [gl.RG8, gl.RG, gl.UNSIGNED_BYTE],
      s.px,
    );
    s.px = null;
    return t;
  }
  private draw(gl: WebGL2RenderingContext, m: ArrayLike<number>, n: Shown) {
    const { u } = this;
    const ready = !!n.a.rgba;
    const a = this.picture(gl, n.a);
    if (!a) return;
    const b = (n.b && this.picture(gl, n.b)) || a;
    const f = n.flow
      ? this.of(
          gl,
          n.flow,
          n.flow.w,
          n.flow.h,
          [gl.RG16F, gl.RG, gl.FLOAT],
          n.flow.d,
        )
      : a;
    const ink =
      !ready && this.ink
        ? this.of(
            gl,
            this.ink,
            256,
            1,
            [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE],
            this.ink,
          )
        : a;
    gl.useProgram(this.prog);
    gl.bindVertexArray(this.vao);
    const [x0, y0, x1, y1] = n.a.box;
    gl.uniformMatrix4fv(u.u_m!, false, moved(m, x0, y0));
    gl.uniform2f(u.u_size!, x1 - x0, y1 - y0);
    [a, b, f, ink].forEach((t, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
    });
    gl.uniform1i(u.u_a!, 0);
    gl.uniform1i(u.u_b!, 1);
    gl.uniform1i(u.u_flow!, 2);
    gl.uniform1i(u.u_ink!, 3);
    gl.uniform2f(u.u_px!, 1 / n.a.w, 1 / n.a.h);
    gl.uniform1f(u.u_k!, n.k);
    gl.uniform1f(u.u_two!, n.b && n.k > 0 ? 1 : 0);
    gl.uniform1f(u.u_moves!, n.flow ? 1 : 0);
    gl.uniform1f(u.u_alpha!, n.alpha * this.opacity);
    gl.uniform1f(u.u_ready!, ready ? 1 : 0);
    gl.blendFuncSeparate(
      gl.ONE,
      gl.ONE_MINUS_SRC_ALPHA,
      gl.ONE,
      gl.ONE_MINUS_SRC_ALPHA,
    );
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}
