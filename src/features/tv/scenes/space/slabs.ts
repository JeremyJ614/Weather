import { MAP_H, MAP_W, unprojectIn } from "@/lib/map/usAlbers";
import type { Land } from "../video/kit";
import { FULL_VS, RAY, program, viewTo, type GL, type View } from "./gl";

const NX = 72;
const NY = 48;
const VS = `layout(location=0) in vec2 a; layout(location=1) in vec2 b; uniform mat4 uVP; uniform float uY; uniform vec2 uHalf; out vec2 u, m; out vec3 w;
void main(){ u = a; m = b; w = vec3((a.x * 2. - 1.) * uHalf.x, uY, (a.y * 2. - 1.) * uHalf.y); gl_Position = uVP * vec4(w, 1.); }`;
const FS = `in vec2 u, m; in vec3 w; out vec4 o; uniform sampler2D uMask, uField; uniform vec3 uEye, uTint; uniform float uTop, uA, uT, uLit, uDeep;
void main(){
  vec4 k = texture(uMask, u); if (k.r < .5) discard;
  float edge = smoothstep(.02, .7, k.b);
  if (uTop < .5) { vec3 c = mix(vec3(.02, .035, .07), uTint, .16 + .5 * (1. - uDeep) * (1. - uDeep)) ; o = vec4(c * (.5 + .8 * uLit) * uA, uA); return; }
  vec4 f = texture(uField, m); if (m.x < 0. || m.x > 1. || m.y < 0. || m.y > 1.) f = vec4(0.);
  vec3 g = mix(vec3(.03, .05, .1), vec3(.07, .11, .2), u.y); 
  vec3 c = mix(g, f.rgb, f.a * .93);
  c += vec3(.75, .87, 1.) * k.g * .4;
  vec3 d = normalize(uEye - w); float gl0 = pow(1. - clamp(d.y, 0., 1.), 3.);
  float sweep = exp(-pow((u.x + u.y * .45 - fract(uT * .11) * 2.4 + .4) * 7., 2.));
  c += (vec3(.5, .66, .95) * gl0 * .22 + vec3(.9, .95, 1.) * sweep * .1) * uLit;
  c += uTint * (1. - edge) * (.5 + .6 * uLit);
  o = vec4(c * (.55 + .45 * uLit) * uA, uA);
}`;
const SKY = `in vec2 v; out vec4 o; ${RAY} uniform float uHigh;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main(){ vec3 d = ray(v); float y = v.y * .5 + .5;
  vec3 a = mix(vec3(.035, .06, .12), vec3(.01, .016, .045), y), b = mix(vec3(.02, .035, .09), vec3(.003, .005, .015), y);
  vec3 c = mix(a, b, uHigh); vec2 q = vec2(atan(d.z, d.x), d.y) * 60.; vec2 g = floor(q); float r = h(g);
  c += smoothstep(.12, 0., length(fract(q) - .5 - (vec2(h(g + 1.), h(g + 2.)) - .5) * .6)) * step(.9, r) * uHigh * .8;
  c += vec3(.1, .2, .45) * exp(-pow((v.y + .25) * 2.2, 2.)) * .28;
  o = vec4(c + (h(v * 91.) - .5) / 220., 1.); }`;

export type Slab = {
  y: number;
  a: number;
  lit: number;
  tint: readonly number[];
  field: WebGLTexture | null;
};
/** The lower 48 as slabs of dark glass, each carrying one level of a forecast. Units are the flat map's own. */
export function makeSlabs(gl: GL, land: Land, box: number[]) {
  const p = program(gl, VS, FS);
  const air = program(gl, FULL_VS, SKY);
  const none = gl.createVertexArray();
  const vao = gl.createVertexArray();
  const rad = Math.PI / 180;
  const merc = (lat: number) =>
    Math.log(Math.tan(Math.PI / 4 + (lat * rad) / 2));
  const [w, s, e, n] = box;
  const v: number[] = [];
  for (let j = 0; j <= NY; j++)
    for (let i = 0; i <= NX; i++) {
      const q = unprojectIn(0, (i / NX) * MAP_W, (j / NY) * MAP_H);
      v.push(
        i / NX,
        j / NY,
        (q.lon - w) / (e - w),
        (merc(n) - merc(q.lat)) / (merc(n) - merc(s)),
      );
    }
  const ix: number[] = [];
  for (let j = 0; j < NY; j++)
    for (let i = 0; i < NX; i++) {
      const a = j * (NX + 1) + i;
      ix.push(a, a + 1, a + NX + 1, a + 1, a + NX + 2, a + NX + 1);
    }
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ix), gl.STATIC_DRAW);
  gl.bindVertexArray(null);

  const texture = (src: TexImageSource) => {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, src);
    for (const q of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
      gl.texParameteri(gl.TEXTURE_2D, q, gl.CLAMP_TO_EDGE);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      gl.LINEAR_MIPMAP_LINEAR,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const ext = gl.getExtension("EXT_texture_filter_anisotropic");
    if (ext) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    return t;
  };
  // Red: the country. Green: state lines. Blue: how far in from the coast, for the lit rim.
  const K = 2;
  const c = document.createElement("canvas");
  c.width = MAP_W * K;
  c.height = MAP_H * K;
  const g = c.getContext("2d")!;
  g.fillStyle = "#000";
  g.fillRect(0, 0, c.width, c.height);
  g.scale(K, K);
  g.lineJoin = "round";
  g.fillStyle = "#f00";
  g.strokeStyle = "#f00";
  g.lineWidth = 1.4;
  g.fill(land.path);
  g.stroke(land.path);
  const rim = document.createElement("canvas");
  rim.width = c.width;
  rim.height = c.height;
  const r = rim.getContext("2d")!;
  r.fillStyle = "#000";
  r.fillRect(0, 0, rim.width, rim.height);
  r.filter = `blur(${5 * K}px)`;
  r.scale(K, K);
  r.fillStyle = "#00f";
  r.strokeStyle = "#00f";
  r.lineWidth = 1.4;
  r.fill(land.path);
  r.stroke(land.path);
  g.globalCompositeOperation = "lighter";
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.drawImage(rim, 0, 0);
  g.setTransform(K, 0, 0, K, 0, 0);
  g.strokeStyle = "#0f0";
  g.lineWidth = 0.95;
  g.stroke(land.path);
  const mask = texture(c);
  return {
    texture,
    draw(view: View, slabs: Slab[], t: number, high: number, thick: number) {
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.disable(gl.CULL_FACE);
      gl.bindVertexArray(none);
      air.use();
      viewTo(air, view);
      air.set("uHigh", high);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(vao);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      p.use();
      viewTo(p, view);
      p.set("uHalf", [MAP_W / 2, MAP_H / 2]);
      p.set("uT", t);
      p.tex("uMask", 0, mask);
      const N = 9;
      for (const q of slabs) {
        if (q.a <= 0.01) continue;
        p.set("uTint", q.tint);
        p.set("uLit", q.lit);
        p.set("uA", q.a);
        p.tex("uField", 1, q.field);
        for (let i = N; i >= 0; i--) {
          p.set("uTop", i ? 0 : 1);
          p.set("uDeep", i / N);
          p.set("uY", q.y - (i / N) * thick);
          gl.drawElements(gl.TRIANGLES, ix.length, gl.UNSIGNED_SHORT, 0);
        }
      }
      gl.disable(gl.BLEND);
      gl.bindVertexArray(null);
    },
  };
}
