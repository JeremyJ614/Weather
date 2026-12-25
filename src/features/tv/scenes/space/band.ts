import type { Day } from "@/lib/climate/year";
import {
  FULL_VS,
  RAY,
  program,
  viewTo,
  type GL,
  type V3,
  type View,
} from "./gl";

/** The year stands in a ring: how wide, how much a degree lifts, how far it leans outward. */
const R = 30;
const LIFT = 0.17;
const LEAN = 0.62;
const TOP = 105;
export type Ring = ReturnType<typeof ringOf>;
export function ringOf(days: Day[]) {
  const n = days.length;
  const cold = Math.min(...days.map((d) => d.lo));
  const y = (t: number) => 1.6 + (t - cold) * LIFT;
  const turn = (i: number) => (i / (n + 5)) * Math.PI * 2;
  return {
    n,
    turn,
    y,
    /** Where a day's temperature stands in the world. */
    at(i: number, t: number): V3 {
      const a = turn(i);
      const h = y(t);
      const r = R + h * LEAN;
      return [Math.sin(a) * r, h, -Math.cos(a) * r];
    },
    radius: R,
  };
}

const AIR = `in vec2 v; out vec4 o; ${RAY} uniform float uNow, uAll, uT; uniform vec3 uGlow;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main(){ vec3 d = ray(v); vec3 c = mix(vec3(.012, .018, .045), vec3(.004, .006, .018), smoothstep(-.2, .5, d.y));
  vec2 q = vec2(atan(d.z, d.x), d.y) * 46.; vec2 g = floor(q); c += smoothstep(.1, 0., length(fract(q) - .5 - (vec2(h(g + 1.), h(g + 2.)) - .5) * .6)) * step(.93, h(g)) * step(0., d.y) * .7;
  if (d.y < 0.) { float t = -uEye.y / d.y; vec2 p = uEye.xz + d.xz * t; float r = length(p); float a = atan(p.x, -p.y); a = a < 0. ? a + 6.28318 : a;
    float fade = exp(-t * .011); float w = fwidth(r) * 1.2;
    float ring = smoothstep(w, 0., abs(r - ${R.toFixed(1)})) * .5 + smoothstep(w, 0., abs(fract(r / 6. + .5) - .5) * 6.) * .1;
    float m = a / 6.28318 * 12.; float mw = fwidth(m); float tick = smoothstep(mw * 1.4, 0., abs(fract(m + .5) - .5)) * step(mw, .5) * smoothstep(${(R - 9).toFixed(1)}, ${R.toFixed(1)}, r) * smoothstep(${(R + 26).toFixed(1)}, ${(R + 8).toFixed(1)}, r);
    c += vec3(.24, .4, .75) * (ring + tick * .28) * fade;
    float near = exp(-pow((r - ${R.toFixed(1)}) / 7., 2.)); float lit = max(uAll, smoothstep(uNow + .02, uNow - .05, a) * exp(-max(0., uNow - a) * 1.6));
    c += uGlow * near * lit * .16 * fade; }
  o = vec4(c + (h(v * 71. + uT) - .5) / 200., 1.); }`;

const VS = `layout(location=0) in vec4 a; layout(location=1) in vec4 b; uniform mat4 uVP; uniform float uT, uNow, uFlip, uLive;
out vec3 w; out float k, day, temp; 
void main(){ float ang = a.x, y = a.y; float age = clamp((uNow - ang) * 9., 0., 1.);
  float fl = sin(ang * 21. - uT * 1.9) * .34 + sin(ang * 9. + uT * 1.1) * .4; fl *= mix(1.6, 1., age) * uLive;
  float r = ${R.toFixed(1)} + y * ${LEAN} + fl; y += sin(ang * 14. - uT * 1.6) * .22 * uLive;
  w = vec3(sin(ang) * r, y, -cos(ang) * r); k = a.z; day = ang; temp = a.w; vec3 p = w; if (uFlip > .5) p.y = -p.y; gl_Position = uVP * vec4(p, 1.); }`;
