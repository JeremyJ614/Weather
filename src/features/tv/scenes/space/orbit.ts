import type { Flow } from "@/lib/targetfilm/flow";
import {
  FULL_VS,
  RAY,
  program,
  viewTo,
  type GL,
  type V3,
  type View,
} from "./gl";

/** The country at night from orbit: city lights, and radar's storms standing up off the ground. */
const MIX = `in vec2 v; out vec4 o; uniform sampler2D uA, uB, uF; uniform vec2 uPx; uniform float uK, uMoves;
float one(sampler2D t, vec2 p){ vec2 q = step(vec2(0.), p) * step(p, vec2(1.)); return texture(t, p).r * q.x * q.y; }
// Ten dBZ and up: under that, a quiet night still has birds, bugs and the ground in it.
float ink(sampler2D t, vec2 p){ return clamp((one(t, p) * 255. - 85.) / 98., 0., 1.); }
float four(sampler2D t, vec2 p){ float s = ink(t, p) * 2., w = 2.; for (int i = 0; i < 8; i++) { float a = float(i) * .7854; float r = i % 2 == 0 ? 2.1 : 1.2; s += ink(t, p + vec2(cos(a), sin(a)) * r * uPx); w += 1.; } return s / w; }
void main(){ vec2 u = v * .5 + .5; vec2 f = texture(uF, u).rg * uMoves; float a = four(uA, u - f * uK), b = four(uB, u + f * (1. - uK)); o = vec4(mix(a, b, uK), 0., 0., 1.); }`;

