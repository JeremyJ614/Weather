import { PUFF } from "./puffs";

/**
 * The drawing programs of the 3D storms (W16), in the order they run:
 *  FIELD  the scans of this moment laid out on a square of ground (storm height, rain)
 *  SHAPE  that square smoothed, with the line each storm's shadow reaches and what is near
 *  MARCH  the picture itself, a few hundred thousand looks through the storms and the sky
 *  LAY    the result over the map, the title behind the storms
 * Distances are kilometers east, north and up from the middle of the square.
 */
export const QUAD = `#version 300 es
precision highp float;
layout(location=0) in vec2 a;
uniform vec3 u_d0, u_dx, u_dy;
uniform float u_R;
out vec2 v_uv;
out vec2 v_km;
out vec3 v_dir;
void main() {
  v_uv = a * 0.5 + 0.5;
  v_km = a * u_R;
  v_dir = u_d0 + a.x * u_dx + a.y * u_dy;
  gl_Position = vec4(a, 0.0, 1.0);
}`;

export const FIELD = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 v_km;
uniform vec3 u_o;                       // web map x, y of the middle, map units in a km
uniform sampler2D u_ta, u_tb, u_ra, u_rb;
uniform vec4 u_gta, u_gtb, u_gra, u_grb; // first gate km, spacing km, gates, rows
uniform vec2 u_cta, u_ctb, u_cra, u_crb; // value of code 2, step
uniform vec4 u_sta, u_stb, u_sra, u_srb; // antenna latitude, longitude (radians), km the scan is slid by
uniform vec2 u_k, u_on;                  // from A to B: heights, rain; whether there are any
uniform vec4 u_cut;                      // the way the camera looks, km along it where storms begin, over how many they rise
uniform vec3 u_ground;                   // where the middle is on the ground, km; how much of the cut there is
out vec4 o;
const float PI = 3.141592653589793;