const FS = `in vec3 w; in float k, day, temp; out vec4 o; uniform vec3 uEye, uC[7]; uniform float uNow, uFlip, uT, uA;
vec3 ramp(float t){ float s[7] = float[7](0., 20., 40., 55., 70., 85., 100.); vec3 c = uC[0]; for (int i = 0; i < 6; i++) c = mix(c, uC[i + 1], smoothstep(s[i], s[i + 1], t)); return c; }
void main(){ if (day > uNow) discard; vec3 e = uEye; if (uFlip > .5) e.y = -e.y;
  vec3 n = normalize(cross(dFdx(w), dFdy(w))); vec3 v = normalize(e - w); if (dot(n, v) < 0.) n = -n;
  vec3 c = ramp(temp); vec3 l = normalize(vec3(.35, .8, .5)); float dif = .5 + .5 * dot(n, l); float sp = pow(max(0., dot(reflect(-l, n), v)), 26.);
  float fr = pow(1. - max(0., dot(n, v)), 2.6); float edge = smoothstep(.09, 0., k) + smoothstep(.91, 1., k);
  float silk = .5 + .5 * sin(k * 46. + sin(day * 30.) * 1.6 + day * 16. - uT * 1.4);
  float flow = pow(.5 + .5 * sin(day * 8. - uT * 2.2 + k * 1.5), 10.);
  float head = exp(-(uNow - day) * 26.);
  vec3 x = c * (.26 + .62 * dif) + c * silk * .1 + vec3(1.) * sp * .5 + mix(c, vec3(1.), .4) * (edge * .62 + fr * .34 + flow * .2) + vec3(1.) * head * .8;
  float a = clamp(.8 + edge * .2 + fr * .2, 0., 1.) * uA; if (uFlip > .5) { a *= .2 * exp(-w.y * .12); }
  o = vec4(x * a, a); }`;
/** Drops, flakes and the rings they leave: one square each, turned to the camera or laid on the floor. */
const DV = `layout(location=0) in vec4 a; layout(location=1) in vec4 b; uniform mat4 uVP; uniform vec3 uR, uU; uniform float uT, uNow, uAll;
out vec2 q; out float al, kind; 
void main(){ vec2 c = vec2(float(gl_VertexID % 2), float((gl_VertexID / 2) % 2)) * 2. - 1.; if (gl_VertexID % 6 == 3) c = vec2(1., -1.); if (gl_VertexID % 6 == 4) c = vec2(1., 1.); if (gl_VertexID % 6 == 5) c = vec2(-1., 1.);
  if (gl_VertexID % 6 == 0) c = vec2(-1., -1.); if (gl_VertexID % 6 == 1) c = vec2(1., -1.); if (gl_VertexID % 6 == 2) c = vec2(-1., 1.);
  float ang = a.x, r = a.y, y0 = a.z; kind = b.x; float ph = b.y, amt = b.z; float on = step(ang, uNow); float age = (uNow - ang);
  float show = on * max(uAll * .75, exp(-age * 1.9)); vec3 p; q = c;
  float sp = kind < .5 ? 1.35 : .22; float f = fract(uT * sp + ph);
  vec3 base = vec3(sin(ang) * r, 0., -cos(ang) * r);
  if (kind < 1.5) { float y = y0 * (1. - f * f * (kind < .5 ? 1. : 0.) - (kind < .5 ? 0. : f)); if (kind > .5) { base.x += sin(uT * .8 + ph * 40.) * .5; base.z += cos(uT * .7 + ph * 31.) * .5; }
    p = base + vec3(0., y, 0.); vec2 s = kind < .5 ? vec2(.055, .62) : vec2(.17); p += uR * c.x * s.x + vec3(0., 1., 0.) * c.y * s.y * (kind < .5 ? 1. : 0.) + uU * c.y * s.y * (kind < .5 ? 0. : 1.); al = show * smoothstep(0., .1, f) * smoothstep(1., .85, f); }
  else { float s = amt * (.5 + .5 * smoothstep(0., .25, age)); p = base + vec3(c.x * s, .02, c.y * s); al = on * max(uAll, exp(-age * 1.3)); }
  gl_Position = uVP * vec4(p, 1.); }`;
const DF = `in vec2 q; in float al, kind; out vec4 o; uniform vec3 uRain, uSnow; uniform float uT;
void main(){ float d = length(q); float a; vec3 c = kind < .5 || abs(kind - 2.) < .1 ? uRain : uSnow;
  if (kind < 1.5) a = kind < .5 ? smoothstep(1., .2, abs(q.x)) * smoothstep(1., .1, abs(q.y)) * .9 : smoothstep(1., .1, d) * .9;
  else a = smoothstep(1., .0, d) * .3 + smoothstep(.12, 0., abs(d - .82)) * .5;
  a *= al; o = vec4(c * a, a * .35); }`;