const ORBIT = `in vec2 v; out vec4 o; ${RAY}
uniform sampler2D uWorld, uUs, uRad; uniform sampler3D uN; uniform vec4 uBox, uUsBox, uFl[4]; uniform float uT, uSteps, uDawn, uCloud; uniform vec3 uMoon, uSun;
const float PI = 3.14159265, H = .0165;
float h21(vec2 p){ p = fract(p * vec2(234.34, 435.345)); p += dot(p, p + 34.23); return fract(p.x * p.y); }
vec2 merc(vec3 n){ float lat = asin(clamp(n.y, -1., 1.)); return vec2(atan(n.x, n.z) / (2. * PI) + .5, .5 - log(tan(PI / 4. + lat / 2.)) / (2. * PI)); }
vec2 inBox(vec2 m, vec4 b){ return (m - b.xy) / (b.zw - b.xy); }
float rain(vec3 n){ vec2 u = inBox(merc(n), uBox); if (u.x < 0. || u.y < 0. || u.x > 1. || u.y > 1.) return 0.; return texture(uRad, u).r; }
float top(float r){ return smoothstep(.02, .75, r) * .82 + .18 * smoothstep(.0, .06, r); }
vec3 stars(vec3 d){ vec3 c = vec3(0.); vec2 q = vec2(atan(d.z, d.x), asin(clamp(d.y, -1., 1.))) * 60.;
  for (int i = 0; i < 2; i++) { vec2 g = floor(q), f = fract(q) - .5; float r = h21(g + float(i) * 17.); vec2 at = (vec2(h21(g + 3.1), h21(g + 7.7)) - .5) * .7;
    c += smoothstep(.09, 0., length(f - at)) * step(.88, r) * (.3 + .7 * h21(g + 1.7)); q *= 1.9; } return c; }
void main(){
  vec3 d = ray(v), e = uEye; float b = dot(e, d), c2 = dot(e, e), near = sqrt(max(0., c2 - b * b));
  float disc = b * b - c2 + 1.; vec3 lim = normalize(e + d * max(0., -b));
  float day = pow(clamp(dot(lim, uSun) * .5 + .5, 0., 1.), 7.) * uDawn;
  vec3 col = stars(d) * smoothstep(1.0, 1.03, near) * (1. - day * .8); float h = near - 1.;
  // The glow of the air itself: a thin green line, a red haze over it, blue close to the ground.
  if (b < 0.) { col += vec3(.14, .34, .2) * exp(-pow((h - .017) / .0052, 2.)) * .5 + vec3(.3, .1, .07) * exp(-pow((h - .032) / .013, 2.)) * .22;
    col += vec3(.12, .3, .85) * exp(-max(0., h) * 150.) * .5 * smoothstep(-.02, 0., h);
    col += (vec3(1., .5, .16) * exp(-max(0., h) * 85.) * 1.5 + vec3(.25, .45, 1.) * exp(-max(0., h) * 26.) * .55) * day * smoothstep(-.004, .002, h); }
  float tS = 1e5;
  if (disc > 0. && b < 0.) {
    tS = -b - sqrt(disc); vec3 n = e + d * tS; vec2 m = merc(n); vec2 ll = vec2(m.x, .5 - asin(clamp(n.y, -1., 1.)) / PI);
    vec3 g = texture(uWorld, ll).rgb; vec2 u = inBox(m, uUsBox); vec2 q = smoothstep(vec2(0.), vec2(.05), u) * smoothstep(vec2(1.), vec2(.95), u); float w = q.x * q.y;
    if (w > 0.) g = mix(g, texture(uUs, u, -1.4).rgb, w);
    float li = smoothstep(.1, .62, max(g.r, g.g) - g.b * .5); vec3 gl0 = textureLod(uUs, clamp(u, 0., 1.), 3.6).rgb * w; float halo = max(0., max(gl0.r, gl0.g) - gl0.b * .8);
    float r0 = rain(n); vec2 id = floor(u * vec2(900., 500.)); float sp = h21(id);
    float beat = .88 + .12 * sin(uT * (2. + 7. * sp) + sp * 60.); beat *= mix(1., .35 + .65 * step(.35, fract(sin(floor(uT * 7. + sp * 9.) * 12.9 + sp * 78.) * 43758.5)), smoothstep(.45, .8, r0));
    float mu = max(0., -dot(n, d));
    vec3 s = g * vec3(.42, .62, 1.05) * .34 * (1. - li) + mix(vec3(1., .72, .38), vec3(1., .93, .78), li) * li * 2.3 * beat + vec3(1., .6, .26) * halo * .75;
    s += vec3(.035, .06, .11) * max(0., dot(n, uMoon)) * .5;
    float rim = pow(1. - mu, 4.); s = s * mix(.12, 1., smoothstep(0., .3, mu)) + vec3(.1, .24, .6) * rim * .5 + vec3(1., .5, .2) * rim * day * .9;
    for (int i = 0; i < 4; i++) s += vec3(.55, .66, 1.) * uFl[i].w * exp(-dot(n - uFl[i].xyz, n - uFl[i].xyz) * 1500.) * .4;
    col = mix(col, s, smoothstep(0., .004, disc));
  }
  // Storms: walk the thin shell of air over the ground, adding cloud where radar has rain.
  float ds = b * b - c2 + (1. + H) * (1. + H);
  if (ds > 0. && b < 0.) {
    float t0 = max(0., -b - sqrt(ds)), t1 = min(tS, -b + sqrt(ds)), N = uSteps, dt = (t1 - t0) / N; float t = t0 + dt * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))), k = 0.; vec3 c = vec3(0.);
    if (t1 - t0 < .5) for (float i = 0.; i < 48.; i++) {
      if (i >= N || k > .97) break; vec3 p = e + d * t; float r = length(p); vec3 n = p / r; float z = (r - 1.) / H; float R = rain(n);
      if (R > .008) {
        vec3 q = p * 26. + vec3(uT * .004, 0., 0.); float no = texture(uN, q).g * .5 + texture(uN, q * 2.7).g * .32 + texture(uN, q * 6.1).g * .18;
        float T = top(R) * (.55 + .75 * no); float den = smoothstep(T, T - .3, z) * smoothstep(.0, .16, R + (no - .5) * .16);
        if (den > .01) {
          float T2 = top(rain(normalize(n + uMoon * .012))); float lit = clamp(.42 + (z - T2 * .8) * 1.5 + (no - .5) * 1.1, 0., 1.);
          vec3 x = mix(vec3(.04, .06, .12), vec3(.66, .75, .94), lit * lit * lit) * (.7 + .4 * z);
          // Towns under thin cloud warm it from below.
          vec2 u = inBox(merc(n), uUsBox); vec3 g = textureLod(uUs, clamp(u, 0., 1.), 4.).rgb; x += vec3(1., .66, .32) * max(0., max(g.r, g.g) - g.b * .7) * (1. - z) * .55;
          for (int j = 0; j < 4; j++) { vec3 w = p - uFl[j].xyz; x += vec3(.72, .8, 1.) * uFl[j].w * exp(-dot(w, w) * 3200.) * 4.2 * (.4 + no); }
          x += vec3(1., .55, .28) * day * .6 * z;
          float a = (1. - exp(-den * dt * 190.)) * uCloud; c += (1. - k) * a * x; k += (1. - k) * a;
        }
      }
      t += dt;
    }
    col = col * (1. - k) + c;
  }
  col = 1. - exp(-col * 1.55);
  o = vec4(pow(col, vec3(.94)) + (h21(v * 311. + uT) - .5) / 200., 1.);
}`;

