import type { CustomLayerInterface, Map as MaplibreMap } from "maplibre-gl";
import { MAP_H, MAP_W, project, unproject } from "@/lib/map/usAlbers";
import { WARP_BOX } from "@/lib/map/albersWarp";

/**
 * Pictures drawn on our Albers canvas (975×610), played on a real map by the graphics chip (bug
 * 454). A mesh bends each picture to the map once; after that a new step is only a texture, so
 * playback keeps its pace on any basemap. `UsMap`'s own route for rasters (read the SVG, warp it
 * pixel by pixel, save a PNG) takes seconds a step, which is why the week never played.
 */
export type Frames = {
  /** Shows a picture, cross-fading from the one on screen over `ms` (0 is at once). */
  show: (url: string, ms?: number) => Promise<void>;
  /** Gets pictures ready before they're shown. */
  ready: (urls: string[]) => void;
  /** Shows two pictures mixed `mix` (0 to 1): share clips step through time this way. */
  mix: (a: string, b: string | null, mix: number) => Promise<void>;
};

export const FRAMES_LAYER = "usmap-frames";
const NX = 84;
const NY = 56;
/** Textures kept on the chip: the step on screen, the next one and a few made ready. */
const KEEP = 6;

const VERT = `#version 300 es
uniform mat4 u_m;
in vec2 a_pos;
in vec2 a_uv;
out vec2 v_uv;
void main() {
  v_uv = a_uv;
  gl_Position = u_m * vec4(a_pos, 0.0, 1.0);
}`;
// Pictures hold premultiplied color, so a fade between two never darkens at the edges.
const FRAG = `#version 300 es
precision mediump float;
uniform sampler2D u_a;
uniform sampler2D u_b;
uniform sampler2D u_land;
uniform float u_mix;
in vec2 v_uv;
out vec4 color;
void main() {
  if (v_uv.x < 0.0 || v_uv.y < 0.0 || v_uv.x > 1.0 || v_uv.y > 1.0) discard;
  vec4 c = mix(texture(u_a, v_uv), texture(u_b, v_uv), u_mix);
  color = c * texture(u_land, v_uv).a;
}`;

/** Mercator (0 to 1) positions over the lower 48, each with its place on the Albers canvas. */
function mesh() {
  const mercY = (lat: number) =>
    (1 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / Math.PI) / 2;
  const { w, e, n, s } = WARP_BOX;
  const pts = new Float32Array((NX + 1) * (NY + 1) * 4);
  for (let j = 0, i = 0; j <= NY; j++)
    for (let x = 0; x <= NX; x++) {
      const lon = w + ((e - w) * x) / NX;
      const lat = n + ((s - n) * j) / NY;
      const p = project(lon, lat);
      pts[i++] = (lon + 180) / 360;
      pts[i++] = mercY(lat);
      pts[i++] = p.x / MAP_W;
      pts[i++] = p.y / MAP_H;
    }
  const tri = new Uint16Array(NX * NY * 6);
  for (let j = 0, i = 0; j < NY; j++)
    for (let x = 0; x < NX; x++) {
      const a = j * (NX + 1) + x;
      const c = a + NX + 1;
      tri.set([a, a + 1, c, c, a + 1, c + 1], i);
      i += 6;
    }
  return { pts, tri };
}

/** The lower 48 in white: nothing is drawn over the sea, or on the Alaska and Hawaii insets. */
function landMask(nation: string) {
  const k = 2;
  const c = document.createElement("canvas");
  c.width = MAP_W * k;
  c.height = MAP_H * k;
  const g = c.getContext("2d")!;
  g.scale(k, k);
  g.fillStyle = "#fff";
  g.fill(new Path2D(nation));
  // The insets sit in the lower left corner, outside the lower 48's own ground.
  const cell = 5;
  for (let y = 0; y < MAP_H; y += cell)
    for (let x = 0; x < MAP_W / 2; x += cell) {
      const q = unproject(x + cell / 2, y + cell / 2);
      if (!(q.lon > -130 && q.lon < -60 && q.lat > 20 && q.lat < 52))
        g.clearRect(x, y, cell, cell);
    }
  return c;
}

