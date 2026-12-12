/**
 * The wave forecast as a 3D sea (Jay's Social Corner, Wave Forecast 3D): the WaveWatch III heights
 * become a mesh that rises where the model has big waves, seen from a camera that orbits a little,
 * lit from one side, with a skirt round the edge like a block cut out of the ocean. The mesh's
 * overall shape is the model's heights; the small ripples that run along the model's wave direction
 * are only there to make the surface read as water, and stay a fraction of the height. Drawn with
 * the 2D canvas (no extra library): every quad is painted far to near.
 */
export const NONE = 65535;

/** What the sea needs from the wave grid (the scene's `Built` has all of it). */
export type SeaGrid = {
  W: number;
  H: number;
  /** West, south, east, north of the picture, in degrees (Mercator space). */
  box: [number, number, number, number];
  nx: number;
  ny: number;
  dx: number;
  dy: number;
  d: Uint8Array;
  per: number;
  /** One smooth field per forecast time, hundredths of a meter, NONE over land. */
  fields: Uint16Array[];
};

const mercY = (lat: number) =>
  Math.log(
    Math.tan(Math.PI / 4 + (Math.max(-85, Math.min(85, lat)) * Math.PI) / 360),
  );
const unY = (y: number) =>
  ((2 * Math.atan(Math.exp(y)) - Math.PI / 2) * 180) / Math.PI;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export type SeaView = {
  g: CanvasRenderingContext2D;
  /** Where the sea may go on the picture: left, top, right, bottom. */
  rect: [number, number, number, number];
  sec: number;
  /** The forecast time the clock sits at: field `i`, `k` of the way to the next. */
  i: number;
  k: number;
  /** Turn of the camera around the sea (radians), and how far it looks down (radians). */
  yaw: number;
  pitch: number;
  /** Height of a meter of wave, in widths of the sea. */
  zs: number;
  /** Fade of the whole sea, 0 to 1. */
  fade: number;
  u: number;
  /** The biggest wave in view, shown as a column of light. */
  peak: { lon: number; lat: number; v: number } | null;
  /** The color ramp: little-endian RGBA for each hundredth of a meter. */
  ramp: Uint32Array;
  /** Ink for the sea's edge and the column. */
  edge: string;
};

