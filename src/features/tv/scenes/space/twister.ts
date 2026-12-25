import {
  FULL_VS,
  RAY,
  program,
  viewTo,
  type GL,
  type V3,
  type View,
} from "./gl";

/**
 * A tornado under its storm (upgrade 12.3): a cloud ceiling that turns around the tornado with a
 * strip of clear light at the horizon, rain beside it, and the tornado itself, a real volume of
 * dust and cloud marched through pixel by pixel. All of it is math and one small noise file, so it
 * looks the same on every device and every take.
 */
const FB = `uniform sampler3D uN;
float fb(vec3 p){ return texture(uN, p).r * .56 + texture(uN, p * 2.17 + .31).r * .28 + texture(uN, p * 4.7 + .7).r * .16; }
mat2 turn(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }`;

const SKY_FS = `in vec2 v; out vec4 o; ${RAY} ${FB}
uniform vec3 uTor, uHot, uHaze, uDark, uLight; uniform float uT, uBase, uFlash, uWide, uRain;
float base(float r){ return uBase - .34 * exp(-r * r / (1.3 + uWide * 6.)) * uBase; }
void main(){
  vec3 d = ray(v);
  float az = dot(normalize(d.xz + 1e-5), normalize(uLight.xz));
  float slot = smoothstep(-.55, 1., az);
  vec3 hor = mix(uHaze, uHot, slot * slot);
  float up = d.y;
  vec3 c = hor * (1. - .5 * smoothstep(0., .2, up)) + uHot * .35 * slot * exp(-abs(up) * 22.);
  float h = uEye.y - uTor.y, under = smoothstep(uBase + .5, uBase - .1, h);
  if (up > .002 && under > 0.) {
    float H = uBase, t = 0., r = 0.; vec2 q = vec2(0);
    for (int i = 0; i < 4; i++) { t = max(0., H - h) / up; q = uEye.xz + d.xz * t - uTor.xz; r = length(q); H = base(r); }
    float n = 0., w = 0.;
    for (int i = 0; i < 2; i++) {
      float ph = fract(uT * .045 + float(i) * .5), k = 1. - abs(ph * 2. - 1.);
      vec2 p = turn((ph - .5) * 7. / (.55 + r * .75)) * q;
      float f = fb(vec3(p * .085, float(i) * .4 + uT * .004));
      f = mix(f, fb(vec3(p * .3, .2 + uT * .007)), .38);
      n += f * k; w += k;
    }
    n /= w;
    float a = atan(q.y, q.x);
    float bands = .5 + .5 * sin(a * 3. + r * 2.6 - uT * .22 + n * 5.);
    float meso = exp(-r * r / 9.);
    float body = n * (.74 + .4 * bands * meso);
    vec3 cl = mix(uDark, uHaze * .82, smoothstep(.28, .92, body));
    cl += uHot * .3 * slot * smoothstep(3., 20., t) * n;
    cl *= .55 + .5 * smoothstep(0., 2.4, r) + .1;
    cl += vec3(.62, .72, 1.) * uFlash * (.25 + n * 1.1) * exp(-r * .1);
    float far = exp(-pow(t / 26., 1.7)) * under;
    c = mix(c, cl, far);
  }
  // Rain hangs beside the tornado, to the north and east of it.
  vec2 rc = uTor.xz + vec2(2.6, -5.2) - uEye.xz;
  vec2 dd = normalize(d.xz + 1e-5);
  float along = dot(rc, dd), miss = abs(dot(rc, vec2(-dd.y, dd.x)));
  if (along > 0. && up > -.05) {
    float sheet = exp(-miss * miss / 9.) * uRain;
    float st = texture(uN, vec3(atan(dd.y, dd.x) * 3.2, up * .5 + uT * .05, .3)).r;
    c = mix(c, uHaze * .5 + uDark * .4, sheet * (.62 + .4 * st) * smoothstep(.5, .02, up));
  }
  c += vec3(.5, .6, .9) * uFlash * .08;
  o = vec4(sqrt(max(c, 0.)), 1.);
}`;

