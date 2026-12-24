import { FADES, SHADES, type Recipe } from "@/lib/models/core";
import { gridSize, rowLocator, type Field } from "@/lib/models/grib2";

/**
 * A field painted by the graphics chip (upgrade 5.1): the same picture `paintIndex` works out dot
 * by dot, with the same smoothing and the same shades, in a few thousandths of a second. The
 * chip writes the palette numbers, so everything after it (the small palette PNG, its cache, the
 * shares) stays as it was. Anything it can't do is left to `paintIndex`.
 */
const NONE = -3e30;
const VERT = `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}`;
const FRAG = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;
uniform sampler2D F,X,Y;
uniform ivec2 G;            // the grid's size
uniform vec3 L;             // Lambert offsets: x0, y1, and 1 when the grid is Lambert
uniform float lv[48];
uniform int N;              // how many levels
uniform vec4 E;             // fade-in width, fade-out width, full, clear above
uniform float wrap;
out vec4 o;
const float NO=-1e30;
float at(int i,int j){return texelFetch(F,ivec2(clamp(i,0,G.x-1),clamp(j,0,G.y-1)),0).r;}
float cr(float a,float b,float c,float d,float t){
  return clamp(b+.5*t*(c-a+t*(2.*a-5.*b+4.*c-d+t*(3.*(b-c)+d-a))),min(b,c),max(b,c));}
float row(int i,int j,float t,out float low){
  float a=at(i-1,j),b=at(i,j),c=at(i+1,j),d=at(i+2,j);
  low=min(min(a,b),min(c,d));return cr(a,b,c,d,t);}
