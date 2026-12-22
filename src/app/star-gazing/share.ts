import { card, stamp } from "@/features/share/card";
import { poster } from "@/features/maps/nationalShare";
import type { Swatch } from "@/features/maps/UsMap";
import { lit } from "@/lib/colors/lit";

export type Night = {
  place: string;
  score: number;
  band: string;
  color: string;
  read: string;
  tiles: { k: string; v: string }[];
};
const SOURCE =
  "Open-Meteo model forecasts; sun and moon computed for each place";
const heroOf = (n: Night) => ({
  color: n.color,
  dial: {
    frac: n.score / 100,
    big: String(n.score),
    small: "best tonight",
    kicker: `Tonight · ${n.place}`,
  },
  name: n.band,
  body: n.read,
});

/** The Star Gazing map's share picture (W5): your night on the dial, the sky on the page's map. */
export async function starsCard(o: {
  map: HTMLCanvasElement;
  title: string;
  legend: Swatch[];
  night: Night | null;
  /** Only the map and its key (W18). */
  plain: boolean;
}) {
  return poster({
    bare: o.plain && [o.title, stamp()],
    page: "Star Gazing Forecast",
    sub: o.title,
    story: o.night ? heroOf(o.night) : undefined,
    legend: o.legend,
    map: o.map,
    tiles: o.night?.tiles,
    panels: [
      {
        label: "Reading the colors",
        bullets: [
          "80 and up is pristine: the Milky Way's dust lanes and faint galaxies.",
          "60 to 79 is excellent; 40 to 59 is good for planets, the Moon and bright clusters.",
          "Below 20 the sky is washed out by cloud, moonlight or haze.",
        ],
      },
      {
        label: "How the score works",
        text: "Darkness, cloud at three heights, moonlight, humidity, haze and rain, multiplied into one number out of 100.",
      },
    ],
    source: SOURCE,
  });
}

export type HourBar = {
  at: Date;
  score: number;
  color: string;
  /** 0 daylight to 1 fully dark. */
  dark: number;
  why: string;
};

