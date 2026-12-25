import { framing } from "./frame";
import { program, viewTo, type GL, type Prog, type V3, type View } from "./gl";

/**
 * Real ground in 3D (upgrade 12.3, zzw8:10). Elevation comes from the AWS Open Data Terrain Tiles
 * and the pictures from the USGS National Map (both free and read straight by the phone). Squares
 * of ground are small near the places that matter and large far away, so a camera can skim the
 * fields and still see the horizon with a couple of hundred small files.
 *
 * Distances are kilometers: x runs east, z runs south, y is up.
 */
const DEM = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium";
const PHOTO =
  "https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile";
const CELLS = 48;

type Leaf = {
  z: number;
  x: number;
  y: number;
  /** West and north edges and the side, in kilometers. */
  ox: number;
  oz: number;
  side: number;
  h: Float32Array<ArrayBuffer> | null;
  vbo: WebGLBuffer | null;
  slope: WebGLTexture | null;
  photo: WebGLTexture | null;
};

export type ReliefPlan = {
  /** The middle of the world. */
  lon: number;
  lat: number;
  /** Half the width of all the ground, km. */
  reach: number;
  /** Places that need fine ground, km from the middle, each with the finest level it may use. */
  near: { x: number; z: number; max: number }[];
  /** The coarsest level. */
  min: number;
  /** How far from a place its fine squares go, in squares. */
  ring?: number;
  photo: boolean;
  /** Stretches heights. */
  stretch: number;
  onStep?: (k: number) => void;
};

const GROUND_VS = `layout(location=0) in vec3 aP; // u, v, height in km (below -50: a skirt)
uniform mat4 uVP; uniform vec4 uBox; uniform float uLift;
out vec2 uv; out vec3 w;
void main(){
  uv = aP.xy; float h = aP.z; if (h < -50.) h = h + 100. - uBox.z * .06;
  w = vec3(uBox.x + aP.x * uBox.z, h * uLift, uBox.y + aP.y * uBox.z);
  gl_Position = uVP * vec4(w, 1.);
}`;
const GROUND_FS = `in vec2 uv; in vec3 w; out vec4 o;
uniform sampler2D uSlope, uPhoto; uniform vec3 uEye, uSun, uSunC, uSky, uFog, uFogHot, uLow, uMid, uHigh; uniform float uRelief, uFogD, uIsPhoto, uTopKm, uEdge, uFlash, uSat, uGain;
void main(){
  vec4 s = texture(uSlope, uv);
  vec3 n = normalize(vec3(-(s.r * 2. - 1.) * uRelief, 1., -(s.g * 2. - 1.) * uRelief));
  float d = distance(w, uEye);
  float lit = max(0., dot(n, uSun));
  float open = .55 + .45 * n.y;
  vec3 c;
  if (uIsPhoto > .5) {
    c = texture(uPhoto, uv).rgb; c = c * c;
    float g = dot(c, vec3(.3, .59, .11));
    c = mix(vec3(g), c, uSat);
    c = c * uGain;
  } else {
    float k = clamp(s.b, 0., 1.);
    c = k < .4 ? mix(uLow, uMid, k / .4) : mix(uMid, uHigh, (k - .4) / .6);
  }
  c *= uSunC * lit * 1.5 + uSky * open + vec3(.7, .8, 1.) * uFlash;
  float f = 1. - exp(-pow(d / uFogD, 1.6));
  float az = smoothstep(-.55, 1., dot(normalize(w.xz - uEye.xz + 1e-5), normalize(uSun.xz + 1e-5)));
  vec3 fog = mix(uFog, uFogHot, az * az);
  c = mix(c, fog, f);
  float e = uEdge > 0. ? smoothstep(uEdge, uEdge * .8, length(w.xz)) : 1.;
  o = vec4(sqrt(max(c, 0.)) * e, 1.);
}`;

export type GroundLook = {
  /** Towards the sun, and its color. */
  sun: V3;
  sunC: V3;
  sky: V3;
  fog: V3;
  /** Haze towards the sun, when it differs. */
  fogHot?: V3;
  fogKm: number;
  /** How strongly slopes show. */
  relief: number;
  flash?: number;
  /** Photo: how much color is left, and how bright. */
  sat?: number;
  gain?: number;
  /** Painted ground: valley, hill and peak. */
  low?: V3;
  mid?: V3;
  high?: V3;
  /** The ground fades out in a circle this far from the middle; 0 never. */
  edge?: number;
};

