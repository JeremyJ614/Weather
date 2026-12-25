import { FULL_VS, RAY, program, viewTo, type GL, type View } from "./gl";

const GLOBE = `in vec2 v; out vec4 o; ${RAY}
uniform sampler2D uNight, uFire; uniform vec2 uGrid, uCell; uniform float uWeek, uYear, uT, uGlow; uniform vec3 uHot, uMid, uCool;
const float PI = 3.14159265;
float h21(vec2 p){ p = fract(p * vec2(234.34, 435.345)); p += dot(p, p + 34.23); return fract(p.x * p.y); }
float tile(float w, vec2 u){
  vec2 c = vec2(mod(w, uGrid.x), floor(w / uGrid.x));
  vec2 q = vec2(fract(u.x), clamp(u.y, 0., 1.)); q = clamp(q, .6 / uCell, 1. - .6 / uCell);
  return texture(uFire, (c + q) / uGrid).r;
}
float fire(vec2 u){
  float w = floor(uWeek), k = smoothstep(0., 1., uWeek - w);
  float a = tile(min(w, 51.), u), b = tile(min(w + 1., 51.), u);
  return mix(mix(a, b, k), tile(52., u), uYear);
}
vec3 stars(vec3 d){
  vec3 c = vec3(0.); vec2 q = vec2(atan(d.z, d.x), asin(clamp(d.y, -1., 1.))) * 42.;
  for (int i = 0; i < 2; i++) { vec2 g = floor(q), f = fract(q) - .5; float r = h21(g + float(i) * 17.); vec2 at = (vec2(h21(g + 3.1), h21(g + 7.7)) - .5) * .7;
    c += smoothstep(.09, 0., length(f - at)) * step(.86, r) * (.25 + .75 * h21(g + 1.7)) * mix(vec3(.7, .82, 1.), vec3(1., .88, .74), h21(g + 9.)); q *= 1.9; }
  return c;
}
void main(){
  vec3 d = ray(v), e = uEye; float b = dot(e, d), c2 = dot(e, e); float near = sqrt(max(0., c2 - b * b));
  vec3 col = stars(d) * (1. - smoothstep(1.35, 1., near) * step(b, 0.));
  // The thin air around the edge, brighter on the side the sun is about to reach.
  vec3 side = normalize(e + d * max(0., -b)); float sun = pow(clamp(dot(side, normalize(uR * .9 + uU * .55)) * .5 + .5, 0., 1.), 3.);
  float disc = b * b - c2 + 1.;
  float halo = exp(-max(0., near - 1.) * 26.) * step(b, 0.) * smoothstep(.94, 1., near);
  if (disc > 0. && b < 0.) {
    float t = -b - sqrt(disc); vec3 n = e + d * t;
    float lat = asin(clamp(n.y, -1., 1.)), lon = atan(n.x, n.z);
    vec2 u = vec2(lon / (2. * PI) + .5, .5 - lat / PI);
    float mu = max(0., -dot(n, d));
    vec3 g = textureGrad(uNight, u, vec2(dFdx(near), 0.) * .3, vec2(0., dFdy(near)) * .3).rgb;
    float lights = smoothstep(.2, .75, max(g.r, g.g) - g.b * .55);
    vec3 land = g * vec3(.5, .74, 1.2) * .5 + vec3(.002, .006, .016);
    vec3 s = mix(land, land * .4 + vec3(1., .82, .5) * lights * .62, clamp(lights * 1.6, 0., 1.));
    float sz = cos(lat) + .06;
    float f0 = fire(u), wide = 0., soft = 0.;
    for (int i = 0; i < 6; i++) { float a = float(i) * 1.0472 + .3; vec2 r = vec2(cos(a) / sz, sin(a) * 2.) / uCell; soft += fire(u + r * 1.6); wide += fire(u + r * 4.6 + r.yx * .8); }
    soft /= 6.; wide /= 6.;
    // Each place holds many small fires: the more there are, the more of its points are lit.
    vec2 big = u * uCell * vec2(1.7 * max(.2, cos(lat)), 1.7), id = floor(big); float rnd = h21(id + 5.3);
    float dotty = smoothstep(.62, .12, length(fract(big) - .5 - (vec2(h21(id + 1.1), h21(id + 2.2)) - .5) * .75));
    float beat = .7 + .3 * sin(uT * (3. + 5. * rnd) + rnd * 50.);
    float lit = dotty * smoothstep(rnd * .95, rnd * .95 + .22, f0) * beat;
    s += (uCool * pow(wide, 1.5) * .85 + uMid * pow(soft, 1.8) * .6 + mix(uMid, uHot, clamp(f0 * f0 * 1.3, 0., 1.)) * lit * (.35 + 1.1 * f0) * (.5 + 1.1 * h21(id + 8.8))) * uGlow;
    float rim = pow(1. - mu, 3.2);
    s = s * mix(.25, 1., smoothstep(0., .42, mu)) + vec3(.16, .42, 1.) * rim * (.22 + 1.5 * sun) + vec3(1., .75, .5) * pow(1. - mu, 9.) * sun * 1.2;
    col = mix(col, s, smoothstep(0., .012, disc));
  }
  col += vec3(.18, .46, 1.) * halo * (.22 + 1.35 * sun) * (1. - smoothstep(0., .012, disc) * .75);
  col = 1. - exp(-col * 1.35);
  o = vec4(col + (h21(v * 311. + uT) - .5) / 220., 1.);
}`;

export type Heat = { night: ImageBitmap; fire: ImageBitmap };
/** The dark Earth, its city lights, and a sheet of 52 weeks of fires (the 53rd tile is the whole year). */
export function makeGlobe(
  gl: GL,
  h: Heat,
  colors: {
    hot: readonly number[];
    mid: readonly number[];
    cool: readonly number[];
  },
) {
  const p = program(gl, FULL_VS, GLOBE);
  const none = gl.createVertexArray();
  const max = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
  const put = (b: ImageBitmap, wrap: boolean, one: boolean) => {
    let src: TexImageSource = b;
    if (b.width > max || b.height > max) {
      const c = document.createElement("canvas");
      const k = max / Math.max(b.width, b.height);
      c.width = Math.floor(b.width * k);
      c.height = Math.floor(b.height * k);
      c.getContext("2d")?.drawImage(b, 0, 0, c.width, c.height);
      src = c;
    }
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    if (one)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, src);
    else
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, src);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_WRAP_S,
      wrap ? gl.REPEAT : gl.CLAMP_TO_EDGE,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return t;
  };
  const night = put(h.night, true, false);
  const fire = put(h.fire, false, true);
  return {
    /** `week` from 0 to 51; `year` fades to every fire of the year at once. */
    draw(v: View, o: { week: number; year: number; t: number; glow: number }) {
      gl.bindVertexArray(none);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      p.use();
      viewTo(p, v);
      p.tex("uNight", 0, night);
      p.tex("uFire", 1, fire);
      p.set("uGrid", [4, 14]);
      p.set("uCell", [720, 360]);
      p.set("uWeek", o.week);
      p.set("uYear", o.year);
      p.set("uT", o.t);
      p.set("uGlow", o.glow);
      p.set("uHot", colors.hot);
      p.set("uMid", colors.mid);
      p.set("uCool", colors.cool);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}
export async function bitmap(url: string, signal: AbortSignal) {
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error(String(r.status));
  return createImageBitmap(await r.blob(), { colorSpaceConversion: "none" });
}
