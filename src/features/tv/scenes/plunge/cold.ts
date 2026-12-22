import type { Grid } from "../thermal";
import { upsample } from "../thermal";
import { PLUNGE_LEVELS } from "@/lib/thermal/style";

/**
 * The cold air as the map wears it: the model's temperature a mile up, blended between two days
 * (the numbers, never two pictures, so a front moves instead of fading into the next one), colored,
 * lit like a mass with a height of its own and drawn with its freezing line. One half of the globe
 * at a time, on a canvas in the map's own (Mercator) spacing.
 */
const VERT = `#version 300 es
out vec2 uv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  uv = vec2(p.x, 1.0 - p.y);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const FRAG = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 uv;
uniform sampler2D u_a, u_b;
uniform float u_k;
uniform vec4 u_geo;       // first longitude, longitudes across, Mercator top and bottom
uniform vec4 u_grid;      // degrees between columns and rows, columns, rows
uniform vec2 u_size;      // the canvas
uniform vec3 u_ramp[${PLUNGE_LEVELS.length}];
uniform float u_level[${PLUNGE_LEVELS.length}];
uniform vec3 u_line;
uniform float u_pen;      // canvas pixels in one line
uniform float u_pole;     // over the pole: degrees from it to the picture's side (0: a half of the globe)
out vec4 o;

// A smooth (cubic B-spline) read of the grid in four taps.
float field(sampler2D s, vec2 g) {
  vec2 c = floor(g) + 0.5;
  vec2 f = g + 0.5 - c;
  vec2 f2 = f * f, f3 = f2 * f;
  vec2 w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0;
  vec2 w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
  vec2 w3 = f3 / 6.0;
  vec2 w2 = 1.0 - w0 - w1 - w3;
  vec2 a = w0 + w1, b = w2 + w3;
  vec2 p = (c - 1.0 + w1 / a) / u_grid.zw, q = (c + 1.0 + w3 / b) / u_grid.zw;
  return a.y * (a.x * textureLod(s, p, 0.0).r + b.x * textureLod(s, vec2(q.x, p.y), 0.0).r)
       + b.y * (a.x * textureLod(s, vec2(p.x, q.y), 0.0).r + b.x * textureLod(s, q, 0.0).r);
}

// smoothstep that may run either way.
float go(float a, float b, float x) {
  float k = clamp((x - a) / (b - a), 0.0, 1.0);
  return k * k * (3.0 - 2.0 * k);
}

void main() {
  float lon = u_geo.x + uv.x * u_geo.y;
  float my = mix(u_geo.z, u_geo.w, uv.y);
  float lat = degrees(2.0 * atan(exp(my)) - 1.5707963);
  vec2 off = (uv * 2.0 - 1.0) * u_pole;
  float out_ = length(off);
  if (u_pole > 0.0) {
    lat = 90.0 - out_;
    lon = degrees(atan(off.y, off.x));
  }
  vec2 g = vec2(lon / u_grid.x, (90.0 - lat) / u_grid.y);
  float t = mix(field(u_a, g), field(u_b, g), u_k);
  // How fast it changes, per canvas pixel and per degree of the globe.
  vec2 d = vec2(dFdx(t), dFdy(t));
  float per = max(length(d), 1e-4);
  float deg = u_geo.y / u_size.x * max(cos(radians(lat)), 0.06);
  vec2 slope = d / deg;
  if (u_pole > 0.0) {
    // The same light as next door: turned to the east and north of each spot.
    vec2 away_ = vec2(off.x, -off.y) / max(out_, 0.4);
    slope = vec2(dot(d, vec2(away_.y, -away_.x)), -dot(d, away_)) * u_size.x / (2.0 * u_pole);
  }

  // Ground in front of the cold: a soft shade, as if the air stood over it.
  float shade = 0.34 * go(3.2, 0.0, t) * step(0.0, t);
  vec4 c = vec4(0.0, 0.0, 0.0, shade);
  if (t < 0.6) {
    vec3 hue = u_ramp[${PLUNGE_LEVELS.length - 1}];
    for (int i = ${PLUNGE_LEVELS.length - 2}; i >= 0; i--)
      hue = mix(hue, u_ramp[i], go(u_level[i + 1], u_level[i], t));
    // Higher where it is colder, lit from the south: the front edge catches the light.
    vec3 n = normalize(vec3(slope * 0.55, 1.0));
    float lit = dot(n, normalize(vec3(-0.28, -0.72, 0.64)));
    hue *= 0.5 + 0.78 * clamp(lit, 0.0, 1.0);
    hue += vec3(0.75, 0.9, 1.0) * 0.24 * pow(clamp(lit, 0.0, 1.0), 10.0) * smoothstep(0.1, 1.2, length(slope));
    float body = mix(0.5, 0.88, go(0.0, -22.0, t));
    float a = body * go(0.35 * per, -0.9 * per, t);
    c = mix(c, vec4(hue, 1.0), a);
    // Thin lines at each color, so the map also reads as a chart.
    float px = 1e3;
    for (int i = 0; i < ${PLUNGE_LEVELS.length - 1}; i++) px = min(px, abs(t - u_level[i]) / per);
    c = mix(c, vec4(1.0), 0.3 * (1.0 - smoothstep(0.35 * u_pen, 0.9 * u_pen, px)) * smoothstep(0.02, 0.05, per * u_pen));
  }
  // The freezing line, with its glow.
  float away = abs(t) / per;
  float flat_ = smoothstep(0.012, 0.05, per * u_pen);
  c = mix(c, vec4(u_line, 1.0), 0.34 * flat_ * exp(-away / (3.6 * u_pen)));
  c = mix(c, vec4(1.0), 0.95 * flat_ * (1.0 - smoothstep(0.7 * u_pen, 1.5 * u_pen, away)));
  if (u_pole > 0.0) c.a *= go(u_pole, u_pole - 1.3, out_);
  o = vec4(c.rgb * c.a, c.a);
}`;