export type Relief = {
  draw: (v: View, l: GroundLook) => void;
  /** Height at a point in km, stretched as it is drawn. */
  heightAt: (x: number, z: number) => number;
  frame: ReturnType<typeof framing>;
  top: number;
  end: () => void;
};

async function picture(url: string, signal: AbortSignal) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { signal });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(String(r.status));
      return await createImageBitmap(await r.blob(), {
        colorSpaceConversion: "none",
        premultiplyAlpha: "none",
      });
    } catch (e) {
      if (signal.aborted) throw e;
      if (i > 2) return null;
      await new Promise((ok) => setTimeout(ok, 500 * (i + 1)));
    }
  }
}

function leavesOf(p: ReliefPlan, f: ReturnType<typeof framing>): Leaf[] {
  const out: Leaf[] = [];
  const ring = p.ring ?? 0.85;
  const walk = (z: number, x: number, y: number) => {
    const n = 2 ** z;
    const side = f.k / n;
    const ox = (x / n - f.mx) * f.k;
    const oz = (y / n - f.my) * f.k;
    if (
      ox > p.reach ||
      oz > p.reach ||
      ox + side < -p.reach ||
      oz + side < -p.reach
    )
      return;
    const split = p.near.some((q) => {
      if (z >= q.max) return false;
      const dx = Math.max(ox - q.x, 0, q.x - ox - side);
      const dz = Math.max(oz - q.z, 0, q.z - oz - side);
      return Math.hypot(dx, dz) < side * ring * 0.5;
    });
    if (split)
      for (const [i, j] of [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ])
        walk(z + 1, x * 2 + i, y * 2 + j);
    else
      out.push({
        z,
        x,
        y,
        ox,
        oz,
        side,
        h: null,
        vbo: null,
        slope: null,
        photo: null,
      });
  };
  const n = 2 ** p.min;
  const x0 = Math.floor((f.mx - p.reach / f.k) * n);
  const x1 = Math.floor((f.mx + p.reach / f.k) * n);
  const y0 = Math.floor((f.my - p.reach / f.k) * n);
  const y1 = Math.floor((f.my + p.reach / f.k) * n);
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) walk(p.min, x, y);
  return out;
}

