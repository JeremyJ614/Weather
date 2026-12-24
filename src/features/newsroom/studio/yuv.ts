/**
 * Turns a finished picture into television's own color (BT.709, 16 to 235) on the graphics chip,
 * so what a station receives is exactly what the monitor showed. Left to itself, a browser uses
 * the older standard-definition mix, and greens and reds shift on air.
 */
const VERT = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;
// Four numbers go in every dot: the light in the top part, the color under it.
const FRAG = `#version 300 es
precision highp float;
uniform sampler2D pic;
uniform vec2 size;
out vec4 o;
vec3 at(vec2 p) { return texture(pic, p / size).rgb; }
float Y(vec3 c) { return 0.0627451 + dot(c, vec3(0.1825858, 0.6142306, 0.0620070)); }
float U(vec3 c) { return 0.5019608 + dot(c, vec3(-0.1006437, -0.3385720, 0.4392157)); }
float V(vec3 c) { return 0.5019608 + dot(c, vec3(0.4392157, -0.3989422, -0.0402735)); }
void main() {
  vec2 d = floor(gl_FragCoord.xy);
  if (d.y < size.y) {
    float x = d.x * 4.0 + 0.5;
    float y = d.y + 0.5;
    o = vec4(Y(at(vec2(x, y))), Y(at(vec2(x + 1.0, y))), Y(at(vec2(x + 2.0, y))), Y(at(vec2(x + 3.0, y))));
    return;
  }
  // Color is kept at half size, its two numbers taking turns, the way phone encoders hold it.
  float y = (d.y - size.y) * 2.0 + 1.0;
  vec3 a = at(vec2(d.x * 4.0 + 1.0, y));
  vec3 b = at(vec2(d.x * 4.0 + 3.0, y));
  o = vec4(U(a), V(a), U(b), V(b));
}`;

export class Television {
  private g: WebGL2RenderingContext | null = null;
  private box: ArrayBuffer;
  constructor(
    private w: number,
    private h: number,
  ) {
    this.box = new ArrayBuffer(w * h * 1.5);
    if (w % 4 || h % 2) return;
    const c = new OffscreenCanvas(1, 1);
    const g = c.getContext("webgl2", { antialias: false, depth: false });
    if (!g) return;
    const p = g.createProgram()!;
    for (const [kind, src] of [
      [g.VERTEX_SHADER, VERT],
      [g.FRAGMENT_SHADER, FRAG],
    ] as const) {
      const s = g.createShader(kind)!;
      g.shaderSource(s, src);
      g.compileShader(s);
      g.attachShader(p, s);
    }
    g.linkProgram(p);
    if (!g.getProgramParameter(p, g.LINK_STATUS)) return;
    g.useProgram(p);
    g.bindTexture(g.TEXTURE_2D, g.createTexture());
    for (const [k, v] of [
      [g.TEXTURE_MIN_FILTER, g.LINEAR],
      [g.TEXTURE_MAG_FILTER, g.LINEAR],
      [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE],
      [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE],
    ])
      g.texParameteri(g.TEXTURE_2D, k, v);
    const out = g.createRenderbuffer();
    g.bindRenderbuffer(g.RENDERBUFFER, out);
    g.renderbufferStorage(g.RENDERBUFFER, g.RGBA8, w / 4, h * 1.5);
    g.bindFramebuffer(g.FRAMEBUFFER, g.createFramebuffer());
    g.framebufferRenderbuffer(
      g.FRAMEBUFFER,
      g.COLOR_ATTACHMENT0,
      g.RENDERBUFFER,
      out,
    );
    if (g.checkFramebufferStatus(g.FRAMEBUFFER) !== g.FRAMEBUFFER_COMPLETE)
      return;
    g.viewport(0, 0, w / 4, h * 1.5);
    g.uniform2f(g.getUniformLocation(p, "size"), w, h);
    this.g = g;
  }
  /** One picture, ready for the encoder. The caller closes it. */
  frame(
    c: HTMLCanvasElement | OffscreenCanvas,
    timestamp: number,
    duration: number,
  ) {
    const { g, w, h } = this;
    if (!g || g.isContextLost())
      return new VideoFrame(c, { timestamp, duration, alpha: "discard" });
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, c);
    g.drawArrays(g.TRIANGLES, 0, 3);
    g.readPixels(
      0,
      0,
      w / 4,
      h * 1.5,
      g.RGBA,
      g.UNSIGNED_BYTE,
      new Uint8Array(this.box),
    );
    return new VideoFrame(this.box, {
      format: "NV12",
      codedWidth: w,
      codedHeight: h,
      timestamp,
      duration,
      layout: [
        { offset: 0, stride: w },
        { offset: w * h, stride: w },
      ],
      colorSpace: {
        primaries: "bt709",
        transfer: "bt709",
        matrix: "bt709",
        fullRange: false,
      },
    });
  }
  close() {
    this.g?.getExtension("WEBGL_lose_context")?.loseContext();
    this.g = null;
  }
}