export function makeSea(grid: SeaGrid, mx: number) {
  const { W, H, box, nx, ny, dx, dy } = grid;
  const [bw, bs, be, bn] = box;
  const my0 = mercY(bs);
  const my1 = mercY(bn);
  const depth = (my1 - my0) / (((be - bw) * Math.PI) / 180);
  const my = Math.max(8, Math.round(mx * depth));
  const row = mx + 1;
  const nv = row * (my + 1);
  const pix = new Int32Array(nv);
  const cell = new Int32Array(nv);
  const X = new Float32Array(nv);
  const Y = new Float32Array(nv);
  for (let b = 0; b <= my; b++)
    for (let a = 0; a <= mx; a++) {
      const v = b * row + a;
      const fx = a / mx;
      const fy = b / my;
      pix[v] =
        Math.min(H - 1, Math.round(fy * (H - 1))) * W +
        Math.min(W - 1, Math.round(fx * (W - 1)));
      const lon = bw + fx * (be - bw);
      const lat = unY(my1 - fy * (my1 - my0));
      const gx = clamp(Math.round((lon - (bw + dx / 2)) / dx), 0, nx - 1);
      const gy = clamp(Math.round((lat - (bs + dy / 2)) / dy), 0, ny - 1);
      cell[v] = gy * nx + gx;
      X[v] = fx - 0.5;
      Y[v] = (0.5 - fy) * depth;
    }
  // The skirt round the block: pairs of edge vertices and which side they are on.
  const skirt: [number, number, number][] = [];
  for (let a = 0; a < mx; a++) {
    skirt.push([my * row + a, my * row + a + 1, 0]);
    skirt.push([a, a + 1, 1]);
  }
  for (let b = 0; b < my; b++) {
    skirt.push([b * row, (b + 1) * row, 2]);
    skirt.push([b * row + mx, (b + 1) * row + mx, 3]);
  }
  const quads = mx * my;
  const faces = quads + skirt.length;
  // Per vertex, per frame.
  const Z = new Float32Array(nv);
  const HM = new Float32Array(nv);
  const land = new Uint8Array(nv);
  /** 1 for land that touches the sea: it takes the sea's height, so only the rest paints as land. */
  const wet = new Uint8Array(nv);
  const sx = new Float32Array(nv);
  const sy = new Float32Array(nv);
  const bx = new Float32Array(nv);
  const by = new Float32Array(nv);
  const sd = new Float32Array(nv);
  const key = new Float32Array(faces);
  // Face numbers in paint order; kept between frames, so each sort starts nearly sorted.
  const pos = Array.from({ length: faces }, (_, j) => j);

  /** Where a longitude and latitude sit on the sea, in its own units. */
  const at = (lon: number, lat: number) => ({
    x: (lon - bw) / (be - bw) - 0.5,
    y: (0.5 - (my1 - mercY(lat)) / (my1 - my0)) * depth,
  });

  function draw(v: SeaView) {
    const { g, rect, sec, i, k, yaw, pitch, zs, fade, u } = v;
    const A = grid.fields[i];
    const B = grid.fields[Math.min(i + 1, grid.fields.length - 1)];
    const dBase = i * grid.per;
    const kw = (Math.PI * 2) / 0.13;
    const om = kw * 0.05;
    for (let q = 0; q < nv; q++) {
      const a = A[pix[q]];
      const b = B[pix[q]];
      wet[q] = 0;
      if (a === NONE && b === NONE) {
        land[q] = 1;
        Z[q] = 0;
        HM[q] = 0;
        continue;
      }
      land[q] = 0;
      const va = a === NONE ? b : a;
      const vb = b === NONE ? a : b;
      const hv = (va + (vb - va) * k) / 100;
      HM[q] = hv;
      const dd = grid.d[dBase + cell[q]];
      const travel =
        (((dd === 255 ? 0 : (dd * 360) / 254) + 180) * Math.PI) / 180;
      const ph =
        (X[q] * Math.sin(travel) + Y[q] * Math.cos(travel)) * kw - sec * om;
      const amp = 0.0055 * (0.15 + 0.85 * clamp(hv / 5, 0, 1));
      Z[q] = hv * zs + amp * (Math.sin(ph) + 0.35 * Math.sin(ph * 2.3 + 1.7));
    }
    // Land that touches the sea takes the sea's height beside it, so the coast is one smooth edge
    // and not a cliff down to the ground.
    for (let b = 0; b <= my; b++)
      for (let a = 0; a <= mx; a++) {
        const q = b * row + a;
        if (land[q] !== 1) continue;
        let n = 0;
        let z = 0;
        let hm = 0;
        for (const [da, db] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const a2 = a + da;
          const b2 = b + db;
          if (a2 < 0 || a2 > mx || b2 < 0 || b2 > my) continue;
          const r = b2 * row + a2;
          // Only the sea itself (land that is already wet is not counted twice).
          if (land[r] === 0) {
            n++;
            z += Z[r];
            hm += HM[r];
          }
        }
        if (n) {
          wet[q] = 1;
          Z[q] = z / n;
          HM[q] = hm / n;
        }
      }
    // The camera: turn about the vertical, then look down from the south.
    const cyw = Math.cos(yaw);
    const syw = Math.sin(yaw);
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    const dist = 2.3;
    /** A point of the sea before it is fitted to the picture: right, up and how far away. */
    const look = (x: number, y: number, z: number) => {
      const x1 = x * cyw - y * syw;
      const y1 = x * syw + y * cyw;
      const dep = y1 * cp - z * sp;
      const s = 1 / (dist + dep);
      return [x1 * s, (z * cp + y1 * sp) * s, dep] as const;
    };
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let dMin = Infinity;
    let dMax = -Infinity;
    for (let q = 0; q < nv; q++) {
      const [x, y, dep] = look(X[q], Y[q], Z[q]);
      bx[q] = x;
      by[q] = y;
      sd[q] = dep;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
      dMin = Math.min(dMin, dep);
      dMax = Math.max(dMax, dep);
    }
    // The block's bottom corners count too, so the whole block fits the room it has.
    const floor = -0.045;
    for (const q of [0, mx, my * row, my * row + mx]) {
      const [x, y] = look(X[q], Y[q], floor);
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
    const [r0, r1, r2, r3] = rect;
    const S = Math.min((r2 - r0) / (maxX - minX), (r3 - r1) / (maxY - minY));
    const ox = r0 + (r2 - r0) / 2 - ((minX + maxX) / 2) * S;
    const oy = r1 + (r3 - r1) / 2 + ((minY + maxY) / 2) * S;
    for (let q = 0; q < nv; q++) {
      sx[q] = ox + bx[q] * S;
      sy[q] = oy - by[q] * S;
    }
    const span = Math.max(1e-6, dMax - dMin);
    const fog = (d: number) => 1 - (0.38 * (d - dMin)) / span;

    // How far away every face is: the far ones are painted first.
    for (let b = 0; b < my; b++)
      for (let a = 0; a < mx; a++) {
        const v00 = b * row + a;
        key[b * mx + a] =
          (sd[v00] + sd[v00 + 1] + sd[v00 + row] + sd[v00 + row + 1]) / 4;
      }
    for (let s = 0; s < skirt.length; s++)
      key[quads + s] = (sd[skirt[s][0]] + sd[skirt[s][1]]) / 2;
    pos.sort((p, q) => key[q] - key[p]);

    g.save();
    g.globalAlpha = fade;
    g.lineJoin = "round";
    const light = [-0.42, 0.5, 0.75];
    const ln = Math.hypot(light[0], light[1], light[2]);
    const lx = light[0] / ln;
    const ly = light[1] / ln;
    const lz = light[2] / ln;
    const cellW = 1 / mx;
    const cellD = depth / my;
    const rgb = (
      r: number,
      gg: number,
      bb: number,
      f: number,
      glint: number,
    ) => {
      const c = (x: number) => Math.round(clamp(x * f + 255 * glint, 0, 255));
      return `rgb(${c(r)},${c(gg)},${c(bb)})`;
    };
    for (const id of pos) {
      if (id >= quads) {
        const [p, q, side] = skirt[id - quads];
        const [x0, y0] = look(X[p], Y[p], floor);
        const [x1, y1] = look(X[q], Y[q], floor);
        g.beginPath();
        g.moveTo(sx[p], sy[p]);
        g.lineTo(sx[q], sy[q]);
        g.lineTo(ox + x1 * S, oy - y1 * S);
        g.lineTo(ox + x0 * S, oy - y0 * S);
        g.closePath();
        const c =
          v.ramp[Math.round(clamp(((HM[p] + HM[q]) / 2) * 100, 0, 1500))];
        const dark = [0.5, 0.36, 0.58, 0.42][side];
        g.fillStyle = rgb(
          c & 255,
          (c >> 8) & 255,
          (c >> 16) & 255,
          dark * fog((sd[p] + sd[q]) / 2),
          0,
        );
        g.fill();
        continue;
      }
      const v00 = Math.floor(id / mx) * row + (id % mx);
      const v10 = v00 + 1;
      const v01 = v00 + row;
      const v11 = v01 + 1;
      const dry = (q: number) => (land[q] === 1 && wet[q] === 0 ? 1 : 0);
      const lands = dry(v00) + dry(v10) + dry(v01) + dry(v11);
      const f0 = fog((sd[v00] + sd[v11]) / 2);
      let col: string;
      if (lands >= 3) col = rgb(26, 34, 52, 0.9 * f0, 0);
      else {
        const hv = (HM[v00] + HM[v10] + HM[v01] + HM[v11]) / (4 - lands);
        const c = v.ramp[Math.round(clamp(hv * 100, 0, 1500))];
        const dzdx = (Z[v10] + Z[v11] - Z[v00] - Z[v01]) / (2 * cellW);
        const dzdy = (Z[v00] + Z[v10] - Z[v01] - Z[v11]) / (2 * cellD);
        const nl = Math.hypot(dzdx, dzdy, 1);
        const dif = Math.max(0, (-dzdx * lx - dzdy * ly + lz) / nl);
        // A glint where the face turns toward the light and the camera.
        const hx = lx;
        const hy = ly - cp * 0.6;
        const hz = lz + sp * 0.6;
        const hn = Math.hypot(hx, hy, hz);
        const glint =
          0.32 *
          Math.pow(Math.max(0, (-dzdx * hx - dzdy * hy + hz) / nl / hn), 38);
        col = rgb(
          c & 255,
          (c >> 8) & 255,
          (c >> 16) & 255,
          (0.5 + 0.8 * dif) * f0,
          glint,
        );
      }
      g.beginPath();
      g.moveTo(sx[v00], sy[v00]);
      g.lineTo(sx[v10], sy[v10]);
      g.lineTo(sx[v11], sy[v11]);
      g.lineTo(sx[v01], sy[v01]);
      g.closePath();
      g.fillStyle = col;
      g.fill();
      g.lineWidth = 0.8;
      g.strokeStyle = col;
      g.stroke();
    }
    // The biggest wave in view: a column of light standing on it.
    if (v.peak) {
      const p = at(v.peak.lon, v.peak.lat);
      const z0 = v.peak.v * zs;
      const [bxp, byp] = look(p.x, p.y, z0);
      const [txp, typ0] = look(p.x, p.y, z0 + 0.12);
      // Never taller than the room above the sea.
      const typ = Math.min(typ0, (oy - r1) / S);
      const x0 = ox + bxp * S;
      const y0 = oy - byp * S;
      const beat = (sec * 0.9) % 1;
      g.lineCap = "round";
      const grad = g.createLinearGradient(0, y0, 0, oy - typ * S);
      grad.addColorStop(0, "rgba(255,255,255,0.95)");
      grad.addColorStop(1, "rgba(255,255,255,0)");
      g.strokeStyle = grad;
      g.lineWidth = 4 * u;
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(ox + txp * S, oy - typ * S);
      g.stroke();
      g.beginPath();
      g.ellipse(
        x0,
        y0,
        (10 + 36 * beat) * u,
        (10 + 36 * beat) * u * Math.max(0.3, sp),
        0,
        0,
        Math.PI * 2,
      );
      g.lineWidth = 3 * u;
      g.strokeStyle = `rgba(255,255,255,${0.9 * (1 - beat)})`;
      g.stroke();
      g.beginPath();
      g.arc(x0, y0, 6 * u, 0, Math.PI * 2);
      g.fillStyle = "#fff";
      g.fill();
    }
    g.restore();
  }
  return { draw, depth };
}
export type Sea = ReturnType<typeof makeSea>;
