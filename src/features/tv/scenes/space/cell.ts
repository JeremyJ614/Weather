import {
  FULL_VS,
  RAY,
  program,
  unit,
  viewTo,
  type GL,
  type V3,
  type View,
} from "./gl";

/** A real storm as radar saw it: one cube of echo per volume scan, following the storm. */
export type Cube = {
  n: number;
  nz: number;
  dz: number;
  half: number;
  steps: { t: string; top: number; max: number; lat: number; lon: number }[];
};

const CLOUD = `in vec2 v; out vec4 o; ${RAY}
uniform sampler3D uA, uB, uN;
uniform float uK, uT, uH, uTop, uBase, uFlash, uFar, uPuff, uTower, uWall, uSteps, uEcho, uTall;
uniform vec3 uO, uSun, uPuffAt, uUp, uBolt;
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec2 echo(vec3 p){
  vec3 q = vec3((p.x + uH) / (2. * uH), p.y / uTop, (p.z + uH) / (2. * uH));
  if (q.y > 1. || q.x < 0. || q.x > 1. || q.z < 0. || q.z > 1.) return vec2(0., 1.);
  vec2 e = mix(texture(uA, q).rg, texture(uB, q).rg, uK); return vec2(e.x * uEcho, mix(1., e.y, uEcho));
}
// How much cloud a place could hold, before the billows cut into it.
float body(vec3 p, float v){
  // Low down, a weak echo is rain falling out of the cloud above it, not cloud: that leaves the anvil hanging.
  float hi = smoothstep(uBase + .4, uBase + 8. * uTall, p.y);
  float s = smoothstep(mix(.34, .012, hi), mix(.62, .27, hi), v);
  if (uPuff > 0.) {
    vec3 q = p - uPuffAt; float a = 0.;
    a = max(a, 1. - length((q - vec3(0., uBase + 1.5 * uPuff, 0.)) / vec3(2.6, 2.3 * uPuff + .5, 2.4)));
    a = max(a, 1. - length((q - vec3(3.4, uBase + .9 * uPuff, 1.2)) / vec3(2.1, 1.3 * uPuff + .4, 2.)));
    a = max(a, 1. - length((q - vec3(-3.2, uBase + .8 * uPuff, -1.4)) / vec3(2.2, 1.1 * uPuff + .4, 1.9)));
    a = max(a, 1. - length((q - vec3(.6, uBase + 3.4 * uPuff, .3)) / vec3(1.7, 2. * uPuff + .2, 1.6)));
    s = max(s, smoothstep(0., .5, a) * smoothstep(0., .25, uPuff));
  }
  if (uTower > 0.) {
    // The updraft itself: droplets too small for radar to see, right where its echo has a hollow.
    float y = clamp((p.y - uBase) / (9.5 * uTall), 0., 1.); vec3 c = uUp + vec3(4.5, 0., -4.5) * y * y;
    float d = length(p.xz - c.xz) / mix(4.6, 4.1, y);
    s = max(s, smoothstep(1., .45, d) * smoothstep(uBase + 11. * uTall * uTower + .4, uBase + 8.5 * uTall * uTower, p.y) * uTower);
    // The flat, rain-free base beside the rain.
    float dk = length((p.xz - uUp.xz - vec2(-.6, .8)) / vec2(7.4, 6.2));
    s = max(s, smoothstep(1., .55, dk) * smoothstep(uBase + 2.6, uBase + 1., p.y) * uTower);
  }
  return s;
}
void main(){
  vec3 rd = ray(v), ro = uEye - uO;
  vec3 lo = vec3(-uH - 3., .12, -uH - 3.), hi = vec3(uH + 3., uTop, uH + 3.);
  vec3 a = (lo - ro) / rd, b = (hi - ro) / rd, m0 = min(a, b), m1 = max(a, b);
  float t0 = max(max(m0.x, m0.y), max(m0.z, .02)), t1 = min(m1.x, min(m1.y, m1.z));
  if (t1 <= t0) { o = vec4(0.); return; }
  float N = uSteps, dt = (t1 - t0) / N, t = t0 + dt * hash(v * 917. + uT * .37);
  float k = 0.; vec3 c = vec3(0.); float day = clamp(uSun.y * 2.4, 0., 1.); float first = 0.;
  float cosT = max(0., dot(rd, uSun));
  for (float i = 0.; i < 110.; i++) {
    if (i >= N || t > t1 || k > .985) break;
    vec3 p = ro + rd * t; vec2 e = echo(p);
    float s = body(p, e.r);
    float w = 0.;
    if (uWall > 0.) {
      vec3 q = p - uUp; float yy = clamp((uBase + .3 - p.y) / (1.05 * uWall + .01), 0., 1.2);
      w = smoothstep(1., .5, length(q.xz) / mix(3., 1.5, yy)) * step(p.y, uBase + .5) * smoothstep(1.08, .82, yy) * uWall;
    }
    float d = 0.; vec3 col = vec3(0.);
    if (s > .004 || w > .01) {
      float an = uT * .035;
      vec3 q = p + vec3(0., -uT * .05, 0.);
      float big = texture(uN, q / 15.5).g, mid = texture(uN, q / 6.1 + .3).g, fine = texture(uN, q / 2.3).g;
      float n = big * .5 + mid * .34 + fine * .16;
      // Up in the anvil the billows smear out with the wind.
      float an1 = smoothstep(9.5 * uTall, 13. * uTall, p.y); n = mix(n, texture(uN, vec3(p.x / 34., p.y / 9., p.z / 20.)).r * .75 + .2, an1 * .75);
      float cut = smoothstep(0., .2, s * 1.3 - (1. - n) * .86 - (1. - fine) * .1);
      float floorY = uBase + (big - .5) * .5 + (mid - .5) * .25;
      cut *= smoothstep(floorY - .12, floorY + .3, p.y);
      if (w > .01) {
        vec3 r = p - uUp; float g = uT * .4 + r.y * 1.2; r.xz = mat2(cos(g), -sin(g), sin(g), cos(g)) * r.xz;
        cut = max(cut, smoothstep(.1, .5, w - (1. - texture(uN, r / 3.1).g) * .62));
      }
      d = cut * mix(1.5, .75, an1);
      if (d > .004) {
        vec3 l = p + uSun * 1.25;
        float ns = texture(uN, (l + vec3(0., -uT * .05, 0.)) / 6.1 + .3).g * .6 + texture(uN, (l + vec3(0., -uT * .05, 0.)) / 15.5).g * .4;
        float edge = clamp(.5 + (mid * .6 + big * .4 - ns) * 2.1, 0., 1.);
        float shade = mix(e.g, e.g * edge * 1.75, .8) * smoothstep(uBase - .3, uBase + 3.2, p.y);
        float up = smoothstep(uBase, 12. * uTall, p.y);
        vec3 amb = mix(vec3(.085, .115, .15), vec3(.36, .44, .58), up) * (.55 + .6 * n);
        col = amb * day + vec3(1.42, 1.13, .82) * shade * (.8 + 1.1 * pow(cosT, 6.)) * day;
        col += vec3(.75, .8, 1.) * uFlash * exp(-dot(p - uBolt, p - uBolt) / 26.) * 2.6;
      }
    }
    // Rain and hail under the cloud, where the radar's lowest scans have them.
    if (p.y < 8. * uTall && e.r > .06) {
      float st = texture(uN, vec3(p.x / 2.2, p.y / 26. + uT * .22, p.z / 2.2)).r;
      float r = smoothstep(.06, .7, e.r) * (.5 + .8 * st) * mix(.3, .1, smoothstep(uBase, uBase + 4., p.y)) * smoothstep(8. * uTall, 4. * uTall, p.y);
      vec3 rc = mix(vec3(.2, .25, .29), vec3(.4, .47, .5), .25 + .5 * e.g) * day + vec3(.5, .55, .7) * uFlash * .25;
      col = (col * d + rc * r) / max(.0001, d + r); d += r;
    }
    if (d > .004) {
      if (first == 0.) first = t;
      float al = 1. - exp(-d * dt * 1.15);
      c += (1. - k) * al * col; k += (1. - k) * al; t += dt * .72;
    } else t += dt * (s > 0. ? .85 : 1.25);
  }
  float f = 1. - exp(-pow(first / uFar, 1.5));
  vec3 haze = mix(vec3(.45, .52, .6), vec3(.98, .8, .56), pow(max(0., dot(normalize(rd.xz), normalize(uSun.xz))), 3.)) * day;
  c = mix(c, haze * k, f);
  o = vec4(sqrt(max(c / max(k, .001), 0.)) * k, k);
}`;

