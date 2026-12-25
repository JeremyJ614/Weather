/**
 * A few plain WebGL 2 helpers for the Social Corner's 3D films (upgrade 12.3). A film draws its
 * world on a canvas that is never on the page, then lays that picture into its own 2D canvas, so
 * the clip maker, the shapes and the words all work as they do for every other page.
 */
export type GL = WebGL2RenderingContext;
export type V3 = [number, number, number];
/** Column-major 4 by 4. */
export type M4 = Float32Array<ArrayBuffer>;

export type Stage3 = {
  gl: GL;
  canvas: HTMLCanvasElement;
  /** Sets the picture's size in pixels and clears it. */
  size: (w: number, h: number) => void;
  end: () => void;
};

export function makeStage(): Stage3 | null {
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl2", {
    alpha: false,
    antialias: true,
    powerPreference: "high-performance",
  });
  if (!gl) return null;
  return {
    gl,
    canvas,
    size(w, h) {
      const W = Math.max(2, Math.round(w));
      const H = Math.max(2, Math.round(h));
      if (canvas.width !== W || canvas.height !== H) {
        canvas.width = W;
        canvas.height = H;
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, W, H);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    },
    end() {
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}

export type Prog = {
  p: WebGLProgram;
  use: () => void;
  /** A number, a list of 2 to 4, or a matrix, by the uniform's name. */
  set: (name: string, v: number | readonly number[] | M4) => void;
  tex: (
    name: string,
    unit: number,
    t: WebGLTexture | null,
    kind?: number,
  ) => void;
};

export function program(gl: GL, vs: string, fs: string): Prog {
  const p = gl.createProgram();
  for (const [kind, src] of [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fs],
  ] as const) {
    const s = gl.createShader(kind);
    if (!s) throw new Error("no shader");
    gl.shaderSource(
      s,
      `#version 300 es\nprecision highp float;\nprecision highp sampler3D;\n${src}`,
    );
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost())
      throw new Error(gl.getShaderInfoLog(s) ?? "shader");
    gl.attachShader(p, s);
    gl.deleteShader(s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost())
    throw new Error(gl.getProgramInfoLog(p) ?? "link");
  const at = new Map<string, WebGLUniformLocation | null>();
  const loc = (n: string) => {
    if (!at.has(n)) at.set(n, gl.getUniformLocation(p, n));
    return at.get(n) ?? null;
  };
  return {
    p,
    use: () => gl.useProgram(p),
    set(name, v) {
      const l = loc(name);
      if (!l) return;
      if (typeof v === "number") gl.uniform1f(l, v);
      else if (v.length === 16) gl.uniformMatrix4fv(l, false, v as M4);
      else if (v.length === 2) gl.uniform2f(l, v[0], v[1]);
      else if (v.length === 3) gl.uniform3f(l, v[0], v[1], v[2]);
      else gl.uniform4f(l, v[0], v[1], v[2], v[3]);
    },
    tex(name, unit, t, kind = gl.TEXTURE_2D) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(kind, t);
      const l = loc(name);
      if (l) gl.uniform1i(l, unit);
    },
  };
}

/** One triangle over the whole picture; `v` runs from -1 to 1. */
export const FULL_VS = `out vec2 v;
void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); v = p * 2. - 1.; gl_Position = vec4(v, .9999, 1.); }`;

export const sub = (a: V3, b: V3): V3 => [
  a[0] - b[0],
  a[1] - b[1],
  a[2] - b[2],
];
export const add = (a: V3, b: V3, k = 1): V3 => [
  a[0] + b[0] * k,
  a[1] + b[1] * k,
  a[2] + b[2] * k,
];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const unit = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

export type View = {
  eye: V3;
  /** Right, up and forward, each one long. */
  r: V3;
  u: V3;
  f: V3;
  /** Half the picture's width and height, one unit ahead of the eye. */
  tan: [number, number];
  vp: M4;
  /** Where a point lands in a picture `w` by `h`, and how far ahead it is (below 0: behind). */
  at: (p: V3, w: number, h: number) => { x: number; y: number; d: number };
};

/** A camera at `eye` looking at `to`. `fov` is the angle across the picture's shorter side. */
export function look(
  eye: V3,
  to: V3,
  fov: number,
  aspect: number,
  o: { near?: number; far?: number; roll?: number } = {},
): View {
  const { near = 0.02, far = 400, roll = 0 } = o;
  const f = unit(sub(to, eye));
  let r = unit(cross(f, [0, 1, 0]));
  let u = cross(r, f);
  if (roll) {
    const c = Math.cos(roll);
    const s = Math.sin(roll);
    const r2: V3 = [
      r[0] * c + u[0] * s,
      r[1] * c + u[1] * s,
      r[2] * c + u[2] * s,
    ];
    u = [u[0] * c - r[0] * s, u[1] * c - r[1] * s, u[2] * c - r[2] * s];
    r = r2;
  }
  const t = Math.tan((fov * Math.PI) / 360);
  const tan: [number, number] = aspect >= 1 ? [t * aspect, t] : [t, t / aspect];
  const A = 1 / tan[0];
  const B = 1 / tan[1];
  const C = (far + near) / (near - far);
  const D = (2 * far * near) / (near - far);
  const e: V3 = [-dot(r, eye), -dot(u, eye), dot(f, eye)];
  const vp = new Float32Array([
    A * r[0],
    B * u[0],
    C * -f[0],
    f[0],
    A * r[1],
    B * u[1],
    C * -f[1],
    f[1],
    A * r[2],
    B * u[2],
    C * -f[2],
    f[2],
    A * e[0],
    B * e[1],
    C * e[2] + D,
    -e[2],
  ]);
  return {
    eye,
    r,
    u,
    f,
    tan,
    vp,
    at(p, w, h) {
      const q = sub(p, eye);
      const d = dot(q, f);
      const k = 1 / Math.max(1e-4, d);
      return {
        x: (0.5 + (dot(q, r) * k) / tan[0] / 2) * w,
        y: (0.5 - (dot(q, u) * k) / tan[1] / 2) * h,
        d,
      };
    },
  };
}
export const viewTo = (p: Prog, v: View) => {
  p.set("uEye", v.eye);
  p.set("uR", v.r);
  p.set("uU", v.u);
  p.set("uF", v.f);
  p.set("uTan", v.tan);
  p.set("uVP", v.vp);
};
/** What a full-picture shader needs to know which way each pixel looks. */
export const RAY = `uniform vec3 uEye, uR, uU, uF; uniform vec2 uTan;
vec3 ray(vec2 v){ return normalize(uF + uR * v.x * uTan.x + uU * v.y * uTan.y); }`;

