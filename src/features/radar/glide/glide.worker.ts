/// <reference lib="webworker" />
import { decodeOld, decodeTile } from "@/features/replay/radar/decode";
import { tally } from "@/lib/radar/glide";
import { cells, flowOf, type Cells, type Flow } from "@/lib/targetfilm/flow";

/**
 * The smooth loop's helper (upgrade 7.3): puts a moment's radar tiles together into one picture
 * and works out which way the storms went between two of them, away from the page's own thread.
 */
export type SheetJob = {
  id: number;
  urls: string[];
  nx: number;
  ny: number;
  /** "ink": the mosaic, read back to its measurements. "rgba": a finished picture. */
  kind: "ink" | "rgba";
};
export type FlowJob = { id: number; a: Cells; b: Cells; most: number };
export type SheetOut = {
  id: number;
  w: number;
  h: number;
  px: Uint8Array;
  cells: Cells;
  /** How much of each measurement it has, for the live key (7.4). */
  tally?: Uint16Array;
};
export type FlowOut = { id: number; flow: Flow };
export type Out = SheetOut | FlowOut | { id: number; error: string };

const T = 256;

/**
 * At most this many asks at once: Iowa State's server is a university's. Eight get as much through
 * as fourteen do (24 tiles a second, measured), and none of them stall.
 */
let free = 8;
const rest = (ms: number) => new Promise((go) => setTimeout(go, ms));
const line: (() => void)[] = [];
const turn = () =>
  free > 0
    ? void free--
    : new Promise<void>((go) => {
        line.push(go);
      });
const next = () => {
  const go = line.shift();
  if (go) go();
  else free++;
};
async function tile(u: string) {
  await turn();
  try {
    for (let i = 0; i < 3; i++) {
      const r = await fetch(u, {
        mode: "cors",
        signal: AbortSignal.timeout(15_000),
      }).catch(() => null);
      // Nothing there is an answer too: an empty square. "Too many" or "busy" gets a breather.
      if (r && r.status !== 429 && r.status < 500)
        return { ok: r.ok || r.status === 404, r };
      if (i < 2) await rest(r ? 1200 * (i + 1) : 150);
    }
    return { ok: false, r: null };
  } finally {
    next();
  }
}

async function sheet(j: SheetJob): Promise<[SheetOut, Transferable[]]> {
  const [w, h] = [j.nx * T, j.ny * T];
  const canvas = new OffscreenCanvas(w, h);
  const g = canvas.getContext("2d", {
    willReadFrequently: true,
    colorSpace: "srgb",
  });
  if (!g) throw new Error("no canvas");
  let ok = 0;
  await Promise.all(
    j.urls.map(async (u, i) => {
      const { ok: here, r } = await tile(u);
      if (here) ok++;
      if (!r?.ok) return;
      const pic = await createImageBitmap(await r.blob(), {
        colorSpaceConversion: "none",
        premultiplyAlpha: "none",
      }).catch(() => null);
      if (!pic) return;
      g.drawImage(pic, (i % j.nx) * T, Math.floor(i / j.nx) * T, T, T);
      pic.close();
    }),
  );
  // A picture with holes would blink in the loop: it is left out whole.
  if (ok < j.urls.length * 0.75) throw new Error("tiles missing");
  const rgba = g.getImageData(0, 0, w, h, { colorSpace: "srgb" }).data;
  if (j.kind === "ink") {
    const v = (j.urls[0].includes("N0R") ? decodeOld : decodeTile)(rgba);
    const px = new Uint8Array(v.length * 2);
    for (let i = 0; i < v.length; i++)
      if (v[i]) {
        px[i * 2] = v[i];
        px[i * 2 + 1] = 255;
      }
    const c = cells(v, w, h);
    const t = tally(v, w, h);
    return [
      { id: j.id, w, h, px, cells: c, tally: t },
      [px.buffer, c.d.buffer, t.buffer],
    ];
  }
  const gray = new Uint8Array(w * h);
  const px = new Uint8Array(rgba.length);
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    const a = rgba[p + 3];
    if (!a) continue;
    px[p] = (rgba[p] * a) / 255;
    px[p + 1] = (rgba[p + 1] * a) / 255;
    px[p + 2] = (rgba[p + 2] * a) / 255;
    px[p + 3] = a;
    gray[i] = px[p] * 0.35 + px[p + 1] * 0.45 + px[p + 2] * 0.2;
  }
  const c = cells(gray, w, h, 24);
  return [{ id: j.id, w, h, px, cells: c }, [px.buffer, c.d.buffer]];
}

self.onmessage = async (e: MessageEvent<SheetJob | FlowJob>) => {
  const j = e.data;
  const say = (o: Out, t: Transferable[] = []) =>
    self.postMessage(o, { transfer: t });
  try {
    if ("urls" in j) say(...(await sheet(j)));
    else {
      const flow = flowOf(j.a, j.b, j.most);
      say({ id: j.id, flow }, [flow.d.buffer]);
    }
  } catch (err) {
    say({ id: j.id, error: String(err) });
  }
};
