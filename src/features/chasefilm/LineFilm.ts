import { borrowed, from, matrixOf, program, type GlMap } from "./gl";

/**
 * Lines that know when they happened (W15): the route, the tornadoes' paths and the warnings.
 * Each point carries its own time and the graphics card draws only what has happened yet, so
 * the drive and the tornado tracks grow exactly with the clock on every frame, with nothing
 * handed to the map (which redraws its own lines a beat late).
 */
export type Stroke = {
  /** Web map x, y (0 to 1) and the chase second it was there. */
  pts: [number, number, number][];
  /** 0 to 1 each. */
  color: [number, number, number];
  /** Picture units (1080 across the short side). */
  width: number;
  /** Real width in km: drawn that wide once the camera is near enough for it to show. */
  km?: number;
  /** Seconds it shows between (a warning's life); left out, from its first moment on. */
  life?: [number, number];
  /** 0 to 1: how much it glows. */
  glow?: number;
  /** 0 to 1. */
  alpha?: number;
  /** A white edge this wide (picture units), so a tornado's path never reads as the road. */
  edge?: number;
};

const FLOATS = 16;

const VERT = `#version 300 es
precision highp float;
layout(location=0) in vec2 a_corner;
layout(location=1) in vec4 a_ab;
layout(location=2) in vec4 a_time;   // at a, at b, life from, life to
layout(location=3) in vec3 a_color;
layout(location=4) in vec4 a_look;   // width, glow, alpha, km
layout(location=5) in float a_edge;
uniform mat4 u_m;
uniform vec2 u_px;
uniform float u_unit, u_grow, u_now, u_pxkm;
flat out vec2 v_a, v_b, v_t;
flat out vec4 v_col;
flat out float v_r, v_glow, v_edge;
out vec2 v_p;
void main() {
  vec4 A = u_m * vec4(a_ab.xy, 0.0, 1.0);
  vec4 B = u_m * vec4(a_ab.zw, 0.0, 1.0);
  float t0 = a_time.x, t1 = a_time.y;
  const float NEAR = 1e-5;
  float life = smoothstep(0.0, 1.0, (u_now - a_time.z) / 40.0) * (1.0 - smoothstep(0.0, 1.0, (u_now - a_time.w) / 90.0 + 1.0));
  // Behind the camera, not begun, or over: nothing.
  if ((A.w < NEAR && B.w < NEAR) || t0 > u_now || life <= 0.0) { gl_Position = vec4(2.0, 2.0, 0.0, 1.0); return; }
  if (A.w < NEAR) { float k = (NEAR - A.w) / (B.w - A.w); A = mix(A, B, k); t0 = mix(t0, t1, k); }
  if (B.w < NEAR) { float k = (NEAR - B.w) / (A.w - B.w); B = mix(B, A, k); t1 = mix(t1, t0, k); }
  vec2 a = (A.xy / A.w * 0.5 + 0.5) * u_px;
  vec2 b = (B.xy / B.w * 0.5 + 0.5) * u_px;
  if (t1 > u_now && t1 > t0) b = mix(a, b, (u_now - t0) / (t1 - t0));
  vec2 d = b - a;
  float len = length(d);
  d = len > 0.001 ? d / len : vec2(1.0, 0.0);
  float r = max(a_look.x * u_unit, a_look.w * u_pxkm) * 0.5;
  float R = r + max(u_grow, a_edge) * u_unit + 1.5;
  vec2 q = mix(a, b, a_corner.y) + d * (a_corner.y * 2.0 - 1.0) * R + vec2(-d.y, d.x) * a_corner.x * R;
  v_a = a; v_b = b; v_p = q; v_r = r;
  v_t = vec2(t0, min(t1, u_now));
  v_col = vec4(a_color, a_look.z * life);
  v_glow = a_look.y;
  v_edge = a_edge * u_unit;
  gl_Position = vec4(q / u_px * 2.0 - 1.0, 0.0, 1.0);
}`;