export type Night = { w: number; h: number; px: Uint8Array };
export const onGlobe = (lon: number, lat: number, r = 1): V3 => {
  const [a, b] = [(lon * Math.PI) / 180, (lat * Math.PI) / 180];
  return [
    Math.sin(a) * Math.cos(b) * r,
    Math.sin(b) * r,
    Math.cos(a) * Math.cos(b) * r,
  ];
};

export function makeOrbit(
  gl: GL,
  pics: { world: ImageBitmap; us: ImageBitmap },
  frames: Night[],
  flows: (Flow | null)[],
  noise: WebGLTexture | null,
  box: number[],
  usBox: number[],
) {
  const p = program(gl, FULL_VS, ORBIT);
  const blend = program(gl, FULL_VS, MIX);
  const none = gl.createVertexArray();
  const smooth = (t: WebGLTexture | null, mips = false) => {
    for (const q of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
      gl.texParameteri(gl.TEXTURE_2D, q, gl.CLAMP_TO_EDGE);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return t;
  };
  const fresh = () => {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    return t;
  };
  const pic = (b: ImageBitmap) => {
    const t = fresh();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, b);
    gl.generateMipmap(gl.TEXTURE_2D);
    return smooth(t, true);
  };
  const world = pic(pics.world);
  const us = pic(pics.us);
  const shots = frames.map((f) => {
    const t = fresh();
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.R8,
      f.w,
      f.h,
      0,
      gl.RED,
      gl.UNSIGNED_BYTE,
      f.px,
    );
    return smooth(t);
  });
  // Half floats blend smoothly on every phone; full ones don't.
  const ways = flows.map((f) => {
    if (!f) return null;
    const t = fresh();
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RG16F,
      f.w,
      f.h,
      0,
      gl.RG,
      gl.FLOAT,
      f.d,
    );
    return smooth(t);
  });
  const { w, h } = frames[0];
  const now = fresh();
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
  smooth(now);
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(
    gl.FRAMEBUFFER,
    gl.COLOR_ATTACHMENT0,
    gl.TEXTURE_2D,
    now,
    0,
  );
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return {
    draw(
      view: View,
      o: {
        at: number;
        t: number;
        dawn: number;
        cloud: number;
        steps: number;
        moon: V3;
        sun: V3;
        flashes: { p: V3; a: number }[];
      },
    ) {
      const i = Math.max(0, Math.min(shots.length - 1, Math.floor(o.at)));
      const j = Math.min(shots.length - 1, i + 1);
      const { width: W, height: H } = gl.canvas;
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.bindVertexArray(none);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.viewport(0, 0, w, h);
      blend.use();
      blend.tex("uA", 0, shots[i]);
      blend.tex("uB", 1, shots[j]);
      blend.tex("uF", 2, ways[i] ?? shots[i]);
      blend.set("uMoves", ways[i] && i !== j ? 1 : 0);
      blend.set("uK", Math.max(0, Math.min(1, o.at - i)));
      blend.set("uPx", [1 / w, 1 / h]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, W, H);
      p.use();
      viewTo(p, view);
      p.tex("uWorld", 0, world);
      p.tex("uUs", 1, us);
      p.tex("uRad", 2, now);
      p.tex("uN", 3, noise, gl.TEXTURE_3D);
      p.set("uBox", box);
      p.set("uUsBox", usBox);
      p.set("uT", o.t);
      p.set("uSteps", o.steps);
      p.set("uDawn", o.dawn);
      p.set("uCloud", o.cloud);
      p.set("uMoon", o.moon);
      p.set("uSun", o.sun);
      for (let k = 0; k < 4; k++) {
        const f = o.flashes[k];
        p.set(`uFl[${k}]`, f ? [...f.p, f.a] : [0, 9, 0, 0]);
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}