const TOR_VS = `layout(location=0) in vec2 aP; uniform mat4 uVP; uniform vec3 uTor, uSide, uNear; uniform float uR, uTop; out vec3 w;
// The square stands on the near side of the tornado, so the ground under its dust never cuts it.
void main(){ w = uTor + uSide * aP.x * uR * 1.5 + uNear + vec3(0., aP.y < 0. ? -uR : uTop * 2.4, 0.); gl_Position = uVP * vec4(w, 1.); }`;
const TOR_FS = `in vec3 w; out vec4 o; uniform vec3 uEye, uTor, uLight, uHot, uHaze, uDark, uSoil; ${FB}
uniform float uR, uTop, uT, uW, uDust, uFlash, uFogD, uGo;
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main(){
  vec3 ro = uEye - uTor, rd = normalize(w - uEye);
  float a = dot(rd.xz, rd.xz), b = dot(ro.xz, rd.xz), q0 = dot(ro.xz, ro.xz) - uR * uR, ds = b * b - a * q0;
  if (ds <= 0.) discard;
  float s = sqrt(ds), t0 = max((-b - s) / a, 0.), t1 = (-b + s) / a;
  if (rd.y < 0.) t1 = min(t1, -ro.y / rd.y + .01);
  if (t1 <= t0) discard;
  const int N = 38;
  float dt = (t1 - t0) / float(N), t = t0 + dt * hash(gl_FragCoord.xy + fract(uT) * 7.);
  vec3 c = vec3(0.); float A = 0.;
  for (int i = 0; i < N; i++, t += dt) {
    vec3 p = ro + rd * t;
    float y = p.y / uTop;
    if (y < -.03 || y > 1.) continue;
    float yy = clamp(y, 0., 1.);
    vec2 bend = vec2(sin(yy * 2.7 + uT * .42) - sin(uT * .42), cos(yy * 2.1 + uT * .31) - cos(uT * .31)) * uTop * (.075 - uW * .06);
    vec2 q = p.xz - bend;
    float r = length(q);
    float rad = uW * (.66 + .5 * yy) + uTop * .46 * pow(yy, 3.) + uW * .2 * exp(-yy * 16.);
    vec2 sp = turn(uT * 2.3) * q;
    float n = fb(vec3(sp / (rad + .05) * .23, y * 1.1 - uT * .1));
    n = mix(n, fb(vec3(sp / (rad + .05) * .62, y * 2.7 - uT * .22)), .42);
    float strands = .5 + .5 * sin(atan(sp.y, sp.x) * 5. + y * 15. - uT * 1.4 + n * 6.);
    float body = smoothstep(1.03, .72, r / rad + (n - .5) * .72 + strands * .1) * smoothstep(.98, .5, y) * uGo;
    float dr = uW * 1.35 + .1 + .1 * uDust;
    vec2 dq = turn(uT * 1.5) * p.xz;
    float m = fb(vec3(dq / dr * .3, p.y * 1.9 - uT * .16));
    float yd = max(p.y, 0.) / (.13 + uW * .85);
    m = mix(m, fb(vec3(dq / dr * .85, p.y * 4. - uT * .3)), .35);
    float dust = smoothstep(1.02, .25, length(vec2(r / dr * .6, yd)) + (m - .5) * 1.5) * uDust;
    float den = body * 5. / (rad + .06) + dust * 3.4 / dr;
    if (den < .02) continue;
    vec2 nn = r > .001 ? q / r : vec2(0.);
    float l = .5 + .5 * dot(nn, normalize(uLight.xz));
    l = l * l * smoothstep(.0, 1., r / rad * .8 + .2);
    vec3 col = mix(uDark * .55, uHaze * .95 + uHot * .42, l * .82 + .1);
    col *= .3 + 1.25 * n + .22 * strands;
    col = mix(col, uSoil * (.34 + 1.05 * l + .25 * m), clamp(dust / (dust + body + .001), 0., 1.) * .85);
    col = mix(col, uDark * .8, smoothstep(.72, 1., y) * .5);
    col += vec3(.6, .7, 1.) * uFlash * .3 * n;
    float k = (1. - exp(-den * dt)) * (1. - A);
    c += col * k; A += k;
    if (A > .985) break;
  }
  float f = exp(-pow(length(ro) / uFogD, 1.6));
  c = mix(uHaze * A, c, f);
  o = vec4(sqrt(max(c / max(A, .001), 0.)) * A, A);
}`;

export type StormLook = {
  /** Where the tornado touches the ground, km. */
  at: V3;
  /** Half the funnel's width at the ground, km. */
  wide: number;
  /** 0 to 1: how much dirt is in the air. */
  dust: number;
  /** 0 to 1: the funnel fades in and out. */
  go: number;
  light: V3;
  hot: V3;
  haze: V3;
  dark: V3;
  soil: V3;
  /** Cloud base above the tornado's ground, km. */
  base: number;
  flash: number;
  rain: number;
  t: number;
  fogKm: number;
};