/** Hour by Hour as a picture (W5): 36 hours of sky, day into night, with each hour's score. */
export async function hoursCard(o: {
  hours: HourBar[];
  night: Night | null;
  /** Only the bars and what their colors mean (W18). */
  plain: boolean;
  bands: [string, string][];
}) {
  const hrs = o.hours;
  const dark = hrs.filter((h) => h.dark > 0);
  const best = (dark.length ? dark : hrs).reduce((a, b) =>
    b.score > a.score ? b : a,
  );
  const hr = (d: Date) => d.toLocaleTimeString("en-US", { hour: "numeric" });
  const day = (d: Date) => d.toLocaleDateString("en-US", { weekday: "short" });
  const c = await card(
    "Stargazing by the Hour",
    `${o.night ? `${o.night.place} · ` : ""}the next ${hrs.length} hours`,
    lit(best.color),
    o.plain && [
      `Stargazing, hour by hour${o.night ? `: ${o.night.place}` : ""}`,
      `Score out of 100 · from ${stamp(hrs[0].at)}`,
    ],
  );
  c.hero({
    frac: best.score / 100,
    color: best.color,
    big: String(best.score),
    small: "out of 100",
    kicker: "The best hour to look up",
    name: `${day(best.at)} ${hr(best.at)}`,
    body: o.night?.read ?? best.why,
  });
  // The sky behind the bars: each hour's own light, blending into the next.
  const g = c.g;
  const t = c.t;
  const X = c.x;
  const W = c.w;
  const Y = c.y;
  const H = 560;
  const bw = W / hrs.length;
  const sky = g.createLinearGradient(X, 0, X + W, 0);
  const mix = (a: number[], b: number[], f: number) =>
    `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * f)).join(",")})`;
  hrs.forEach((h, i) =>
    sky.addColorStop(
      (i + 0.5) / hrs.length,
      mix([58, 84, 128], [7, 9, 26], h.dark),
    ),
  );
  c.glow(40);
  g.fillStyle = "#000";
  c.rr(X, Y, W, H, 26);
  g.fill();
  c.reset();
  g.save();
  c.rr(X, Y, W, H, 26);
  g.clip();
  g.fillStyle = sky;
  g.fillRect(X, Y, W, H);
  // Stars where it is dark, brighter as the score climbs (fixed places, not random).
  for (let i = 0; i < 420; i++) {
    const fx = (i * 0.61803398875) % 1;
    const h = hrs[Math.min(hrs.length - 1, Math.floor(fx * hrs.length))];
    const a = h.dark * (h.score / 100) * (0.35 + ((i * 7) % 10) / 14);
    if (a < 0.03) continue;
    g.globalAlpha = Math.min(1, a);
    g.fillStyle = "#fff";
    g.beginPath();
    g.arc(
      X + fx * W,
      Y + ((i * 0.7548776662) % 1) * (H - 40),
      i % 17 ? 1.3 : 2.5,
      0,
      Math.PI * 2,
    );
    g.fill();
  }
  g.globalAlpha = 1;
  const base = Y + H - 54;
  const top = Y + 64;
  c.font(600, 15);
  for (const v of [25, 50, 75, 100]) {
    const y = base - (v / 100) * (base - top);
    g.fillStyle = "rgba(255,255,255,0.13)";
    g.fillRect(X, y, W, 1);
    g.fillStyle = "rgba(255,255,255,0.65)";
    g.fillText(String(v), X + 12, y - 6);
  }
  g.textAlign = "center";
  hrs.forEach((h, i) => {
    const x = X + i * bw;
    const bh = Math.max(4, (h.score / 100) * (base - top));
    const tone = lit(h.color);
    const f = g.createLinearGradient(0, base - bh, 0, base);
    f.addColorStop(0, tone);
    f.addColorStop(1, h.color);
    g.fillStyle = f;
    g.globalAlpha = h.dark > 0 ? 1 : 0.5;
    g.shadowColor = tone;
    g.shadowBlur = h === best ? 34 : h.dark > 0 ? 12 : 0;
    c.rr(x + 3, base - bh, bw - 6, bh, 6);
    g.fill();
    g.shadowBlur = 0;
    g.globalAlpha = 1;
    if (h === best) {
      c.font(800, 30, true);
      g.fillStyle = "#fff";
      g.fillText(
        String(h.score),
        Math.min(X + W - 28, Math.max(X + 28, x + bw / 2)),
        base - bh - 14,
      );
    }
    if (i % 4 === 0) {
      c.font(700, 16);
      g.fillStyle = "#fff";
      g.fillText(
        hr(h.at).replace(" ", ""),
        Math.max(X + 32, x + bw / 2),
        base + 33,
      );
    }
  });
  c.reset();
  g.restore();
  g.strokeStyle = t.accent;
  g.globalAlpha = 0.55;
  g.lineWidth = 1.5;
  c.rr(X + 0.75, Y + 0.75, W - 1.5, H - 1.5, 26);
  g.stroke();
  c.reset();
  c.y = Y + H + 34;
  if (o.plain) c.legend(o.bands);
  if (o.night) c.tiles(o.night.tiles);
  c.panel("The best dark hours", null, () => {
    const picks = [...(dark.length ? dark : hrs)]
      .sort((a, b) => b.score - a.score)
      .slice(0, 6)
      .sort((a, b) => a.at.getTime() - b.at.getTime());
    for (const h of picks) {
      c.font(700, 22);
      g.fillStyle = t.text;
      g.fillText(`${day(h.at)} ${hr(h.at)}`, c.x, c.y + 24);
      c.font(800, 26, true);
      g.fillStyle = lit(h.color);
      g.fillText(String(h.score), c.x + 170, c.y + 25);
      c.font(500, 20);
      g.fillStyle = t.muted;
      g.fillText(h.why, c.x + 240, c.y + 23, c.w - 240);
      c.y += 34;
      const x0 = c.x;
      const w0 = c.w;
      c.meter(h.score / 100, lit(h.color), [], 7);
      c.x = x0;
      c.w = w0;
      c.y += 17;
    }
  });
  c.panel("How to use it", null, () =>
    c.bullets([
      "Bright bars over a dark sky are your best window; faded bars are daylight or twilight.",
      "Give your eyes 20 minutes away from lights before you judge the sky.",
    ]),
  );
  return c.finish(`Source: ${SOURCE}. weather.sswx.space`);
}