/**
 * Cloud noise that repeats in every direction: red is soft billows, green is round cells. Made once
 * for every film in the tab.
 */
let grid: Uint8Array<ArrayBuffer> | null = null;
export const NOISE_N = 48;
function noiseGrid() {
  if (grid) return grid;
  const N = NOISE_N;
  const out = new Uint8Array(N * N * N * 2);
  const hash = (x: number, y: number, z: number, s: number) => {
    let h =
      (x * 374761393 + y * 668265263 + z * 2147483647 + s * 1274126177) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const soft = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const cells = [3, 6, 12].map((c) => {
    const p = new Float32Array(c * c * c * 3);
    for (let i = 0; i < p.length; i++) p[i] = hash(i, c, 7, 3);
    return { c, p };
  });
  const lat = [4, 8, 16].map((c) => {
    const p = new Float32Array(c * c * c);
    for (let i = 0; i < p.length; i++) p[i] = hash(i, c, 1, 9);
    return { c, p };
  });
  let i = 0;
  for (let z = 0; z < N; z++)
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        let v = 0;
        let w = 0;
        lat.forEach(({ c, p }, o) => {
          const fx = (x / N) * c;
          const fy = (y / N) * c;
          const fz = (z / N) * c;
          const x0 = fx | 0;
          const y0 = fy | 0;
          const z0 = fz | 0;
          const a = soft(fx - x0);
          const b = soft(fy - y0);
          const d = soft(fz - z0);
          const at = (i2: number, j: number, k: number) =>
            p[((z0 + k) % c) * c * c + ((y0 + j) % c) * c + ((x0 + i2) % c)];
          const mix = (m: number, n: number, k: number) => m + (n - m) * k;
          v +=
            mix(
              mix(
                mix(at(0, 0, 0), at(1, 0, 0), a),
                mix(at(0, 1, 0), at(1, 1, 0), a),
                b,
              ),
              mix(
                mix(at(0, 0, 1), at(1, 0, 1), a),
                mix(at(0, 1, 1), at(1, 1, 1), a),
                b,
              ),
              d,
            ) * [0.57, 0.28, 0.15][o];
        });
        cells.forEach(({ c, p }, o) => {
          const fx = (x / N) * c;
          const fy = (y / N) * c;
          const fz = (z / N) * c;
          const x0 = fx | 0;
          const y0 = fy | 0;
          const z0 = fz | 0;
          let best = 9;
          for (let k = -1; k < 2; k++)
            for (let j = -1; j < 2; j++)
              for (let h = -1; h < 2; h++) {
                const q =
                  (((z0 + k + c) % c) * c * c +
                    ((y0 + j + c) % c) * c +
                    ((x0 + h + c) % c)) *
                  3;
                const dx = x0 + h + p[q] - fx;
                const dy = y0 + j + p[q + 1] - fy;
                const dz = z0 + k + p[q + 2] - fz;
                best = Math.min(best, dx * dx + dy * dy + dz * dz);
              }
          w += Math.max(0, 1 - Math.sqrt(best)) * [0.6, 0.27, 0.13][o];
        });
        out[i++] = Math.min(255, Math.max(0, (v - 0.22) * 1.75 * 255));
        out[i++] = Math.min(255, w * 1.35 * 255);
      }
  grid = out;
  return out;
}
export function noiseTex(gl: GL) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_3D, t);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage3D(
    gl.TEXTURE_3D,
    0,
    gl.RG8,
    NOISE_N,
    NOISE_N,
    NOISE_N,
    0,
    gl.RG,
    gl.UNSIGNED_BYTE,
    noiseGrid(),
  );
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  return t;
}
/** "#rrggbb" as three numbers from 0 to 1. */
export const rgb = (h: string): V3 => {
  const n = parseInt(h.replace("#", "").slice(0, 6), 16) || 0;
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

/** Light that spills off a bright picture: the picture again, tiny, laid softly over itself. */
export function makeSpill() {
  const small = document.createElement("canvas");
  return (
    g: CanvasRenderingContext2D,
    from: HTMLCanvasElement,
    W: number,
    H: number,
    px: number,
    a: number,
  ) => {
    const w = Math.max(2, Math.round((W * px) / 14));
    const h = Math.max(2, Math.round((H * px) / 14));
    if (small.width !== w || small.height !== h) {
      small.width = w;
      small.height = h;
    }
    const s = small.getContext("2d");
    if (!s) return;
    s.globalCompositeOperation = "copy";
    s.drawImage(from, 0, 0, w, h);
    g.save();
    g.globalCompositeOperation = "lighter";
    g.globalAlpha = a;
    g.imageSmoothingQuality = "high";
    g.drawImage(small, 0, 0, W, H);
    g.restore();
  };
}