export function makeStorm(gl: GL, noise: WebGLTexture | null) {
  const sky = program(gl, FULL_VS, SKY_FS);
  const tor = program(gl, TOR_VS, TOR_FS);
  const none = gl.createVertexArray();
  const vao = gl.createVertexArray();
  const vbo = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
    gl.STATIC_DRAW,
  );
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
  const common = (p: typeof sky, v: View, l: StormLook) => {
    p.use();
    viewTo(p, v);
    p.tex("uN", 2, noise, gl.TEXTURE_3D);
    p.set("uTor", l.at);
    p.set("uHot", l.hot);
    p.set("uHaze", l.haze);
    p.set("uDark", l.dark);
    p.set("uLight", l.light);
    p.set("uT", l.t);
    p.set("uFlash", l.flash);
  };
  return {
    /** Everything behind the ground: draw it first. */
    sky(v: View, l: StormLook) {
      common(sky, v, l);
      sky.set("uBase", l.base);
      sky.set("uWide", l.wide);
      sky.set("uRain", l.rain);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.depthMask(false);
      gl.bindVertexArray(none);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null);
      gl.depthMask(true);
    },
    funnel(v: View, l: StormLook) {
      if (l.go <= 0.01) return;
      common(tor, v, l);
      const R = Math.max(l.wide * 2.6 + 0.3, l.base * 0.62 + l.wide * 1.2);
      tor.set("uR", R);
      tor.set("uTop", l.base * 0.8);
      tor.set("uW", l.wide);
      tor.set("uDust", l.dust);
      tor.set("uGo", l.go);
      tor.set("uSoil", l.soil);
      tor.set("uFogD", l.fogKm);
      tor.set("uSide", v.r);
      const fl = Math.hypot(v.f[0], v.f[2]) || 1;
      const away = Math.hypot(v.eye[0] - l.at[0], v.eye[2] - l.at[2]);
      const step = Math.min(R, away * 0.6);
      tor.set("uNear", [(-v.f[0] / fl) * step, 0, (-v.f[2] / fl) * step]);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindVertexArray(vao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindVertexArray(null);
      gl.depthMask(true);
    },
  };
}

/** Thin beams of light standing on the ground, one for each surveyed place. */
export function makeBeams(gl: GL) {
  const p = program(
    gl,
    `layout(location=0) in vec2 aP; layout(location=1) in vec4 aA; layout(location=2) in vec4 aC; uniform mat4 uVP; uniform vec3 uR, uEye; uniform float uTo, uFogD; out vec4 c; out vec2 q;
void main(){ float on = clamp((uTo - aC.w) * 4., 0., 1.); float hit = exp(-max(0., uTo - aC.w) * 1.6); float d = distance(aA.xyz, uEye);
  float w = .006 + d * .0011; float h = aA.w * on * (.55 + .7 * hit);
  vec3 b = aA.xyz + uR * aP.x * w + vec3(0., aP.y * h, 0.); q = aP; c = vec4(aC.rgb, on * (.34 + .9 * hit) * exp(-pow(d / uFogD, 1.6))); gl_Position = uVP * vec4(b, 1.); }`,
    `in vec4 c; in vec2 q; out vec4 o; void main(){ float a = c.a * (1. - abs(q.x)) * pow(1. - q.y, 1.4); o = vec4((c.rgb + a * .35) * a, 0.); }`,
  );
  const vao = gl.createVertexArray();
  const quad = gl.createBuffer();
  const buf = gl.createBuffer();
  let n = 0;
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, 0, 1, 0, -1, 1, 1, 1]),
    gl.STATIC_DRAW,
  );
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
  return {
    /** Each row: x, y, z, height, r, g, b, distance along. */
    fill(rows: Float32Array<ArrayBuffer>) {
      n = rows.length / 8;
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, rows, gl.STATIC_DRAW);
      for (const i of [1, 2]) {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, (i - 1) * 16);
        gl.vertexAttribDivisor(i, 1);
      }
      gl.bindVertexArray(null);
    },
    draw(v: View, to: number, fogKm: number) {
      if (!n) return;
      p.use();
      viewTo(p, v);
      p.set("uTo", to);
      p.set("uFogD", fogKm);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.bindVertexArray(vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
      gl.bindVertexArray(null);
      gl.depthMask(true);
    },
  };
}
