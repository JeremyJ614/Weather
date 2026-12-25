import type { TvHandle } from "@/features/tv/capture";
import { drawStrip, kitLogo } from "./mark";
import type { Kind } from "./size";

/**
 * The cover for a post (upgrade 12.1, zzw8:1): the page at its best moment, a little closer, under
 * one big headline a thumb can't scroll past.
 */
export async function makeCover(
  h: TvHandle,
  o: { kind: Kind; secs: number; title: string; kick: string },
): Promise<Blob> {
  const had = h.bare(true);
  let still: HTMLCanvasElement;
  try {
    if (o.kind === "image") still = await h.snap(1, false);
    else {
      // Two thirds in, a story has shown its number and hasn't started to leave.
      const mo = await h.begin(1, false, { fps: 10 });
      try {
        if (mo.fixed) await mo.seek(Math.max(1, Math.round(o.secs * 6.6)), 1e9);
        await mo.refresh();
        const c = await mo.frame();
        still = document.createElement("canvas");
        still.width = c.width;
        still.height = c.height;
        still.getContext("2d")!.drawImage(c, 0, 0);
      } finally {
        mo.end();
      }
    }
  } finally {
    h.bare(false);
  }
  const { width: w, height: ht } = still;
  const kit = h.kit();
  const root = getComputedStyle(document.documentElement);
  const disp =
    root.getPropertyValue("--ff-barlowc").trim() ||
    getComputedStyle(document.body).fontFamily;
  const [logo] = await Promise.all([
    kitLogo(kit),
    document.fonts.load(`800 90px ${disp}`, "AaZz09").catch(() => {}),
  ]);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = ht;
  const g = c.getContext("2d")! as CanvasRenderingContext2D & {
    letterSpacing?: string;
  };
  g.imageSmoothingQuality = "high";
  const z = 1.08;
  g.drawImage(still, (w - w * z) / 2, (ht - ht * z) / 2, w * z, ht * z);
  const n = parseInt(kit.ink.slice(1), 16);
  const ink = (a: number) =>
    `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
  const fade = g.createLinearGradient(0, 0, 0, ht);
  // A page that draws its own headline keeps it, quieter, under the dark.
  fade.addColorStop(0, ink(had ? 0.35 : 0.9));
  fade.addColorStop(0.26, ink(had ? 0 : 0.55));
  fade.addColorStop(0.42, ink(0));
  fade.addColorStop(0.7, ink(0.72));
  fade.addColorStop(1, ink(0.97));
  g.fillStyle = fade;
  g.fillRect(0, 0, w, ht);

  const u = Math.min(w, ht * 0.95) / 1080;
  const x = 64 * u;
  const room = w - x * 2 - 26 * u;
  // The biggest size that fits three lines.
  let px = 148 * u;
  let rows: string[] = [];
  for (;;) {
    g.font = `800 ${px}px ${disp}`;
    g.letterSpacing = `${px * 0.005}px`;
    rows = [""];
    for (const word of o.title.toUpperCase().split(/\s+/)) {
      const t = `${rows[rows.length - 1]} ${word}`.trim();
      if (g.measureText(t).width <= room || !rows[rows.length - 1])
        rows[rows.length - 1] = t;
      else rows.push(word);
    }
    if (
      px < 44 * u ||
      (rows.length <= 3 && rows.every((r) => g.measureText(r).width <= room))
    )
      break;
    px *= 0.93;
  }
  const lh = px * 0.94;
  const base = ht - 118 * u;
  const top = base - lh * rows.length;
  g.shadowColor = "rgba(0,0,0,0.65)";
  g.shadowBlur = 26 * u;
  g.shadowOffsetY = 6 * u;
  rows.forEach((r, i) => {
    const y = top + lh * (i + 0.84);
    const f = g.createLinearGradient(0, y - px * 0.75, 0, y + px * 0.1);
    f.addColorStop(0, "#ffffff");
    f.addColorStop(0.6, "#f4f7ff");
    f.addColorStop(1, kit.accent);
    g.fillStyle = f;
    g.fillText(r, x + 26 * u, y);
  });
  g.shadowBlur = 18 * u;
  g.shadowColor = kit.accent;
  g.shadowOffsetY = 0;
  g.fillStyle = kit.accent;
  g.beginPath();
  g.roundRect(x, top + lh * 0.1, 7 * u, lh * rows.length - lh * 0.14, 4 * u);
  g.fill();
  if (o.kick) {
    g.font = `700 ${34 * u}px ${disp}`;
    g.letterSpacing = `${5 * u}px`;
    g.shadowBlur = 10 * u;
    g.shadowColor = "rgba(0,0,0,0.7)";
    g.fillText(o.kick.toUpperCase().slice(0, 44), x + 28 * u, top - 14 * u);
  }
  g.shadowBlur = 0;
  g.letterSpacing = "0px";
  drawStrip(c, kit, logo, { credits: h.hasMap() });
  return new Promise((ok, no) =>
    c.toBlob(
      (b) => (b ? ok(b) : no(new Error("The cover came out empty."))),
      "image/jpeg",
      0.93,
    ),
  );
}