const SKY = `in vec2 v; out vec4 o; ${RAY} uniform vec3 uSun; uniform float uDim;
void main(){ vec3 d = ray(v); float h = max(d.y, 0.); float s = max(0., dot(d, uSun)); float az = pow(max(0., dot(normalize(d.xz), normalize(uSun.xz))), 3.);
  vec3 c = mix(mix(vec3(.62, .68, .74), vec3(1., .82, .56), az), vec3(.12, .27, .52), pow(smoothstep(0., .62, h), .62));
  c += vec3(1., .74, .42) * (pow(s, 18.) * .4 + pow(s, 420.) * 1.6); c *= uDim;
  o = vec4(c + (fract(sin(dot(v, vec2(12.9, 78.2))) * 43758.5) - .5) / 200., 1.); }`;

const LAY = `in vec2 v; out vec4 o; uniform sampler2D uC; uniform vec2 uPx;
void main(){ vec2 u = v * .5 + .5; vec4 c = texture(uC, u) * .4; c += (texture(uC, u + vec2(uPx.x, uPx.y * .4)) + texture(uC, u - vec2(uPx.x, uPx.y * .4)) + texture(uC, u + vec2(-uPx.x * .4, uPx.y)) + texture(uC, u - vec2(-uPx.x * .4, uPx.y))) * .15; o = c; }`;