float index(float v){
  if(v<NO)return 0.;
  int last=N-1;
  if(v<lv[0]){
    if(E.z>.5)return 1.;
    float a=(v-(lv[0]-E.x))/E.x;
    return a<=0.?0.:float(${1 + SHADES})+min(float(${FADES - 1}),floor(a*float(${FADES})));
  }
  if(v>=lv[last]){
    if(E.w<.5)return float(${SHADES});
    float a=1.-(v-lv[last])/E.y;
    return a<=0.?0.:a>=1.?float(${SHADES}):float(${1 + SHADES + FADES})+min(float(${FADES - 1}),floor(a*float(${FADES})));
  }
  int k=0;
  for(int q=1;q<last;q++){if(v>=lv[q])k=q;else break;}
  float u=(float(k)+(v-lv[k])/(lv[k+1]-lv[k]))/float(max(1,last));
  return 1.+floor(u*float(${SHADES - 1})+.5);
}
float dot1(int px,int py){
  vec2 c=texelFetch(X,ivec2(px,0),0).rg,r=texelFetch(Y,ivec2(py,0),0).rg;
  vec2 f=L.z>.5?vec2(r.x*c.x-L.x,L.y-r.x*c.y*r.y):vec2(c.x,r.x);
  if(wrap>.5&&f.x>float(G.x-1))f.x=float(G.x-1);
  if(f.x<0.||f.y<0.||f.x>float(G.x-1)||f.y>float(G.y-1))return 0.;
  ivec2 i=ivec2(floor(f));vec2 t=f-vec2(i);
  float v00=at(i.x,i.y),v;
  if(min(min(v00,at(i.x+1,i.y)),min(at(i.x,i.y+1),at(i.x+1,i.y+1)))<NO)
    v=at(int(floor(f.x+.5)),int(floor(f.y+.5)));
  else{
    float a,b,c2,d;
    float r0=row(i.x,i.y-1,t.x,a),r1=row(i.x,i.y,t.x,b),r2=row(i.x,i.y+1,t.x,c2),r3=row(i.x,i.y+2,t.x,d);
    v=min(min(a,b),min(c2,d))<NO?v00:cr(r0,r1,r2,r3,t.y);
  }
  return index(v)/255.;
}
// Four dots side by side travel in one pixel's four bytes: every chip can hand those back.
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy);int x=p.x*4;
  o=vec4(dot1(x,p.y),dot1(x+1,p.y),dot1(x+2,p.y),dot1(x+3,p.y));
}`;

type Bench = {
  gl: WebGL2RenderingContext;
  prog: WebGLProgram;
  at: (name: string) => WebGLUniformLocation | null;
  tex: WebGLTexture[];
  out: WebGLTexture;
  max: number;
  /** The field the chip still holds, so a zoomed redraw doesn't send it again. */
  held: WeakRef<Field> | null;
};
let bench: Bench | null | undefined;

function setUp(): Bench | null {
  if (typeof OffscreenCanvas !== "function") return null;
  const gl = new OffscreenCanvas(1, 1).getContext("webgl2", {
    antialias: false,
    depth: false,
    alpha: true,
    powerPreference: "high-performance",
    // A browser pretending to have a chip is slower than doing the sums here.
    failIfMajorPerformanceCaveat: true,
  });
  if (!gl) return null;
  const prog = gl.createProgram()!;
  for (const [kind, src] of [
    [gl.VERTEX_SHADER, VERT],
    [gl.FRAGMENT_SHADER, FRAG],
  ] as const) {
    const sh = gl.createShader(kind)!;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    gl.attachShader(prog, sh);
  }
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);
  const tex = [0, 1, 2].map((unit) => {
    const t = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(gl.getUniformLocation(prog, "FXY"[unit]), unit);
    return t;
  });
  const out = gl.createTexture()!;
  gl.bindVertexArray(gl.createVertexArray());
  gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
  gl.disable(gl.DITHER);
  return {
    gl,
    prog,
    at: (n) => gl.getUniformLocation(prog, n),
    tex,
    out,
    max: gl.getParameter(gl.MAX_TEXTURE_SIZE) as number,
    held: null,
  };
}

/** The palette number of every dot, rows from the top; null when the chip can't (or won't) do it. */
export function gpuIndex(
  f: Field,
  p: Pick<Recipe, "levels" | "full" | "clearAbove">,
  /** Longitudes of the columns and latitudes of the rows. */
  lons: Float64Array,
  lats: Float64Array,
  edge: number,
  topEdge: number,
): Uint8Array | null {
  try {
    if (bench === undefined) bench = setUp();
    if (!bench) return null;
    const { gl, at, tex, out } = bench;
    const [gw, gh] = gridSize(f.grid);
    const [W, H] = [lons.length, lats.length];
    const Q = Math.ceil(W / 4);
    if (
      gl.isContextLost() ||
      p.levels.length > 48 ||
      p.levels.length < 2 ||
      Math.max(gw, gh, W, H) > bench.max
    )
      return null;
    const g = f.grid;
    // Where each column and row falls in the grid is worked out here, in full precision: a
    // phone's chip rounds sines and logarithms too roughly for a 3 km grid.
    const xs = new Float32Array(Q * 8);
    const ys = new Float32Array(H * 2);
    let L = [0, 0, 0];
    const locate = rowLocator(g, lons);
    const [fi, fj] = [new Float64Array(W), new Float64Array(W)];
    if (g.kind === "latlon") {
      locate(lats[0], fi, fj);
      for (let x = 0; x < W; x++) xs[x * 2] = fi[x];
      for (let y = 0; y < H; y++)
        ys[y * 2] = g.southward
          ? (g.lat1 - lats[y]) / g.dj
          : (lats[y] - g.lat1) / g.dj;
    } else {
      const c = lambertParts(g, lons, lats);
      for (let x = 0; x < W; x++) {
        xs[x * 2] = c.sin[x];
        xs[x * 2 + 1] = c.cos[x];
      }
      for (let y = 0; y < H; y++) {
        ys[y * 2] = c.r[y];
        ys[y * 2 + 1] = g.dx / g.dy;
      }
      L = [c.x0, c.y1, 1];
    }
    const put = (
      unit: number,
      w: number,
      h: number,
      two: boolean,
      d: Float32Array,
    ) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex[unit]);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        two ? gl.RG32F : gl.R32F,
        w,
        h,
        0,
        two ? gl.RG : gl.RED,
        gl.FLOAT,
        d,
      );
    };
    if (bench.held?.deref() !== f) {
      // "Nothing here" travels as a huge negative number: not every chip keeps a NaN.
      const v = new Float32Array(f.values);
      for (let k = 0; k < v.length; k++) if (v[k] !== v[k]) v[k] = NONE;
      put(0, gw, gh, false, v);
      bench.held = new WeakRef(f);
    }
    put(1, Q * 4, 1, true, xs);
    put(2, H, 1, true, ys);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, out);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA8,
      Q,
      H,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      null,
    );
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      out,
      0,
    );
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
      return null;
    gl.viewport(0, 0, Q, H);
    gl.uniform2i(at("G"), gw, gh);
    gl.uniform3f(at("L"), L[0], L[1], L[2]);
    const lv = new Float32Array(48);
    lv.set(p.levels);
    gl.uniform1fv(at("lv"), lv);
    gl.uniform1i(at("N"), p.levels.length);
    gl.uniform4f(at("E"), edge, topEdge, p.full ? 1 : 0, p.clearAbove ? 1 : 0);
    gl.uniform1f(
      at("wrap"),
      g.kind === "latlon" && Math.abs(gw * g.di - 360) < 1e-3 ? 1 : 0,
    );
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const px = new Uint8Array(Q * 4 * H);
    gl.readPixels(0, 0, Q, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
    if (gl.getError() !== gl.NO_ERROR || gl.isContextLost()) {
      bench = null;
      return null;
    }
    if (Q * 4 === W) return px;
    const cut = new Uint8Array(W * H);
    for (let y = 0; y < H; y++)
      cut.set(px.subarray(y * Q * 4, y * Q * 4 + W), y * W);
    return cut;
  } catch {
    bench = null;
    return null;
  }
}

/** `rowLocator`'s own numbers for a Lambert grid, taken apart by column and by row, in cells. */
function lambertParts(
  g: Extract<Field["grid"], { kind: "lambert" }>,
  lons: Float64Array,
  lats: Float64Array,
) {
  const rad = Math.PI / 180;
  const [p1, p2] = [g.latin1 * rad, g.latin2 * rad];
  const tan = (a: number) => Math.tan(Math.PI / 4 + a / 2);
  const n =
    Math.abs(p1 - p2) < 1e-9
      ? Math.sin(p1)
      : Math.log(Math.cos(p1) / Math.cos(p2)) / Math.log(tan(p2) / tan(p1));
  const F = (Math.cos(p1) * tan(p1) ** n) / n;
  const rho = (lat: number) => (g.radius * F) / tan(lat * rad) ** n;
  const angle = (lon: number) =>
    n * (((((lon - g.lov + 180) % 360) + 360) % 360) - 180) * rad;
  const r1 = rho(g.lat1);
  return {
    sin: Float64Array.from(lons, (l) => Math.sin(angle(l))),
    cos: Float64Array.from(lons, (l) => Math.cos(angle(l))),
    r: Float64Array.from(lats, (l) => rho(l) / g.dx),
    x0: (r1 * Math.sin(angle(g.lon1))) / g.dx,
    y1: (r1 * Math.cos(angle(g.lon1))) / g.dy,
  };
}