vec2 km(vec2 ll, vec2 s) {
  float dl = ll.y - s.y, dp = ll.x - s.x;
  float a = sin(dp * 0.5), b = sin(dl * 0.5);
  float r = 12742.0176 * asin(min(1.0, sqrt(a * a + cos(s.x) * cos(ll.x) * b * b)));
  vec2 d = vec2(sin(dl) * cos(ll.x), cos(s.x) * sin(ll.x) - sin(s.x) * cos(ll.x) * cos(dl));
  return d / max(length(d), 1e-9) * r;
}
float code(sampler2D t, vec4 g, int gate, int row) {
  if (gate < 0 || float(gate) >= g.z) return 0.0;
  int rows = int(g.w);
  row = row < 0 ? row + rows : row >= rows ? row - rows : row;
  return floor(textureLod(t, (vec2(float(gate), float(row)) + 0.5) / g.zw, 0.0).r * 255.0 + 0.5);
}
float value(sampler2D t, vec4 g, vec2 c, vec2 p, float none) {
  float r = length(p);
  float az = degrees(atan(p.x, p.y));
  if (az < 0.0) az += 360.0;
  vec2 q = vec2((r - g.x) / g.y, az * g.w / 360.0 - 0.5);
  vec2 f = fract(q);
  ivec2 i = ivec2(floor(q));
  vec4 v = vec4(code(t, g, i.x, i.y), code(t, g, i.x + 1, i.y), code(t, g, i.x, i.y + 1), code(t, g, i.x + 1, i.y + 1));
  v = mix(vec4(none), c.x + (v - 2.0) * c.y, step(1.5, v));
  return mix(mix(v.x, v.y, f.x), mix(v.z, v.w, f.x), f.y);
}
void main() {
  float y = u_o.y - v_km.y * u_o.z;
  vec2 ll = vec2(atan(sinh(PI * (1.0 - 2.0 * y))), (u_o.x + v_km.x * u_o.z) * 2.0 * PI - PI);
  float top = 0.0, rain = 0.0;
  if (u_on.x > 0.5) {
    top = value(u_ta, u_gta, u_cta, km(ll, u_sta.xy) - u_sta.zw, 0.0);
    if (u_k.x > 0.0) top = mix(top, value(u_tb, u_gtb, u_ctb, km(ll, u_stb.xy) - u_stb.zw, 0.0), u_k.x);
  }
  if (u_on.y > 0.5) {
    rain = max(0.0, value(u_ra, u_gra, u_cra, km(ll, u_sra.xy) - u_sra.zw, -12.0));
    if (u_k.y > 0.0) rain = mix(rain, max(0.0, value(u_rb, u_grb, u_crb, km(ll, u_srb.xy) - u_srb.zw, -12.0)), u_k.y);
  }
  // The storms stand past the car, never between it and the camera: they rise from a ragged line.
  vec2 w = v_km + u_ground.xy;
  float rag = sin(dot(w, vec2(0.31, 0.17))) * 0.5 + sin(dot(w, vec2(-0.42, 0.63)) + 1.7) * 0.32 + sin(dot(w, vec2(0.93, -0.71))) * 0.18;
  float past = (dot(v_km, u_cut.xy) - u_cut.z) / u_cut.w + rag * 0.34;
  float stand = mix(1.0, smoothstep(0.0, 1.0, past), u_ground.z);
  // Thousands of feet to km, over 20; dBZ over 80.
  o = vec4(top * 0.3048 / 20.0 * stand, rain / 80.0, 0.0, 1.0);
}`;

export const SHAPE = `#version 300 es
precision highp float;
precision highp sampler3D;
in vec2 v_uv;
in vec2 v_km;
uniform sampler2D u_f;
uniform sampler3D u_puff;
uniform float u_R, u_tall;
uniform vec3 u_L, u_slide;
out vec4 o;
vec2 at(vec2 uv) { return texture(u_f, uv).rg; }
void main() {
  float e = 0.5 / u_R;                  // one km across the square
  // Radar bins are a kilometer or two wide: rounded off so the towers are not staircases.
  vec2 s = at(v_uv) * 0.22;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.785398;
    vec2 d = vec2(cos(a), sin(a));
    s += at(v_uv + d * e * 1.15) * 0.062;
    s += at(v_uv + d.yx * e * 2.3) * 0.0355;
  }
  // Towers and saddles wider than the radar's own steps, traveling with the storms.
  vec2 g = (v_km + u_slide.xy) / 46.0;
  float lump = textureLod(u_puff, vec3(g, u_slide.z), 1.0).r * 0.6 + textureLod(u_puff, vec3(g.yx * 2.3 + 0.4, u_slide.z + 0.5), 1.0).r * 0.4;
  // Those over heavy rain rise highest, out of the wide flat deck around them.
  s.r *= 0.77 + 0.28 * lump + 0.2 * smoothstep(0.28, 0.62, s.g);
  // The height the shadow of anything toward the sun reaches here.
  vec2 h = u_L.xy / max(length(u_L.xy), 1e-3);
  float slope = max(u_L.z, 0.035) / max(length(u_L.xy), 1e-3) / u_tall;
  float shade = 0.0;
  float r = 1.6;
  for (int i = 0; i < 20; i++) {
    shade = max(shade, at(v_uv + h * r * e).r * 20.0 - r * slope);
    r = r * 1.2 + 0.4;
  }
  // The tallest thing within about 9 km, so clear air is crossed in one stride.
  float near = s.r;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.785398 + 0.39;
    vec2 d = vec2(cos(a), sin(a));
    near = max(near, max(at(v_uv + d * e * 4.5).r, at(v_uv + d * e * 9.0).r));
  }
  o = vec4(s, clamp(shade / 20.0, 0.0, 1.0), near);
}`;

export const MARCH = `#version 300 es
precision highp float;
precision highp sampler3D;
#define PUFF ${PUFF}.0
in vec3 v_dir;
uniform sampler2D u_shape, u_lut;
uniform sampler3D u_puff;
uniform vec3 u_eye, u_L, u_S;            // km; toward the light on the storms; toward the sun
uniform vec3 u_zen, u_hor, u_beh, u_sun, u_fill;
uniform vec4 u_cut;                      // as in FIELD
uniform float u_low;
uniform vec4 u_car, u_lens;              // a circle of ground kept clear: x, y, radius, how clear
uniform vec2 u_drift;
uniform float u_base, u_grainKm, u_R, u_tall, u_evo, u_solid, u_core, u_haze, u_hazeKm, u_stars, u_shadeKm, u_near, u_shadow, u_up;
uniform int u_steps;
layout(location=0) out vec4 o_col;
layout(location=1) out vec4 o_thru;