export function makeBand(
  gl: GL,
  days: Day[],
  colors: { ramp: V3[]; rain: V3; snow: V3 },
) {
  const ring = ringOf(days);
  const air = program(gl, FULL_VS, AIR);
  const band = program(gl, VS, FS);
  const wet = program(gl, DV, DF);
  const none = gl.createVertexArray();
  const cat = (l: number[], i: number) => {
    const at = Math.max(0, Math.min(l.length - 1, i));
    const a = Math.floor(at);
    const f = at - a;
    const p = (k: number) => l[Math.max(0, Math.min(l.length - 1, k))];
    // A smooth curve through every day's own value.
    const [p0, p1, p2, p3] = [p(a - 1), p(a), p(a + 1), p(a + 2)];
    return (
      p1 +
      0.5 *
        f *
        (p2 -
          p0 +
          f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0)))
    );
  };
  // Each day leans a little toward its neighbors, so the ribbon flows; the numbers on screen are exact.
  const flow = (l: number[]) =>
    l.map((x, i) => (x * 2 + (l[i - 1] ?? x) + (l[i + 1] ?? x)) / 4);
  const his = flow(days.map((d) => d.hi));
  const los = flow(days.map((d) => d.lo));
  const ACROSS = 8;
  const FINE = 5;
  const cols = (days.length - 1) * FINE + 1;
  const v = new Float32Array(cols * (ACROSS + 1) * 4);
  for (let c = 0; c < cols; c++) {
    const i = c / FINE;
    const lo = cat(los, i);
    const hi = Math.max(lo + 1.5, cat(his, i));
    for (let k = 0; k <= ACROSS; k++) {
      const t = lo + ((hi - lo) * k) / ACROSS;
      v.set(
        [ring.turn(i), ring.y(t), k / ACROSS, Math.min(TOP, t)],
        (c * (ACROSS + 1) + k) * 4,
      );
    }
  }
  const ix = new Uint32Array((cols - 1) * ACROSS * 6);
  let o = 0;
  for (let c = 0; c < cols - 1; c++)
    for (let k = 0; k < ACROSS; k++) {
      const a = c * (ACROSS + 1) + k;
      ix.set(
        [a, a + 1, a + ACROSS + 1, a + 1, a + ACROSS + 2, a + ACROSS + 1],
        o,
      );
      o += 6;
    }
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW);
  // Rain and snow: a few drops for a shower, many for a soaking, and what each leaves on the floor.
  const d: number[] = [];
  const rand = (n: number) => Math.abs(Math.sin(n * 127.1) * 43758.5453) % 1;
  days.forEach((x, i) => {
    const put = (kind: number, n: number, amt: number) => {
      for (let j = 0; j < n; j++) {
        const s = i * 31 + j * 7 + kind * 3;
        const a = ring.turn(i + (rand(s) - 0.5) * 1.4);
        d.push(
          a,
          R + 1 + (rand(s + 1) - 0.4) * 5,
          ring.y(x.lo) + 0.4,
          0,
          kind,
          rand(s + 2),
          amt,
          0,
        );
      }
    };
    const melt = x.snow >= 0.1;
    if (x.rain >= 0.01 && !melt) {
      put(0, Math.min(16, 2 + Math.round(x.rain * 9)), 0);
      d.push(
        ring.turn(i),
        R + 2 + (rand(i) - 0.5) * 3,
        0,
        0,
        2,
        0,
        0.35 + Math.sqrt(x.rain) * 1.5,
        0,
      );
    }
    if (melt) {
      put(1, Math.min(34, 6 + Math.round(x.snow * 5)), 0);
      d.push(ring.turn(i), R + 2, 0, 0, 3, 0, 0.6 + Math.sqrt(x.snow) * 1.1, 0);
    }
  });
  const drops = d.length / 8;
  const dvao = gl.createVertexArray();
  gl.bindVertexArray(dvao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.STATIC_DRAW);
  for (const n of [0, 1]) {
    gl.enableVertexAttribArray(n);
    gl.vertexAttribPointer(n, 4, gl.FLOAT, false, 32, n * 16);
    gl.vertexAttribDivisor(n, 1);
  }
  gl.bindVertexArray(null);
  return {
    ring,
    /** `day`: how far the year has run. `all`: 0 along the way, 1 when the whole year shows at once. */
    draw(view: View, day: number, t: number, all: number, glow: V3) {
      const now = ring.turn(Math.min(days.length - 1, day));
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.disable(gl.CULL_FACE);
      gl.bindVertexArray(none);
      air.use();
      viewTo(air, view);
      air.set("uNow", now);
      air.set("uAll", all);
      air.set("uT", t);
      air.set("uGlow", glow);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.bindVertexArray(vao);
      band.use();
      viewTo(band, view);
      band.set("uNow", now);
      band.set("uT", t);
      band.set("uLive", 1);
      band.set("uA", 1);
      colors.ramp.forEach((c, i) => band.set(`uC[${i}]`, c));
      gl.enable(gl.DEPTH_TEST);
      for (const flip of [1, 0]) {
        band.set("uFlip", flip);
        gl.drawElements(gl.TRIANGLES, ix.length, gl.UNSIGNED_INT, 0);
        if (flip) gl.clear(gl.DEPTH_BUFFER_BIT);
      }
      if (drops) {
        gl.depthMask(false);
        gl.bindVertexArray(dvao);
        wet.use();
        viewTo(wet, view);
        wet.set("uT", t);
        wet.set("uNow", now);
        wet.set("uAll", all);
        wet.set("uRain", colors.rain);
        wet.set("uSnow", colors.snow);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, drops);
        gl.depthMask(true);
      }
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.bindVertexArray(null);
    },
  };
}
