/*
  A real-time lightning storm drawn by one fragment shader: bolts that grow down from the clouds
  with branches and a glow, a storm sky that lights up from the strike, and strikes on a random
  timer or wherever you tap. Written for this site; the look follows React Bits' Lightning
  (hue, intensity, speed and size are the same four controls).
*/
import { dprFor, loop, watchSize, type Ctx, type Scene } from "../stage";
import { loseContext, program } from "./gl";

export type LightningOpts = {
  /** 0 to 360. */
  hue: number;
  /** 0.2 to 2. */
  intensity: number;
  /** 0.2 to 3: how often it strikes and how fast the clouds drift. */
  speed: number;
  /** 0.5 to 3: how jagged the bolts are. */
  size: number;
  /** Strikes on its own. */
  auto: boolean;
};
export const LIGHTNING_DEFAULTS: LightningOpts = {
  hue: 215,
  intensity: 1,
  speed: 1,
  size: 1,
  auto: true,
};

export type Lightning = Scene & {
  set<K extends keyof LightningOpts>(k: K, v: LightningOpts[K]): void;
  /** A strike now, at `x` (0 left to 1 right) or anywhere. */
  strike(x?: number): void;
};

const VS = `attribute vec2 aPosition; void main(){ gl_Position = vec4(aPosition, 0., 1.); }`;

const FS = `
precision highp float;
uniform vec2 uRes;
uniform float uTime, uHue, uIntensity, uSize, uSky;
uniform vec4 uA; // strike 1: x, seed, flash, growth
uniform vec4 uB; // strike 2 (a smaller one further back)

float h(float n){ return fract(sin(n * 127.1) * 43758.5453); }
float n1(float x){ float i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(h(i), h(i + 1.), f); }
float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 4; i++){ s += a * n2(p); p = p * 2.03 + 11.7; a *= .5; } return s; }
vec3 hsv(float hh, float s, float v){
  vec3 k = clamp(abs(mod(hh * 6. + vec3(0., 4., 2.), 6.) - 3.) - 1., 0., 1.);
  return v * mix(vec3(1.), k, s);
}
// How far the bolt wanders sideways at height y: three octaves of 1D noise, so it zigzags like a real one.
float wander(float y, float seed){
  return (n1(y * 2.6 * uSize + seed) - .5) * .85 + (n1(y * 7.5 * uSize + seed * 1.3) - .5) * .34 + (n1(y * 21. * uSize + seed * 2.1) - .5) * .1;
}
// One strike: returns glow (rgb) from the main bolt and one fading branch.
vec3 bolt(vec2 p, vec4 s, float sc, vec3 tint){
  float fl = s.z; if (fl <= .001) return vec3(0.);
  float reach = 1.05 - s.w * 2.3;
  float vis = smoothstep(reach, reach + .1, p.y);
  float x = s.x + wander(p.y, s.y) * sc;
  float d = abs(p.x - x);
  float core = .0032 / (d + .0032);
  float halo = .05 / (d + .05) * .3;
  float by = .32 + h(s.y) * .3;
  float bx = s.x + wander(by, s.y) * sc;
  float dir = h(s.y + 3.) > .5 ? 1. : -1.;
  float t = by - p.y;
  float bm = bx + dir * t * .6 + (n1(p.y * 9. * uSize + s.y + 5.) - .5) * .22 * sc;
  float bd = abs(p.x - bm);
  float bf = smoothstep(0., .1, t) * (1. - smoothstep(.12, .7, t)) * smoothstep(reach, reach + .1, p.y);
  float branch = (.0022 / (bd + .0022) + .04 / (bd + .04) * .18) * bf;
  float on = (core + halo) * vis + branch * .8;
  vec3 col = mix(tint, vec3(1.), clamp(core * vis * 1.2, 0., 1.));
  return col * on * fl * sc;
}
void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 p = (uv * 2. - 1.) * vec2(uRes.x / uRes.y, 1.);
  vec3 tint = hsv(uHue / 360., .62, 1.);
  // The storm sky: slow cloud banks, dark until a strike lights them from where it hit.
  vec2 q = vec2(p.x * .9 + uTime * .02, p.y * 1.5 - uTime * .012);
  float cl = fbm(q * 1.2) * .65 + fbm(q * 2.6 + 4.) * .35;
  cl = smoothstep(.25, .85, cl);
  float lit = uSky * (.5 + .5 * smoothstep(-1., 1., p.y)) + uA.z * exp(-pow((p.x - uA.x) * .75, 2.)) * 1.4 + uB.z * exp(-pow((p.x - uB.x) * 1.1, 2.)) * .7;
  vec3 base = mix(vec3(.012, .016, .03), vec3(.05, .06, .1), cl);
  vec3 sky = base + tint * cl * (lit * .55 * uIntensity + .02) + vec3(.6) * cl * lit * .08;
  float vig = 1. - .35 * dot(uv - .5, uv - .5) * 2.;
  vec3 col = sky * vig + bolt(p, uA, 1., tint) * uIntensity + bolt(p, uB, .55, tint) * uIntensity * .6;
  col = 1. - exp(-col * 1.35);
  gl_FragColor = vec4(col, 1.);
}`;

