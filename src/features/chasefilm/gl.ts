import type { Map as MapLibreMap } from "maplibre-gl";

/** Shared by the chase film's map layers: one shader build, one way to read the map's matrix. */
export function program(
  gl: WebGL2RenderingContext,
  name: string,
  vert: string,
  frag: string,
): WebGLProgram | null {
  const make = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      // An invisible layer looks the same as one switched off: say so out loud.
      console.error(`[${name}] shader:`, gl.getShaderInfoLog(s));
      gl.deleteShader(s);
      return null;
    }
    return s;
  };
  const v = make(gl.VERTEX_SHADER, vert);
  const f = make(gl.FRAGMENT_SHADER, frag);
  if (!v || !f) return null;
  const p = gl.createProgram()!;
  gl.attachShader(p, v);
  gl.attachShader(p, f);
  gl.linkProgram(p);
  gl.deleteShader(v);
  gl.deleteShader(f);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    console.error(`[${name}] link:`, gl.getProgramInfoLog(p));
    gl.deleteProgram(p);
    return null;
  }
  return p;
}

/** The map's matrix (web map 0 to 1 to the screen) from either map library's draw call. */
export function matrixOf(o: unknown): ArrayLike<number> {
  const d = o as { defaultProjectionData?: { mainMatrix: ArrayLike<number> } };
  return d?.defaultProjectionData?.mainMatrix ?? (o as ArrayLike<number>);
}

/** `m` moved to start from (x, y), in doubles: small numbers from there keep every meter. */
export function from(m: ArrayLike<number>, x: number, y: number) {
  const out = new Float32Array(16);
  for (let i = 0; i < 12; i++) out[i] = m[i];
  for (let i = 0; i < 4; i++) out[12 + i] = m[i] * x + m[4 + i] * y + m[12 + i];
  return out;
}

/** Runs `draw` with the state a flat layer needs and gives the map its own back. */
export function borrowed(gl: WebGL2RenderingContext, draw: () => void) {
  const cull = gl.isEnabled(gl.CULL_FACE);
  const depth = gl.isEnabled(gl.DEPTH_TEST);
  const stencil = gl.isEnabled(gl.STENCIL_TEST);
  gl.enable(gl.BLEND);
  gl.depthMask(false);
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.CULL_FACE);
  gl.disable(gl.STENCIL_TEST);
  try {
    draw();
  } finally {
    gl.blendEquation(gl.FUNC_ADD);
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
    gl.depthMask(true);
    if (cull) gl.enable(gl.CULL_FACE);
    if (depth) gl.enable(gl.DEPTH_TEST);
    if (stencil) gl.enable(gl.STENCIL_TEST);
  }
}

export type GlMap = MapLibreMap;
