import type { Tier } from "@/features/tv/core";
import type { HudCtx } from "@/features/tv/scenes/video/clip";
import { program } from "@/features/chasefilm/gl";

/**
 * The storm behind the numbers (ZW5): slow, heavy cloud drawn small on the graphics card and laid
 * soft across the picture. It lights up from inside when a tornado is reported beside a target.
 * Every frame comes from its second alone. Where there is no graphics card, a still dark sky.
 */
export type Flash = {
  /** Across and up the picture, 0 to 1. */
  x: number;
  y: number;
  /** How bright, 0 to 1. */
  k: number;
};
export type Sky = {
  sec: number;
  /** The clouds' color, 0 to 1 each. */
  tint: [number, number, number];
  /** 0 to 1: calm to stormy. */
  heat: number;
  flashes: Flash[];
};
const MOST = 5;

const VERT = `#version 300 es
layout(location=0) in vec2 a;
void main() { gl_Position = vec4(a, 0.0, 1.0); }`;
const FRAG = `#version 300 es
precision highp float;
uniform vec2 u_res;
uniform float u_t, u_heat;
uniform vec3 u_tint;
uniform vec3 u_f[${MOST}];
out vec4 o;
float rnd(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float soft(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(rnd(i), rnd(i + vec2(1, 0)), f.x), mix(rnd(i + vec2(0, 1)), rnd(i + vec2(1, 1)), f.x), f.y);
}
float cloud(vec2 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 5; i++) {
    s += a * soft(p);
    p = mat2(0.8, 0.6, -0.6, 0.8) * p * 2.03 + vec2(17.3, 9.1);
    a *= 0.5;
  }
  return s;
}
void main() {
  vec2 uv = gl_FragCoord.xy / u_res;
  float wide = u_res.x / u_res.y;
  vec2 p = vec2(uv.x * wide, uv.y * 1.25) * 2.5;
  float t = u_t * 0.045;
  vec2 q = vec2(cloud(p + vec2(t, 0.0)), cloud(p + vec2(5.2, 1.3 - t * 0.7)));
  vec2 at = p + 1.9 * q + vec2(t * 1.5, -t * 0.4);
  float n = cloud(at);
  float body = smoothstep(0.3, 0.82, n);
  // Light from the upper left, so the billows have a shape.
  float lit = clamp((n - cloud(at + vec2(-0.09, 0.12))) * 4.2 + 0.42, 0.0, 1.0);
  vec3 tint = mix(u_tint, vec3(0.62, 0.44, 0.92), u_heat * 0.38);
  vec3 c = mix(vec3(0.010, 0.016, 0.030), tint * 0.17, body);
  c += tint * 0.17 * lit * body;
  c += tint * 0.06 * pow(q.y, 3.0);
  for (int i = 0; i < ${MOST}; i++) {
    if (u_f[i].z <= 0.001) continue;
    vec2 e = (uv - u_f[i].xy) * vec2(wide, 1.0);
    // Brightest where the cloud is thick, with its edge torn by the cloud itself.
    float r = length(e) * (1.35 - 0.7 * n);
    c += mix(vec3(0.72, 0.84, 1.0), tint, 0.25) * u_f[i].z * exp(-r * r * 11.0) * (0.12 + body * 0.75);
  }
  c *= mix(0.42, 1.0, smoothstep(1.05, 0.22, length((uv - vec2(0.5, 0.56)) * vec2(1.0, 1.05))));
  c += (rnd(gl_FragCoord.xy + fract(u_t * 7.0)) - 0.5) / 200.0;
  o = vec4(c, 1.0);
}`;

/** The longer side of the small picture. */
const SIZE: Record<Tier, number> = { low: 220, mid: 320, high: 460 };

export class Backdrop {
  private c: HTMLCanvasElement | null = null;
  private gl: WebGL2RenderingContext | null = null;
  private p: WebGLProgram | null = null;
  private u: Record<string, WebGLUniformLocation | null> = {};

  constructor(private tier: Tier) {
    try {
      const c = document.createElement("canvas");
      const gl = c.getContext("webgl2", {
        alpha: false,
        antialias: false,
        depth: false,
        powerPreference: "low-power",
      });
      const p = gl && program(gl, "Target film sky", VERT, FRAG);
      if (!gl || !p) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 3, -1, -1, 3]),
        gl.STATIC_DRAW,
      );
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      for (const n of ["u_res", "u_t", "u_heat", "u_tint", "u_f"])
        this.u[n] = gl.getUniformLocation(p, n);
      c.addEventListener("webglcontextlost", () => (this.p = null));
      this.c = c;
      this.gl = gl;
      this.p = p;
    } catch {
      /* the still sky does */
    }
  }

  destroy() {
    this.gl?.getExtension("WEBGL_lose_context")?.loseContext();
    this.gl = this.p = this.c = null;
  }

  draw(h: HudCtx, s: Sky) {
    const { g, w, h: H } = h;
    const { gl, p, c, u } = this;
    if (gl && p && c) {
      const z = SIZE[this.tier] / Math.max(w, H);
      const cw = Math.max(2, Math.round(w * z));
      const ch = Math.max(2, Math.round(H * z));
      if (c.width !== cw || c.height !== ch) {
        c.width = cw;
        c.height = ch;
      }
      gl.viewport(0, 0, cw, ch);
      gl.useProgram(p);
      gl.uniform2f(u.u_res, cw, ch);
      gl.uniform1f(u.u_t, s.sec);
      gl.uniform1f(u.u_heat, s.heat);
      gl.uniform3fv(u.u_tint, s.tint);
      const f = new Float32Array(MOST * 3);
      s.flashes
        .slice()
        .sort((a, b) => b.k - a.k)
        .slice(0, MOST)
        .forEach((q, i) => f.set([q.x, q.y, q.k], i * 3));
      gl.uniform3fv(u.u_f, f);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (!gl.isContextLost()) {
        g.imageSmoothingEnabled = true;
        g.imageSmoothingQuality = "high";
        g.drawImage(c, 0, 0, w, H);
        return;
      }
    }
    this.still(h, s.tint);
  }

  /** The plain sky: one soft light in the dark. */
  still({ g, w, h }: HudCtx, tint: [number, number, number]) {
    const rgb = (k: number) =>
      `rgb(${tint.map((v) => Math.round(v * 255 * k)).join(",")})`;
    g.fillStyle = "#04070d";
    g.fillRect(0, 0, w, h);
    const q = g.createRadialGradient(
      w * 0.5,
      h * 0.34,
      0,
      w * 0.5,
      h * 0.34,
      Math.hypot(w, h) * 0.62,
    );
    q.addColorStop(0, rgb(0.2));
    q.addColorStop(0.55, rgb(0.085));
    q.addColorStop(1, rgb(0.03));
    g.fillStyle = q;
    g.fillRect(0, 0, w, h);
  }
}