/** The hole the map's own spacing leaves over the pole is filled this many degrees out from it. */
export const POLE = 6.4;
export type Cold = {
  /**
   * Draws one half of the globe, or the pole seen from above (longitude 0 to the right, 90°E
   * down), at a moment between two days. The picture is the canvas's top left `w` by `h`, good
   * until the next call.
   */
  paint: (o: {
    lon0: number | "pole";
    w: number;
    h: number;
    i: number;
    j: number;
    k: number;
    pen: number;
  }) => HTMLCanvasElement;
  drop: () => void;
};

const FINE = 3;
/** Near the pole the grid's columns crowd together and its rounding shows as spokes: even them out. */
function even(d: ArrayLike<number>, g: Grid) {
  const out = Float32Array.from(d);
  for (let y = 0; y < g.ny; y++) {
    const c = Math.cos(((g.lat0 + y * g.dlat) * Math.PI) / 180);
    const n = Math.min(g.nx / 2 - 1, Math.round(0.62 / Math.max(c, 0.005)) - 1);
    if (n < 1) continue;
    for (let x = 0; x < g.nx; x++) {
      let [v, w] = [0, 0];
      for (let q = -n; q <= n; q++) {
        const k = 1 - Math.abs(q) / (n + 1);
        v += k * d[y * g.nx + ((x + q + g.nx) % g.nx)];
        w += k;
      }
      out[y * g.nx + x] = v / w;
    }
  }
  return out;
}

export function coldAir(
  grid: Grid,
  days: ArrayLike<number>[],
  ramp: number[][],
  line: number[],
  mercator: { top: number; bottom: number },
): Cold | null {
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    premultipliedAlpha: true,
    preserveDrawingBuffer: true,
    antialias: false,
    depth: false,
  });
  if (!gl) return null;
  const make = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, make(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, make(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    console.error("polar plunge", gl.getProgramInfoLog(prog));
    return null;
  }
  gl.useProgram(prog);
  gl.bindVertexArray(gl.createVertexArray());
  const at = (n: string) => gl.getUniformLocation(prog, n);
  const tex = days.map((d) => {
    const f = upsample(even(d, grid), grid.nx, grid.ny, FINE, true);
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    // Half floats: every phone that runs the map can blend them.
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.R16F,
      f.w,
      f.h,
      0,
      gl.RED,
      gl.FLOAT,
      Float32Array.from(f.v),
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return { t, w: f.w, h: f.h };
  });
  gl.uniform1i(at("u_a"), 0);
  gl.uniform1i(at("u_b"), 1);
  gl.uniform4f(
    at("u_grid"),
    grid.dlon / FINE,
    -grid.dlat / FINE,
    tex[0].w,
    tex[0].h,
  );
  gl.uniform3fv(
    at("u_ramp"),
    ramp.flat().map((v) => v / 255),
  );
  gl.uniform1fv(at("u_level"), [...PLUNGE_LEVELS]);
  gl.uniform3fv(
    at("u_line"),
    line.map((v) => v / 255),
  );
  const [geo, mixK, size, pen, pole] = [
    "u_geo",
    "u_k",
    "u_size",
    "u_pen",
    "u_pole",
  ].map(at);
  return {
    paint(o) {
      if (canvas.width < o.w || canvas.height < o.h) {
        canvas.width = Math.max(canvas.width, o.w);
        canvas.height = Math.max(canvas.height, o.h);
      }
      gl.viewport(0, canvas.height - o.h, o.w, o.h);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex[o.i].t);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, tex[o.j].t);
      gl.uniform1f(mixK, o.k);
      const over = o.lon0 === "pole";
      gl.uniform1f(pole, over ? POLE : 0);
      gl.uniform4f(
        geo,
        over ? 0 : (o.lon0 as number),
        180,
        mercator.top,
        mercator.bottom,
      );
      gl.uniform2f(size, o.w, o.h);
      gl.uniform1f(pen, o.pen);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return canvas;
    },
    drop() {
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