export type CellLook = {
  /** Which volume scan, with its part of the way to the next. */
  scan: number;
  /** The box's middle on the ground. */
  at: V3;
  sun: V3;
  t: number;
  /** Height of the cloud's base, km. */
  base: number;
  /** 0 to 1: the first small clouds, the updraft's tower, the wall cloud. */
  puff: number;
  tower: number;
  wall: number;
  /** Where the first clouds and the updraft stand in the box (y is not used). */
  puffAt: V3;
  up: V3;
  /** How much of the radar's cloud is there yet, 0 to 1. */
  echo: number;
  flash: number;
  bolt: V3;
  fogKm: number;
};

export function makeCell(
  gl: GL,
  cube: Cube,
  sheet: ImageData,
  noise: WebGLTexture | null,
  sun: V3,
  steps: number,
) {
  const { n, nz, dz, half } = cube;
  /** Heights are drawn a third taller than true, as most storm pictures are, so the tower reads. */
  const tall = 1.32;
  const top = nz * dz * tall;
  const s = unit(sun);
  const vols = cube.steps.map((_, i) => {
    const d = new Uint8Array(n * nz * n * 2);
    const at = (x: number, k: number, y: number) =>
      sheet.data[((i * n + y) * sheet.width + k * n + x) * 4];
    const cell = (2 * half) / n;
    for (let z = 0; z < n; z++)
      for (let k = 0; k < nz; k++)
        for (let x = 0; x < n; x++) {
          const o = ((z * nz + k) * n + x) * 2;
          // The sheet runs north; the world's z runs south.
          d[o] = at(x, k, n - 1 - z);
          // How much sun is left after the cloud between here and it.
          let shade = 0;
          for (let j = 1; j <= 12; j++) {
            const X = Math.round(x + (s[0] * j * 1.5) / cell);
            const K = Math.round(k + (s[1] * j * 1.5) / dz);
            const Z = Math.round(z + (s[2] * j * 1.5) / cell);
            if (X < 0 || Z < 0 || X >= n || Z >= n || K >= nz) break;
            shade += Math.min(0.5, at(X, K, n - 1 - Z) / 255);
          }
          d[o + 1] = Math.round(255 * (0.1 + 0.9 * Math.exp(-shade * 1.35)));
        }
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_3D, t);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage3D(
      gl.TEXTURE_3D,
      0,
      gl.RG8,
      n,
      nz,
      n,
      0,
      gl.RG,
      gl.UNSIGNED_BYTE,
      d,
    );
    for (const q of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R])
      gl.texParameteri(gl.TEXTURE_3D, q, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return t;
  });
  const cloud = program(gl, FULL_VS, CLOUD);
  const air = program(gl, FULL_VS, SKY);
  const lay = program(gl, FULL_VS, LAY);
  const none = gl.createVertexArray();
  const fb = gl.createFramebuffer();
  const tex = gl.createTexture();
  let fw = 0;
  let fh = 0;
  return {
    sky(v: View, dim = 1) {
      gl.bindVertexArray(none);
      air.use();
      viewTo(air, v);
      air.set("uSun", s);
      air.set("uDim", dim);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    /** `share`: how fine the cloud is drawn, as a part of the picture's own size. */
    storm(v: View, l: CellLook, share: number) {
      const W = gl.canvas.width;
      const H = gl.canvas.height;
      const w = Math.max(2, Math.round(W * share));
      const h = Math.max(2, Math.round(H * share));
      gl.activeTexture(gl.TEXTURE0);
      if (w !== fw || h !== fh) {
        fw = w;
        fh = h;
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA8,
          w,
          h,
          0,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          null,
        );
        for (const q of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
          gl.texParameteri(gl.TEXTURE_2D, q, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
        gl.framebufferTexture2D(
          gl.FRAMEBUFFER,
          gl.COLOR_ATTACHMENT0,
          gl.TEXTURE_2D,
          tex,
          0,
        );
      }
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.viewport(0, 0, w, h);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.bindVertexArray(none);
      const i = Math.max(0, Math.min(vols.length - 1, Math.floor(l.scan)));
      cloud.use();
      viewTo(cloud, v);
      cloud.tex("uA", 0, vols[i], gl.TEXTURE_3D);
      cloud.tex("uB", 1, vols[Math.min(vols.length - 1, i + 1)], gl.TEXTURE_3D);
      cloud.tex("uN", 2, noise, gl.TEXTURE_3D);
      for (const [k, q] of Object.entries({
        uK: Math.max(0, Math.min(1, l.scan - i)),
        uT: l.t,
        uH: half,
        uTop: top,
        uBase: l.base,
        uFlash: l.flash,
        uFar: l.fogKm,
        uPuff: l.puff,
        uTower: l.tower,
        uWall: l.wall,
        uSteps: steps,
        uEcho: l.echo,
        uTall: tall,
        uO: l.at,
        uSun: s,
        uPuffAt: l.puffAt,
        uUp: l.up,
        uBolt: l.bolt,
      }))
        cloud.set(k, q);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, W, H);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      lay.use();
      lay.tex("uC", 0, tex);
      lay.set("uPx", [0.8 / w, 0.8 / h]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.disable(gl.BLEND);
    },
  };
}

/** A picture's pixels, for data packed into one. */
export async function pixels(
  url: string,
  signal: AbortSignal,
): Promise<ImageData> {
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error(String(r.status));
  const b = await createImageBitmap(await r.blob(), {
    colorSpaceConversion: "none",
    premultiplyAlpha: "none",
  });
  const c = document.createElement("canvas");
  c.width = b.width;
  c.height = b.height;
  const g = c.getContext("2d", { willReadFrequently: true });
  if (!g) throw new Error("no canvas");
  g.drawImage(b, 0, 0);
  b.close();
  return g.getImageData(0, 0, c.width, c.height);
}