const FRAG = `#version 300 es
precision highp float;
flat in vec2 v_a, v_b, v_t;
flat in vec4 v_col;
flat in float v_r, v_glow, v_edge;
in vec2 v_p;
uniform int u_pass;          // 0 dark edge, 1 glow, 2 line, 3 its bright middle, 4 its white edge
uniform float u_now, u_fresh, u_grow, u_unit, u_alpha;
out vec4 o;
void main() {
  vec2 pa = v_p - v_a, ba = v_b - v_a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
  float d = length(pa - ba * h);
  // What was just driven burns brighter.
  float hot = exp(-max(0.0, u_now - mix(v_t.x, v_t.y, h)) / u_fresh);
  float A = v_col.a * u_alpha;
  if (u_pass == 0) {
    float k = (1.0 - smoothstep(v_r + 0.2 * u_grow * u_unit, v_r + u_grow * u_unit + 0.75, d)) * A * 0.8;
    if (k < 0.004) discard;
    o = vec4(vec3(1.0 - k), 1.0);
  } else if (u_pass == 1) {
    float g = max(0.0, 1.0 - max(0.0, d - v_r) / (u_grow * u_unit));
    g = g * g * v_glow * A * (0.42 + 0.58 * hot);
    if (g < 0.004) discard;
    o = vec4(v_col.rgb * g, 0.0);
  } else if (u_pass == 4) {
    float k = (1.0 - smoothstep(v_r + v_edge - 0.75, v_r + v_edge + 0.75, d)) * step(0.01, v_edge) * A;
    if (k < 0.004) discard;
    o = vec4(vec3(k), 0.0);
  } else if (u_pass == 2) {
    float k = (1.0 - smoothstep(v_r - 0.75, v_r + 0.75, d)) * A;
    if (k < 0.004) discard;
    o = vec4(v_col.rgb * k, k);
  } else {
    float core = (1.0 - smoothstep(0.0, v_r * 0.8, d)) * (0.3 + 0.65 * hot) * min(1.0, v_glow * 1.4);
    if (core * A < 0.01) discard;
    o = vec4(mix(v_col.rgb, vec3(1.0), core) * A, 0.0);
  }
}`;

export class LineFilm {
  readonly id: string;
  readonly type = "custom" as const;
  readonly renderingMode = "2d" as const;
  private p: WebGLProgram | null = null;
  private u: Record<string, WebGLUniformLocation | null> = {};
  private vao: WebGLVertexArrayObject | null = null;
  private corner: WebGLBuffer | null = null;
  private inst: WebGLBuffer | null = null;
  private data: Float32Array = new Float32Array(0);
  private origin: [number, number] = [0, 0];
  private n = 0;
  private fresh = true;
  private now = 0;
  private tail = 600;
  private alpha = 1;
  private pxkm = 0;
  private broken = false;

  constructor(id: string) {
    this.id = id;
  }

  /** Every line of the film. */
  load(strokes: Stroke[]) {
    const all = strokes.filter((s) => s.pts.length > 1);
    this.origin = all.length ? [all[0].pts[0][0], all[0].pts[0][1]] : [0, 0];
    const [ox, oy] = this.origin;
    this.n = all.reduce((a, s) => a + s.pts.length - 1, 0);
    this.data = new Float32Array(this.n * FLOATS);
    let o = 0;
    for (const s of all)
      for (let i = 1; i < s.pts.length; i++) {
        const a = s.pts[i - 1];
        const b = s.pts[i];
        this.data.set(
          [
            a[0] - ox,
            a[1] - oy,
            b[0] - ox,
            b[1] - oy,
            a[2],
            b[2],
            s.life?.[0] ?? -1e7,
            s.life?.[1] ?? 1e9,
            ...s.color,
            s.width,
            s.glow ?? 0,
            s.alpha ?? 1,
            s.km ?? 0,
            s.edge ?? 0,
          ],
          o,
        );
        o += FLOATS;
      }
    this.fresh = true;
  }

