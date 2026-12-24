import type { CamLook } from "@/lib/newsroom/show";
import { LOOK } from "./person";

/** Takes the background off a picture on the graphics chip (Newsroom 9.2b): a colored wall, or
 *  whatever the finder says isn't the presenter. */
const VERT = `#version 300 es
out vec2 p;
void main() {
  vec2 q = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  p = vec2(q.x, 1.0 - q.y);
  gl_Position = vec4(q * 2.0 - 1.0, 0.0, 1.0);
}`;
const FRAG = `#version 300 es
precision highp float;
uniform sampler2D pic, who;
uniform vec3 key;
uniform vec2 reach, dot_;
uniform bool wall, flip;
in vec2 p;
out vec4 o;
vec2 hue(vec3 c) {
  float y = dot(c, vec3(0.299, 0.587, 0.114));
  return vec2((c.b - y) * 0.565, (c.r - y) * 0.713);
}
float off(vec2 q) { return distance(hue(textureLod(pic, q, 1.0).rgb), hue(key)); }
void main() {
  vec2 q = flip ? vec2(1.0 - p.x, p.y) : p;
  vec3 c = texture(pic, q).rgb;
  float a;
  if (wall) {
    // Cameras keep color at half size: looking around each dot takes the stairs out of the edge.
    float d = off(q) * 0.4 + 0.15 * (off(q + vec2(dot_.x, 0.0)) + off(q - vec2(dot_.x, 0.0))
      + off(q + vec2(0.0, dot_.y)) + off(q - vec2(0.0, dot_.y)));
    a = smoothstep(reach.x, reach.y, d);
    // The wall's color on hair, skin and shoulders goes too.
    if (key.g >= key.b) c.g = min(c.g, max(c.r, c.b) * 0.55 + min(c.r, c.b) * 0.45 + 0.02);
    else c.b = min(c.b, max(c.r, c.g) * 0.75 + min(c.r, c.g) * 0.25 + 0.03);
  } else {
    // The finder's answer is small and soft. Its edge is pulled onto the picture's own edge.
    vec3 near = textureLod(pic, q, 1.5).rgb;
    float sum = 0.0, all = 0.0, own = 0.001;
    vec3 body = c * 0.001;
    for (int i = -3; i <= 3; i++) for (int j = -3; j <= 3; j++) {
      vec2 s = q + vec2(i, j) * ${(1.15 / LOOK).toFixed(6)};
      vec3 n = textureLod(pic, s, 2.0).rgb;
      vec3 e = n - near;
      float m = texture(who, s).r;
      float k = exp(-dot(e, e) * 90.0 - float(i * i + j * j) * 0.16);
      sum += m * k;
      all += k;
      float b = m * m * m * exp(-float(i * i + j * j) * 0.2);
      body += n * b;
      own += b;
    }
    a = smoothstep(0.47, 0.84, sum / all);
    // What is left of the room in a half-clear edge is swapped for the presenter's own color.
    c = mix(body / own, c, smoothstep(0.35, 1.0, a));
  }
  o = vec4(c * a, a);
}`;

export class Matte {
  readonly canvas = new OffscreenCanvas(16, 16);
  private g: WebGL2RenderingContext;
  private at: (n: string) => WebGLUniformLocation | null;
  private pic: WebGLTexture;
  private who: WebGLTexture;
  constructor() {
    const g = this.canvas.getContext("webgl2", {
      premultipliedAlpha: true,
      antialias: false,
    });
    if (!g) throw new Error("webgl");
    this.g = g;
    const prog = g.createProgram()!;
    for (const [kind, src] of [
      [g.VERTEX_SHADER, VERT],
      [g.FRAGMENT_SHADER, FRAG],
    ] as const) {
      const s = g.createShader(kind)!;
      g.shaderSource(s, src);
      g.compileShader(s);
      g.attachShader(prog, s);
    }
    g.linkProgram(prog);
    if (!g.getProgramParameter(prog, g.LINK_STATUS))
      throw new Error(g.getProgramInfoLog(prog) ?? "shader");
    g.useProgram(prog);
    this.at = (n) => g.getUniformLocation(prog, n);
    const tex = (unit: number, min: number) => {
      const t = g.createTexture()!;
      g.activeTexture(g.TEXTURE0 + unit);
      g.bindTexture(g.TEXTURE_2D, t);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, min);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
      return t;
    };
    this.pic = tex(0, g.LINEAR_MIPMAP_LINEAR);
    this.who = tex(1, g.LINEAR);
    g.uniform1i(this.at("pic"), 0);
    g.uniform1i(this.at("who"), 1);
  }
  /** The presenter alone, `h` dots tall. `mask` when there is no wall to take out. */
  cut(
    src: TexImageSource,
    size: { w: number; h: number },
    tall: number,
    look: CamLook,
    key: [number, number, number],
    mask: Uint8Array | null,
  ) {
    const { g, canvas } = this;
    const H = Math.min(size.h, Math.round(tall));
    const W = Math.round((H * size.w) / size.h);
    if (canvas.width !== W || canvas.height !== H)
      [canvas.width, canvas.height] = [W, H];
    g.viewport(0, 0, W, H);
    g.activeTexture(g.TEXTURE0);
    g.bindTexture(g.TEXTURE_2D, this.pic);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, src);
    g.generateMipmap(g.TEXTURE_2D);
    if (mask) {
      g.activeTexture(g.TEXTURE1);
      g.bindTexture(g.TEXTURE_2D, this.who);
      g.pixelStorei(g.UNPACK_ALIGNMENT, 1);
      g.texImage2D(
        g.TEXTURE_2D,
        0,
        g.R8,
        LOOK,
        LOOK,
        0,
        g.RED,
        g.UNSIGNED_BYTE,
        mask,
      );
    }
    g.uniform1i(this.at("wall"), mask ? 0 : 1);
    g.uniform1i(this.at("flip"), look.flip ? 1 : 0);
    g.uniform3f(this.at("key"), key[0] / 255, key[1] / 255, key[2] / 255);
    const from = 0.045 + look.reach * 0.17;
    g.uniform2f(this.at("reach"), from, from + 0.055 + look.reach * 0.05);
    g.uniform2f(this.at("dot_"), 2 / size.w, 2 / size.h);
    g.clearColor(0, 0, 0, 0);
    g.clear(g.COLOR_BUFFER_BIT);
    g.drawArrays(g.TRIANGLES, 0, 3);
    return canvas;
  }
  close() {
    this.g.getExtension("WEBGL_lose_context")?.loseContext();
  }
}

/** The wall's color: the middle shade of the green (or blue) along the top and sides. */
export function wallOf(
  pic: CanvasImageSource,
  w: number,
  h: number,
): [number, number, number] | null {
  const [W, H] = [64, Math.max(8, Math.round((64 * h) / w))];
  const c = new OffscreenCanvas(W, H);
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(pic, 0, 0, w, h, 0, 0, W, H);
  const d = g.getImageData(0, 0, W, H).data;
  const got: [number, number, number][] = [];
  let n = 0;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (y > H * 0.22 && x > W * 0.16 && x < W * 0.84) continue;
      n++;
      const i = (y * W + x) * 4;
      const [r, gr, b] = [d[i], d[i + 1], d[i + 2]];
      if ((gr > r * 1.22 && gr > b * 1.12) || (b > r * 1.35 && b > gr * 1.15))
        got.push([r, gr, b]);
    }
  if (got.length < n * 0.22) return null;
  const mid = (q: 0 | 1 | 2) =>
    got.map((p) => p[q]).sort((a, b) => a - b)[got.length >> 1];
  return [mid(0), mid(1), mid(2)];
}