export async function makeRelief(
  gl: GL,
  plan: ReliefPlan,
  signal: AbortSignal,
): Promise<Relief> {
  const f = framing(plan.lon, plan.lat);
  const leaves = leavesOf(plan, f);
  const prog = program(gl, GROUND_VS, GROUND_FS);
  const aniso = gl.getExtension("EXT_texture_filter_anisotropic");
  const read = document.createElement("canvas");
  read.width = read.height = 256;
  const rc = read.getContext("2d", { willReadFrequently: true })!;
  let top = 0.05;
  let low = 9;

  // Shared triangles: a grid, with a skirt hanging from each side to hide seams.
  const N = CELLS + 1;
  const idx: number[] = [];
  const id = (i: number, j: number) => j * N + i;
  for (let j = 0; j < CELLS; j++)
    for (let i = 0; i < CELLS; i++)
      idx.push(
        id(i, j),
        id(i, j + 1),
        id(i + 1, j),
        id(i + 1, j),
        id(i, j + 1),
        id(i + 1, j + 1),
      );
  const rim: number[] = [];
  for (let i = 0; i < N; i++) rim.push(id(i, 0));
  for (let j = 1; j < N; j++) rim.push(id(N - 1, j));
  for (let i = N - 2; i >= 0; i--) rim.push(id(i, N - 1));
  for (let j = N - 2; j >= 0; j--) rim.push(id(0, j));
  const base = N * N;
  for (let i = 0; i < rim.length - 1; i++)
    idx.push(rim[i], base + i, rim[i + 1], rim[i + 1], base + i, base + i + 1);
  const ibo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
  const vao = gl.createVertexArray();

  const steps = leaves.length * (plan.photo ? 2 : 1);
  let done = 0;
  const step = () => plan.onStep?.(++done / steps);

  const texture = (
    src: HTMLCanvasElement | Uint8Array<ArrayBuffer>,
    n: number,
  ) => {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    if (src instanceof Uint8Array)
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA8,
        n,
        n,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        src,
      );
    // Sixteen bits a pixel is plenty for a stormy field, and half the memory on a phone.
    else
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGB565,
        gl.RGB,
        gl.UNSIGNED_SHORT_5_6_5,
        src,
      );
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      gl.LINEAR_MIPMAP_LINEAR,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (aniso)
      gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    return t;
  };

  const heights = async (l: Leaf) => {
    const pic = await picture(`${DEM}/${l.z}/${l.x}/${l.y}.png`, signal);
    const h = new Float32Array(65536);
    if (pic) {
      rc.drawImage(pic, 0, 0);
      pic.close();
      const d = rc.getImageData(0, 0, 256, 256).data;
      for (let i = 0; i < 65536; i++) {
        const m = d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768;
        h[i] = m < -80 || m > 7000 ? 0 : m / 1000;
      }
    }
    for (let i = 0; i < 65536; i += 7) {
      if (h[i] > top) top = h[i];
      if (h[i] < low) low = h[i];
    }
    l.h = h;
    step();
  };
  const photo = async (l: Leaf) => {
    const c = document.createElement("canvas");
    c.width = c.height = 512;
    const g = c.getContext("2d")!;
    g.fillStyle = "#4a5240";
    g.fillRect(0, 0, 512, 512);
    await Promise.all(
      [0, 1, 2, 3].map(async (q) => {
        const i = q % 2;
        const j = q >> 1;
        const pic = await picture(
          `${PHOTO}/${l.z + 1}/${l.y * 2 + j}/${l.x * 2 + i}`,
          signal,
        );
        if (pic) g.drawImage(pic, i * 256, j * 256, 256, 256);
        pic?.close();
      }),
    );
    if (!signal.aborted) l.photo = texture(c, 512);
    c.width = 0;
    step();
  };
  // The nearest ground first, a few at a time.
  const jobs = leaves.flatMap((l) =>
    plan.photo ? [() => heights(l), () => photo(l)] : [() => heights(l)],
  );
  let next = 0;
  await Promise.all(
    Array.from({ length: 10 }, async () => {
      while (next < jobs.length && !signal.aborted) await jobs[next++]();
    }),
  );
  if (signal.aborted) throw new Error("gone");

  for (const l of leaves) {
    const h = l.h!;
    const px = (l.side * 1000) / 256;
    const s = new Uint8Array(65536 * 4);
    for (let y = 0; y < 256; y++)
      for (let x = 0; x < 256; x++) {
        const i = y * 256 + x;
        const dx =
          ((h[y * 256 + Math.min(255, x + 1)] -
            h[y * 256 + Math.max(0, x - 1)]) *
            1000) /
          (px * (x === 0 || x === 255 ? 1 : 2));
        const dy =
          ((h[Math.min(255, y + 1) * 256 + x] -
            h[Math.max(0, y - 1) * 256 + x]) *
            1000) /
          (px * (y === 0 || y === 255 ? 1 : 2));
        // The root keeps gentle slopes from vanishing into one step.
        const e = (v: number) =>
          127.5 + 127.5 * Math.sign(v) * Math.min(1, Math.sqrt(Math.abs(v)));
        s[i * 4] = e(dx);
        s[i * 4 + 1] = e(dy);
        s[i * 4 + 2] = (255 * (h[i] - low)) / Math.max(0.05, top - low);
        s[i * 4 + 3] = 255;
      }
    l.slope = texture(s, 256);
    const v = new Float32Array((N * N + rim.length) * 3);
    let k = 0;
    const at = (i: number, j: number) =>
      h[
        Math.min(255, Math.round((j / CELLS) * 255)) * 256 +
          Math.min(255, Math.round((i / CELLS) * 255))
      ];
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        v[k++] = i / CELLS;
        v[k++] = j / CELLS;
        v[k++] = at(i, j);
      }
    for (const r of rim) {
      v[k++] = v[r * 3];
      v[k++] = v[r * 3 + 1];
      v[k++] = v[r * 3 + 2] - 100;
    }
    l.vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, l.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
  }

  const sorted = [...leaves].sort((a, b) => a.side - b.side);
  return {
    frame: f,
    top: top * plan.stretch,
    heightAt(x, z) {
      for (const l of sorted) {
        const u = (x - l.ox) / l.side;
        const v = (z - l.oz) / l.side;
        if (u < 0 || v < 0 || u >= 1 || v >= 1) continue;
        const fx = Math.min(254.99, u * 256);
        const fy = Math.min(254.99, v * 256);
        const i = fx | 0;
        const j = fy | 0;
        const h = l.h!;
        const a =
          h[j * 256 + i] + (h[j * 256 + i + 1] - h[j * 256 + i]) * (fx - i);
        const b =
          h[(j + 1) * 256 + i] +
          (h[(j + 1) * 256 + i + 1] - h[(j + 1) * 256 + i]) * (fx - i);
        return (a + (b - a) * (fy - j)) * plan.stretch;
      }
      return 0;
    },
    draw(v, l) {
      gl.enable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.depthMask(true);
      prog.use();
      viewTo(prog, v);
      prog.set("uLift", plan.stretch);
      prog.set("uSun", l.sun);
      prog.set("uSunC", l.sunC);
      prog.set("uSky", l.sky);
      prog.set("uFog", l.fog);
      prog.set("uFogHot", l.fogHot ?? l.fog);
      prog.set("uFogD", l.fogKm);
      prog.set("uRelief", l.relief);
      prog.set("uIsPhoto", plan.photo ? 1 : 0);
      prog.set("uFlash", l.flash ?? 0);
      prog.set("uSat", l.sat ?? 0.8);
      prog.set("uGain", l.gain ?? 1);
      prog.set("uLow", l.low ?? [0.03, 0.06, 0.12]);
      prog.set("uMid", l.mid ?? [0.08, 0.13, 0.22]);
      prog.set("uHigh", l.high ?? [0.3, 0.38, 0.5]);
      prog.set("uEdge", l.edge ?? 0);
      gl.bindVertexArray(vao);
      gl.enableVertexAttribArray(0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
      for (const q of leaves) {
        // Skip a square that is wholly behind the camera.
        const mx = q.ox + q.side / 2 - v.eye[0];
        const mz = q.oz + q.side / 2 - v.eye[2];
        if (mx * v.f[0] + mz * v.f[2] < -q.side * 0.75 - 1) continue;
        gl.bindBuffer(gl.ARRAY_BUFFER, q.vbo);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
        prog.set("uBox", [q.ox, q.oz, q.side, 0]);
        prog.tex("uSlope", 0, q.slope);
        prog.tex("uPhoto", 1, q.photo ?? q.slope);
        gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0);
      }
      gl.bindVertexArray(null);
    },
    end() {
      for (const l of leaves) {
        gl.deleteBuffer(l.vbo);
        gl.deleteTexture(l.slope);
        gl.deleteTexture(l.photo);
      }
    },
  };
}