  /** The clock (chase seconds), how long the newest stretch burns, the layer's strength and the picture's scale (short sides in a km). */
  set(now: number, tail: number, alpha = 1, perKm = 0) {
    this.pxkm = perKm;
    this.now = now;
    this.tail = tail;
    this.alpha = alpha;
  }

  onAdd(_m: GlMap, gl: WebGL2RenderingContext) {
    this.broken = false;
    this.p = program(gl, this.id, VERT, FRAG);
    if (!this.p) return;
    const n = gl.getProgramParameter(this.p, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < n; i++) {
      const a = gl.getActiveUniform(this.p, i)!;
      this.u[a.name] = gl.getUniformLocation(this.p, a.name);
    }
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    this.corner = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.corner);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, 0, 1, 0, -1, 1, 1, 1]),
      gl.STATIC_DRAW,
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.inst = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.inst);
    const S = FLOATS * 4;
    (
      [
        [1, 4, 0],
        [2, 4, 4],
        [3, 3, 8],
        [4, 4, 11],
        [5, 1, 15],
      ] as const
    ).forEach(([loc, size, at]) => {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, S, at * 4);
      gl.vertexAttribDivisor(loc, 1);
    });
    gl.bindVertexArray(null);
    this.fresh = true;
  }

  onRemove(_m: GlMap, gl: WebGL2RenderingContext) {
    if (this.p) gl.deleteProgram(this.p);
    if (this.vao) gl.deleteVertexArray(this.vao);
    for (const b of [this.corner, this.inst]) if (b) gl.deleteBuffer(b);
    this.p = null;
  }

  render(gl: WebGL2RenderingContext, o: unknown) {
    if (this.broken || !this.p || !this.n || this.alpha < 0.01) return;
    try {
      borrowed(gl, () => {
        const u = this.u;
        const W = gl.drawingBufferWidth;
        const H = gl.drawingBufferHeight;
        const unit = Math.min(W, H) / 1080;
        gl.useProgram(this.p);
        gl.bindVertexArray(this.vao);
        if (this.fresh) {
          gl.bindBuffer(gl.ARRAY_BUFFER, this.inst);
          gl.bufferData(gl.ARRAY_BUFFER, this.data, gl.STATIC_DRAW);
          this.fresh = false;
        }
        gl.uniformMatrix4fv(
          u.u_m,
          false,
          from(matrixOf(o), this.origin[0], this.origin[1]),
        );
        gl.uniform2f(u.u_px, W, H);
        gl.uniform1f(u.u_unit, unit);
        gl.uniform1f(u.u_pxkm, this.pxkm * Math.min(W, H));
        gl.uniform1f(u.u_now, this.now);
        gl.uniform1f(u.u_fresh, Math.max(1, this.tail));
        gl.uniform1f(u.u_alpha, this.alpha);
        const pass = (i: number, grow: number) => {
          gl.uniform1i(u.u_pass, i);
          gl.uniform1f(u.u_grow, grow);
          gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.n);
        };
        // Darkening and lightening keep the darker or the lighter of two pixels, so where the
        // pieces of a line overlap at each turn nothing doubles up (no beads along it).
        gl.blendEquationSeparate(gl.MIN, gl.FUNC_ADD);
        gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
        pass(0, 7);
        gl.blendEquationSeparate(gl.MAX, gl.FUNC_ADD);
        pass(1, 22);
        pass(4, 0);
        gl.blendEquation(gl.FUNC_ADD);
        gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
        pass(2, 0);
        gl.blendEquationSeparate(gl.MAX, gl.FUNC_ADD);
        gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
        pass(3, 0);
      });
    } catch (e) {
      this.broken = true;
      console.error(`${this.id}: switched off after a drawing error`, e);
    }
  }
}
