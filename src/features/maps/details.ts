import type { MapDetail } from "./UsMap";

/**
 * "Share details?" on a national map: the saved picture gets a panel under it listing what was
 * picked (a tornado's rating, length, width, toll and where it went; a warning's type, time and
 * place), in two columns when there's room. Loaded only when someone shares with details.
 */
export async function addDetails(png: Blob, items: MapDetail[]): Promise<Blob> {
  const img = await createImageBitmap(png);
  const css = getComputedStyle(document.documentElement);
  const font = getComputedStyle(document.body).fontFamily;
  const bg = css.getPropertyValue("--bg").trim() || "#0b0c14";
  const line = css.getPropertyValue("--line").trim() || "#262a40";
  const muted = css.getPropertyValue("--muted").trim() || "#a3a8bd";
  const accent = css.getPropertyValue("--accent").trim() || "#d9b76f";
  const k = img.width / 975; // the map pictures are drawn at 2×
  // A founder's campaign can list many more, three across.
  const shown = items.slice(0, 60);
  const cols = shown.length > 24 ? 3 : shown.length > 1 ? 2 : 1;
  const colW = (img.width - 56 * k - (cols - 1) * 20 * k) / cols;
  const rowH = (i: MapDetail) => (30 + i.lines.length * 19) * k;
  const rows: MapDetail[][] = [];
  for (let i = 0; i < shown.length; i += cols)
    rows.push(shown.slice(i, i + cols));
  const head = 46 * k;
  const more = items.length > shown.length ? 26 * k : 0;
  const panel =
    head +
    rows.reduce((h, r) => h + Math.max(...r.map(rowH)) + 14 * k, 0) +
    more +
    20 * k;
  const c = document.createElement("canvas");
  c.width = img.width;
  c.height = img.height + panel;
  const g = c.getContext("2d")!;
  g.fillStyle = bg;
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0);
  let y = img.height;
  g.fillStyle = line;
  g.fillRect(28 * k, y, c.width - 56 * k, 1 * k);
  g.fillStyle = accent;
  g.font = `700 ${13 * k}px ${font}`;
  g.fillText(`DETAILS · ${items.length} PICKED`, 28 * k, y + 30 * k);
  y += head;
  for (const r of rows) {
    r.forEach((it, j) => {
      const x = 28 * k + j * (colW + 20 * k);
      g.fillStyle = it.color;
      g.fillRect(x, y + 2 * k, 4 * k, rowH(it) - 8 * k);
      g.fillStyle = "#ffffff";
      g.font = `700 ${15 * k}px ${font}`;
      g.fillText(fit(g, it.title, colW - 16 * k), x + 14 * k, y + 16 * k);
      g.fillStyle = muted;
      g.font = `500 ${13 * k}px ${font}`;
      it.lines.forEach((l, n) =>
        g.fillText(fit(g, l, colW - 16 * k), x + 14 * k, y + (36 + n * 19) * k),
      );
    });
    y += Math.max(...r.map(rowH)) + 14 * k;
  }
  if (more) {
    g.fillStyle = muted;
    g.font = `600 ${13 * k}px ${font}`;
    g.fillText(
      `and ${items.length - shown.length} more on the map`,
      28 * k,
      y + 14 * k,
    );
  }
  return new Promise<Blob>((ok) => c.toBlob((b) => ok(b!), "image/png"));
}

/** Shortens text with an ellipsis to fit `w`. */
function fit(g: CanvasRenderingContext2D, t: string, w: number) {
  if (g.measureText(t).width <= w) return t;
  let s = t;
  while (s.length > 1 && g.measureText(`${s}…`).width > w) s = s.slice(0, -1);
  return `${s}…`;
}