/** A ribbon laid along a line on the ground: soft edges, its own color at each point. */
export function ribbon(gl: GL) {
  const p: Prog = program(
    gl,
    `layout(location=0) in vec3 aP; layout(location=1) in vec4 aC; layout(location=2) in vec2 aS; uniform mat4 uVP; out vec4 c; out vec2 s; out vec3 w; void main(){ c = aC; s = aS; w = aP; gl_Position = uVP * vec4(aP, 1.); gl_Position.z -= .0006 * gl_Position.w; }`,
    `in vec4 c; in vec2 s; in vec3 w; out vec4 o; uniform float uTo, uA, uFogD; uniform vec3 uEye;
void main(){ if (s.y > uTo) discard; float e = abs(s.x); float rim = smoothstep(.86, .95, e) * smoothstep(1., .97, e); float fill = smoothstep(1., .5, e) * .2; float head = exp(-(uTo - s.y) * 3.); float a = uA * c.a * (fill + rim * .95 + head * .3 * smoothstep(1., .4, e)); a *= exp(-pow(distance(w, uEye) / uFogD, 1.6)); o = vec4(c.rgb * a, a * .8); }`,
  );
  const vbo = gl.createBuffer();
  const vao = gl.createVertexArray();
  let count = 0;
  return {
    /** Each row: x, y, z, r, g, b, a, side (-1 to 1), distance along. */
    fill(rows: Float32Array<ArrayBuffer>) {
      count = rows.length / 9;
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, rows, gl.STATIC_DRAW);
      for (const [i, n, o] of [
        [0, 3, 0],
        [1, 4, 12],
        [2, 2, 28],
      ]) {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, n, gl.FLOAT, false, 36, o);
      }
      gl.bindVertexArray(null);
    },
    /** `a`: 1 as the storm leaves it, more to stand out from high up. */
    draw(v: View, to: number, a: number, fogKm: number) {
      p.use();
      viewTo(p, v);
      p.set("uTo", to);
      p.set("uA", a);
      p.set("uFogD", fogKm);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindVertexArray(vao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, count);
      gl.bindVertexArray(null);
      gl.depthMask(true);
    },
  };
}