export function addFrames(map: MaplibreMap, nation: string): Frames {
  const pics = new Map<string, Promise<ImageBitmap>>();
  const tex = new Map<string, WebGLTexture>();
  /** What the next draw should have on the chip (decoded pictures waiting to go up). */
  const waiting = new Map<string, ImageBitmap>();
  let a: string | null = null;
  let b: string | null = null;
  let mix = 0;
  let fade: { from: number; ms: number } | null = null;
  let turn = 0;
  let gl: WebGL2RenderingContext | null = null;
  let prog: WebGLProgram | null = null;
  let vao: WebGLVertexArrayObject | null = null;
  let land: WebGLTexture | null = null;
  let count = 0;

  const load = (url: string) => {
    let p = pics.get(url);
    if (!p) {
      p = fetch(url)
        .then((r) => r.blob())
        .then((x) => createImageBitmap(x, { premultiplyAlpha: "premultiply" }));
      p.then((bmp) => {
        waiting.set(url, bmp);
        map.triggerRepaint();
      }).catch(() => pics.delete(url));
      pics.set(url, p);
    }
    return p;
  };
  const upload = (
    g: WebGL2RenderingContext,
    src: ImageBitmap | HTMLCanvasElement,
  ) => {
    const t = g.createTexture()!;
    g.bindTexture(g.TEXTURE_2D, t);
    g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, false);
    g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, src);
    for (const [k, v] of [
      [g.TEXTURE_MIN_FILTER, g.LINEAR],
      [g.TEXTURE_MAG_FILTER, g.LINEAR],
      [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE],
      [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE],
    ])
      g.texParameteri(g.TEXTURE_2D, k, v);
    return t;
  };
  const drop = (g: WebGL2RenderingContext) => {
    for (const [url, t] of tex) {
      if (tex.size <= KEEP) return;
      if (url === a || url === b) continue;
      g.deleteTexture(t);
      tex.delete(url);
      pics.delete(url);
    }
  };

  const layer: CustomLayerInterface = {
    id: FRAMES_LAYER,
    type: "custom",
    renderingMode: "2d",
    onAdd(_, context) {
      // Also runs again when the phone hands the page a new graphics context: start clean.
      const g = context as WebGL2RenderingContext;
      gl = g;
      tex.clear();
      const make = (type: number, src: string) => {
        const s = g.createShader(type)!;
        g.shaderSource(s, src);
        g.compileShader(s);
        return s;
      };
      prog = g.createProgram()!;
      g.attachShader(prog, make(g.VERTEX_SHADER, VERT));
      g.attachShader(prog, make(g.FRAGMENT_SHADER, FRAG));
      g.linkProgram(prog);
      const { pts, tri } = mesh();
      count = tri.length;
      vao = g.createVertexArray();
      g.bindVertexArray(vao);
      g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
      g.bufferData(g.ARRAY_BUFFER, pts, g.STATIC_DRAW);
      g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, g.createBuffer());
      g.bufferData(g.ELEMENT_ARRAY_BUFFER, tri, g.STATIC_DRAW);
      for (const [name, at] of [
        ["a_pos", 0],
        ["a_uv", 8],
      ] as const) {
        const i = g.getAttribLocation(prog, name);
        g.enableVertexAttribArray(i);
        g.vertexAttribPointer(i, 2, g.FLOAT, false, 16, at);
      }
      g.bindVertexArray(null);
      land = upload(g, landMask(nation));
      // Pictures that were on the old context go up again.
      const again = [a, b].filter((u): u is string => !!u);
      pics.clear();
      again.forEach((u) => void load(u));
    },
    onRemove(_, context) {
      const g = context as WebGL2RenderingContext;
      for (const t of tex.values()) g.deleteTexture(t);
      if (land) g.deleteTexture(land);
      if (vao) g.deleteVertexArray(vao);
      if (prog) g.deleteProgram(prog);
      tex.clear();
      gl = null;
    },
    render(context, args) {
      const g = context as WebGL2RenderingContext;
      if (!prog || !vao) return;
      g.activeTexture(g.TEXTURE0);
      for (const [url, bmp] of waiting) {
        if (!tex.has(url)) tex.set(url, upload(g, bmp));
        bmp.close();
        waiting.delete(url);
      }
      drop(g);
      const ta = a ? tex.get(a) : undefined;
      if (!ta) return;
      const tb = b ? tex.get(b) : undefined;
      if (fade && tb) {
        mix = Math.min(1, (performance.now() - fade.from) / fade.ms);
        if (mix >= 1) {
          a = b;
          b = null;
          mix = 0;
          fade = null;
        } else map.triggerRepaint();
      }
      const one = mix === 0 && !b && a ? tex.get(a)! : ta;
      g.useProgram(prog);
      g.bindVertexArray(vao);
      g.uniformMatrix4fv(
        g.getUniformLocation(prog, "u_m"),
        false,
        Float32Array.from(args.defaultProjectionData.mainMatrix),
      );
      g.uniform1f(g.getUniformLocation(prog, "u_mix"), tb && b ? mix : 0);
      [one, tb ?? one, land!].forEach((t, i) => {
        g.activeTexture(g.TEXTURE0 + i);
        g.bindTexture(g.TEXTURE_2D, t);
      });
      g.uniform1i(g.getUniformLocation(prog, "u_a"), 0);
      g.uniform1i(g.getUniformLocation(prog, "u_b"), 1);
      g.uniform1i(g.getUniformLocation(prog, "u_land"), 2);
      g.enable(g.BLEND);
      g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);
      g.drawElements(g.TRIANGLES, count, g.UNSIGNED_SHORT, 0);
      g.bindVertexArray(null);
      g.activeTexture(g.TEXTURE0);
    },
  };
  map.addLayer(layer);

  const set = async (x: string, y: string | null, m: number, ms: number) => {
    const mine = ++turn;
    await Promise.all([load(x), y ? load(y) : null]);
    if (mine !== turn || !gl) return;
    a = x;
    b = y;
    mix = m;
    fade = y && ms > 0 ? { from: performance.now(), ms } : null;
    map.triggerRepaint();
  };
  return {
    show: (url, ms = 0) => {
      // Mid-fade, carry on from the step that was coming in.
      const from = b && fade ? b : a;
      return ms > 0 && from && from !== url
        ? set(from, url, 0, ms)
        : set(url, null, 0, 0);
    },
    ready: (urls) => urls.slice(0, KEEP - 3).forEach((u) => void load(u)),
    mix: (x, y, m) => set(x, y, m, 0),
  };
}