type Strike = { x: number; seed: number; at: number; scale: number };

/** The flash after a strike begins: a fast flicker (bright, gap, bright again), then a long fade. */
function envelope(age: number) {
  if (age < 0) return 0;
  if (age < 0.07) return 1;
  if (age < 0.13) return 0.25;
  if (age < 0.22) return 0.95;
  return Math.exp(-(age - 0.22) * 4.2);
}

export async function mount(
  el: HTMLElement,
  { tier, reduced }: Ctx,
  opts: Partial<LightningOpts> = {},
  config: { interactive?: boolean } = {},
): Promise<Lightning> {
  const o: LightningOpts = { ...LIGHTNING_DEFAULTS, ...opts };
  const cv = document.createElement("canvas");
  cv.style.cssText = `position:absolute;inset:0;width:100%;height:100%;display:block;${config.interactive === false ? "pointer-events:none;" : "touch-action:pan-y;cursor:pointer;"}`;
  el.prepend(cv);
  const gl = cv.getContext("webgl", {
    antialias: false,
    alpha: false,
    powerPreference: "low-power",
  });
  if (!gl) {
    cv.remove();
    throw new Error("no webgl");
  }
  const prog = program(gl, VS, FS);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]),
    gl.STATIC_DRAW,
  );
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  prog.bind();

  let clock = 0;
  let strikes: Strike[] = [];
  let nextAt = 0.6;
  const fresh = (x?: number, scaleBy = 1): Strike => ({
    x: x === undefined ? (Math.random() * 2 - 1) * 0.8 : x,
    seed: Math.random() * 100,
    at: clock,
    scale: scaleBy,
  });
  if (reduced) strikes = [{ x: 0.1, seed: 12.7, at: 0, scale: 1 }];

  const draw = (t: number) => {
    const aspect = w / h;
    const slot = (s: Strike | undefined, still: boolean) => {
      if (!s) return [0, 0, 0, 0] as const;
      const age = still ? 0.06 : t - s.at;
      return [
        s.x * aspect,
        s.seed,
        envelope(age) * s.scale,
        Math.min(1, still ? 1 : age / 0.1),
      ] as const;
    };
    const a = slot(strikes[strikes.length - 1], reduced);
    const b = slot(strikes[strikes.length - 2], reduced);
    // The sky keeps a little of the last flash, and now and then flickers on its own far away.
    const last = strikes[strikes.length - 1];
    const sky = reduced
      ? 0.25
      : (last ? Math.exp(-(t - last.at) * 1.6) * 0.35 : 0) +
        Math.max(0, Math.sin(t * 0.9) * Math.sin(t * 2.3 + 1)) ** 6 * 0.18;
    const u = prog.u;
    gl.uniform2f(u.uRes, w, h);
    gl.uniform1f(u.uTime, reduced ? 3 : t);
    gl.uniform1f(u.uHue, o.hue);
    gl.uniform1f(u.uIntensity, o.intensity);
    gl.uniform1f(u.uSize, o.size);
    gl.uniform1f(u.uSky, sky);
    gl.uniform4f(u.uA, ...a);
    gl.uniform4f(u.uB, ...b);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  // The shader is the cost, so it draws at a fraction of the screen's pixels on weaker phones.
  const scale = tier === "low" ? 0.5 : tier === "mid" ? 0.7 : 0.9;
  let w = 1;
  let h = 1;
  const stopSize = watchSize(el, (cw, ch) => {
    const d = dprFor(tier) * scale;
    w = Math.max(2, Math.round(cw * d));
    h = Math.max(2, Math.round(ch * d));
    cv.width = w;
    cv.height = h;
    gl.viewport(0, 0, w, h);
    if (reduced) draw(clock);
  });

  const frame = (_t: number, dt: number) => {
    clock += dt * o.speed;
    strikes = strikes.filter((s) => clock - s.at < 2.4).slice(-2);
    if (o.auto && clock >= nextAt) {
      strikes.push(fresh());
      // Now and then a second, smaller strike right behind the first.
      if (Math.random() < 0.3) strikes.unshift(fresh(undefined, 0.6));
      nextAt = clock + 2.4 + Math.random() * 3.4;
    }
    draw(clock);
  };
  const lp = reduced ? null : loop(frame);

  const tap = (e: PointerEvent) => {
    const r = el.getBoundingClientRect();
    api.strike(((e.clientX - r.left) / r.width) * 2 - 1);
  };
  if (config.interactive !== false) cv.addEventListener("pointerdown", tap);

  const api: Lightning = {
    set(k, v) {
      (o[k] as LightningOpts[typeof k]) = v;
      if (reduced) draw(clock);
    },
    strike(x) {
      const px = x === undefined ? undefined : (x * w) / h;
      strikes = reduced ? [fresh(px)] : [...strikes.slice(-1), fresh(px)];
      if (reduced) draw(clock);
    },
    pause(p) {
      lp?.pause(p);
    },
    dispose() {
      lp?.stop();
      stopSize();
      cv.removeEventListener("pointerdown", tap);
      gl.deleteBuffer(buf);
      loseContext(gl);
      cv.remove();
    },
  };
  if (reduced) draw(clock);
  return api;
}