float hash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
vec3 sky(vec3 d) {
  float e = max(d.z, 0.0);
  vec2 h = d.xy / max(length(d.xy), 1e-4);
  float s = dot(h, u_S.xy / max(length(u_S.xy), 1e-3)) * 0.5 + 0.5;
  vec3 c = mix(mix(u_beh, u_hor, s * s), u_zen, 1.0 - exp(-e * 4.4));
  float g = max(dot(d, normalize(vec3(u_S.xy, max(u_S.z, 0.0)))), 0.0);
  c += u_sun * (pow(g, 14.0) * 0.16 + pow(g, 180.0) * 0.4) * u_up;
  if (u_stars > 0.0 && e > 0.02) {
    vec3 q = d * 210.0;
    float n = hash(floor(q));
    float k = smoothstep(0.45, 0.0, length(fract(q) - 0.5));
    c += vec3(0.85, 0.92, 1.0) * k * step(0.9965, n) * (0.35 + 0.65 * fract(n * 913.0)) * u_stars * smoothstep(0.004, 0.09, e);
  }
  return c;
}
vec4 field(vec2 p) {
  vec2 uv = p / (2.0 * u_R) + 0.5;
  vec2 q = abs(uv - 0.5);
  // The square's edge fades out instead of ending in a wall.
  float k = 1.0 - smoothstep(0.44, 0.5, max(q.x, q.y));
  return k <= 0.0 ? vec4(0.0) : textureLod(u_shape, uv, 0.0) * vec4(k, k, k, 1.0);
}
/** The billows, eased between the texture's points so its grid never shows. */
vec4 puff(vec3 p, float lod) {
  vec3 q = p * PUFF - 0.5;
  vec3 i = floor(q), f = q - i;
  vec3 e = f * f * (3.0 - 2.0 * f);
  return textureLod(u_puff, (i + mix(e, f, min(lod, 1.0)) + 0.5) / PUFF, lod);
}
/** Kilometers to the storm's edge (below 0: inside it), how much of a billow is here, and its base. */
float form(vec3 p, vec3 lod, out vec4 f, out float n, out float foot) {
  float z = p.z / u_tall;
  vec3 q = vec3(p.xy - u_drift, z * 1.25);
  vec4 a = puff(vec3(q.xy, q.z + u_evo) / 12.5, lod.x);
  // The small ones lie at an angle to the large, so neither is seen to repeat.
  float b = puff(vec3(q.x * 0.8 - q.y * 0.6, q.x * 0.6 + q.y * 0.8, q.z + u_evo * 1.7) / 4.3, lod.y).r;
  n = a.r * 0.72 + b * 0.28;
  // Far off, larger ones: the small would be a regular grain.
  if (lod.z > 0.0) n = mix(n, puff(vec3(q.yx, q.z + u_evo) / 34.0, 0.0).r * 0.7 + a.r * 0.3, lod.z);
  // They swell sideways too, so a storm's walls are as full as its top.
  f = field(p.xy + (vec2(a.r, a.g) - 0.48) * (4.2 - 2.4 * lod.z));
  float top = f.r * 20.0;
  // Over the heavy rain the top boils; the deck is smooth.
  float amp = mix(0.4, 1.0, smoothstep(14.0, 42.0, f.g * 80.0));
  float crown = top + (n - 0.5) * min(top, 12.0) * 0.5 * amp;
  n = mix(0.52, n, amp);
  // The base is flat and ragged; where little rain falls it is the underside of an anvil.
  foot = u_base + (a.g - 0.4) * 1.1;
  foot = mix(max(foot, top * 0.5), foot, smoothstep(4.0, 24.0, f.g * 80.0));
  return max(z - crown, foot - z);
}
void main() {
  vec3 rd = normalize(v_dir);
  float ground = rd.z < -1e-4 ? -u_eye.z / rd.z : 1e6;

  /* The ground: shadows on it, and the haze that takes it into the sky. */
  float h = 1.0, shadow = 0.0, clear = 1.0;
  if (ground < 9e5) {
    vec2 p = u_eye.xy + rd.xy * ground;
    vec4 f = field(p);
    shadow = u_shadow * max(0.62 * smoothstep(0.3, 4.0, f.b * 20.0), 0.4 * smoothstep(2.0, 9.0, f.r * 20.0));
    float x = ground / u_hazeKm;
    h = mix(1.0 - exp(-x * x * x), 1.0, smoothstep(3.0, 5.0, x)) * u_haze;
    clear = 1.0 - u_car.w * (1.0 - smoothstep(u_car.z * 0.5, u_car.z, distance(p, u_car.xy)));
    float lens = 1.0 - u_lens.w * (1.0 - smoothstep(u_lens.z * 0.96, u_lens.z * 1.1, distance(p, u_lens.xy)));
    clear *= lens;
    // A storm throws no shade on the wind shown under it.
    shadow *= lens;
  }
  vec3 air = sky(normalize(vec3(rd.xy, max(rd.z, 0.0))));
  vec3 bg = air * h;
  float ba = 1.0 - (1.0 - h) * (1.0 - shadow);

  /* The storms. */
  float T = 1.0;
  vec3 C = vec3(0.0);
  float ceiling = 21.0 * u_tall;
  float t0 = u_near, t1 = min(ground, 460.0 + length(u_eye));
  if (u_eye.z > ceiling) { if (rd.z >= -1e-4) t1 = 0.0; else t0 = max(t0, (ceiling - u_eye.z) / rd.z); }
  else if (rd.z > 1e-4) t1 = min(t1, (ceiling - u_eye.z) / rd.z);
  vec2 inv = 1.0 / (rd.xy + sign(rd.xy + 1e-9) * 1e-6);
  vec2 a0 = (-u_R - u_eye.xy) * inv, a1 = (u_R - u_eye.xy) * inv;
  vec2 lo = min(a0, a1), hi = max(a0, a1);
  t0 = max(t0, max(lo.x, lo.y));
  t1 = min(t1, min(hi.x, hi.y));
  if (t1 > t0 && u_solid * clear > 0.01) {
    float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    float t = t0 + grain * max(0.6, t0 * 0.02);
    float before = t0, dt = 0.0;
    bool inside = false;
    float face = max(dot(rd, u_L), 0.0);
    vec3 skin = vec3(0.0);
    for (int i = 0; i < u_steps; i++) {
      if (t > t1 || T < 0.02) break;
      vec3 p = u_eye + rd * t;
      vec4 f = field(p.xy);
      float z = p.z / u_tall;
      float reach = f.a * 20.0;
      float least = max(0.3, t * 0.0055), most = max(5.0, t * 0.05);
      // Clear air: straight to where something could be.
      if (reach < 1.6 || z > reach + 3.2) { before = t; t += max(6.0, most); inside = false; continue; }
      float top = f.r * 20.0, dbz = f.g * 80.0;
      if (z > top + 7.0) { before = t; t += clamp((z - top - 6.4) * u_tall * 0.6, least * 2.0, most); inside = false; continue; }
      float px = t * u_grainKm;
      vec3 lod = vec3(clamp(log2(px / vec2(0.26, 0.09)), 0.0, 4.0), smoothstep(0.22, 0.8, px));
      float n, foot;
      float d = form(p, lod, f, n, foot);
      top = f.r * 20.0;
      dbz = f.g * 80.0;
      if (d > 0.0) {
        float step_ = clamp(d * u_tall * 0.55, least, most);
        // Rain falls behind the tornado, never over it or the car.
        float rain = z < foot ? smoothstep(20.0, 52.0, dbz) * mix(1.0, smoothstep(0.7, 1.3, (dot(p.xy, u_cut.xy) - u_cut.z) / u_cut.w), u_low) : 0.0;
        if (rain > 0.01) {
          step_ = min(step_, max(1.4, t * 0.02));
          float streak = textureLod(u_puff, vec3((p.xy - u_drift) / 3.1, z * 0.04), lod.y).g;
          float w = rain * (0.02 + 0.13 * streak);
          vec3 hue = textureLod(u_lut, vec2(clamp((dbz + 10.0) / 90.0, 0.0, 1.0), 0.5), 0.0).rgb;
          vec3 r = 1.0 - exp(-(hue * (0.3 + 0.34 * length(u_fill)) + u_fill * 0.25 + u_sun * 0.06));
          float a = 1.0 - exp(-w * clear * step_);
          C += T * a * r;
          T *= 1.0 - a;
        }
        before = t;
        t += step_;
        inside = false;
        continue;
      }
      if (!inside) {
        // Back to the very edge, so a storm's outline and folds are sharp whatever the stride was.
        float u = before, v = t;
        for (int j = 0; j < 5; j++) {
          float m = (u + v) * 0.5;
          vec4 g;
          float a, b;
          if (form(u_eye + rd * m, lod, g, a, b) < 0.0) v = m; else u = m;
        }
        t = v;
        p = u_eye + rd * t;
        z = p.z / u_tall;
        d = form(p, lod, f, n, foot);
        top = f.r * 20.0;
        dbz = f.g * 80.0;
        float e = max(0.24, t * 0.0048);
        float a, b;
        vec4 g;
        vec3 N = normalize(vec3(
          form(p + vec3(e, 0.0, 0.0), lod, g, a, b) - d,
          form(p + vec3(0.0, e, 0.0), lod, g, a, b) - d,
          form(p + vec3(0.0, 0.0, e), lod, g, a, b) - d) + 1e-5);
        float up = z / max(top, 1.0);
        float lit = smoothstep(f.b * 20.0 - 1.5, f.b * 20.0 + 1.3, z + (n - 0.5) * 2.2) * smoothstep(u_shadeKm - 0.8, u_shadeKm + 0.8, z);
        float open = 0.16 + 0.84 * smoothstep(0.02, 0.8, up);
        float fold = mix(0.5 + 0.92 * smoothstep(0.16, 0.76, n), 1.0, lod.z * 0.4);
        float under = 0.34 + 0.66 * smoothstep(0.08, 0.66, up);
        float sunny = lit * (0.1 + 0.9 * smoothstep(-0.3, 0.95, dot(N, u_L)));
        float rim = pow(1.0 - abs(dot(N, rd)), 3.0) * pow(face, 3.0) * lit;
        skin = u_sun * (sunny * fold * under * 0.82 + rim * 0.9) + u_fill * (0.12 + 0.88 * open * fold * (0.62 + 0.38 * N.z));
        // Heavy rain and hail glow through the lower half of the tower in the radar's own colors.
        vec3 hue = textureLod(u_lut, vec2(clamp((dbz + 10.0) / 90.0, 0.0, 1.0), 0.5), 0.0).rgb;
        float core = smoothstep(38.0, 60.0, dbz) * (1.0 - smoothstep(0.25, 0.85, up)) * u_core;
        skin = mix(skin, skin * 0.5 + hue * fold * (0.2 + 0.3 * open + 0.2 * lit), core);
        // The eye's own way with bright things: folds stay visible in full sun.
        skin = 1.0 - exp(-skin * 1.15);
        float x = t / (u_hazeKm * 1.25);
        skin = mix(skin, air, u_haze * (1.0 - exp(-x * x * x)));
        inside = true;
        dt = max(0.24, t * 0.003);
      }
      float thick = clamp(-d / 0.5, 0.0, 1.0) * smoothstep(1.6, 4.4, top) * 1.55;
      float a = 1.0 - exp(-thick * clear * dt);
      C += T * a * skin;
      T *= 1.0 - a;
      before = t;
      t += dt;
      dt = min(dt * 1.35, max(1.1, t * 0.0125));
    }
    // Out of looks in a tight fold: what is there is more storm, in shade, never the dark behind it.
    if (t < t1 && T > 0.02) {
      vec3 p = u_eye + rd * t;
      float z = p.z / u_tall, top = field(p.xy).r * 20.0;
      float in_ = smoothstep(2.0, 5.0, top) * smoothstep(1.5, -1.0, z - top) * smoothstep(u_base - 0.6, u_base + 0.8, z);
      float a = in_ * clear;
      C += T * a * (dot(skin, skin) > 0.0 ? skin * 0.85 : 1.0 - exp(-u_fill * 0.7));
      T *= 1.0 - a;
    }
  }
  // How solid they are goes on last: a see-through storm keeps its whole shape.
  C *= u_solid;
  T = 1.0 - (1.0 - T) * u_solid;
  o_col = vec4(C + T * bg, 1.0 - T * (1.0 - ba));
  o_thru = vec4(T, h, 0.0, 1.0);
}`;

export const LAY = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_c, u_t, u_title;
uniform vec2 u_px;                       // one of the storm picture's own pixels
uniform float u_a, u_words;
out vec4 o;
void main() {
  vec4 c = vec4(0.0);
  float t = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 d = vec2(i % 2 == 0 ? -0.4 : 0.4, i < 2 ? -0.4 : 0.4) * u_px;
    c += texture(u_c, v_uv + d) * 0.25;
    t += texture(u_t, v_uv + d).r * 0.25;
  }
  if (u_words > 0.0) {
    vec4 w = texture(u_title, vec2(v_uv.x, 1.0 - v_uv.y)) * u_words;
    // Behind the storms, but never so far that it can't be read.
    float k = 0.66 + 0.34 * t;
    c = c * (1.0 - w.a * k) + w * k;
  }
  // A grain finer than the eye keeps the dark sky from banding.
  float g = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  o = vec4(max(c.rgb + g / 255.0, 0.0), c.a) * u_a;
}`;
