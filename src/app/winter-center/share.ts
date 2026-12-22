import { S, card, stamp } from "@/features/share/card";
import { openStage, shareStyle } from "@/features/share/stage";

type City = {
  city: string;
  lat: number;
  lon: number;
  total: number;
  days: number[];
};
const ICE = "#bfe6ff";
const MW = 968;
const MH = 640;

/** Each city's snow standing on the page's basemap as a column of light. */
async function snowMap(list: City[], max: number, disp: string) {
  const cv = document.createElement("canvas");
  cv.width = MW * S;
  cv.height = MH * S;
  const g = cv.getContext("2d")!;
  g.scale(S, S);
  const st = await openStage({
    style: shareStyle("winter-center") ?? "storm-gray",
    w: MW,
    h: MH,
    scale: S,
    bounds: [-123.5, 28.5, -67.5, 48.5],
    padding: { top: 120, bottom: 6, left: 14, right: 14 },
    pitch: 42,
    terrain: true,
  });
  try {
    await st.settle();
    await st.draw(g, 0, 0);
    const at = list
      .map((x) => ({ x, p: st.at(x.lon, x.lat) }))
      .sort((a, b) => a.p[1] - b.p[1]);
    const tall = (x: City) => 22 + (x.total / max) * 170;
    for (const { x, p } of at) {
      const h = tall(x);
      const f = g.createLinearGradient(0, p[1] - h, 0, p[1]);
      f.addColorStop(0, "#ffffff");
      f.addColorStop(0.35, ICE);
      f.addColorStop(1, "rgba(90,170,255,0.55)");
      g.shadowColor = ICE;
      g.shadowBlur = 22;
      g.fillStyle = "rgba(191,230,255,0.5)";
      g.beginPath();
      g.ellipse(p[0], p[1], 16, 7, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = f;
      g.beginPath();
      g.roundRect(p[0] - 7, p[1] - h, 14, h, 7);
      g.fill();
      g.shadowBlur = 0;
    }
    // Amounts over the columns, the deepest first, none on top of another.
    const used: number[][] = [];
    g.textAlign = "center";
    g.lineJoin = "round";
    g.font = `800 24px ${disp}`;
    for (const { x, p } of [...at].sort((a, b) => b.x.total - a.x.total)) {
      const label = `${x.total.toFixed(1)}″`;
      const w = g.measureText(label).width / 2 + 5;
      const ly = p[1] - tall(x) - 10;
      const lx = Math.min(MW - w - 8, Math.max(w + 8, p[0]));
      if (
        used.some(
          (u) => Math.abs(u[0] - lx) < u[2] + w && Math.abs(u[1] - ly) < 27,
        )
      )
        continue;
      used.push([lx, ly, w]);
      g.lineWidth = 6;
      g.strokeStyle = "rgba(6,10,20,0.85)";
      g.strokeText(label, lx, ly);
      g.fillStyle = "#fff";
      g.fillText(label, lx, ly);
    }
  } finally {
    st.close();
  }
  return cv;
}

/** The Snowfall Index as a picture (W5): the snowiest city, the map, the ranking, day by day. */
export async function snowfallCard(
  cities: City[],
  /** Only the map and the ranking (W18). */
  plain: boolean,
): Promise<Blob> {
  const list = [...cities].sort((a, b) => b.total - a.total);
  const top = list[0];
  const c = await card(
    "Snowfall Index",
    "Snow in the next 5 days for 30 snow-belt and mountain cities",
    ICE,
    plain && ["Snow in the next 5 days", `Inches by city · ${stamp()}`],
  );
  const feet = list.filter((x) => x.total >= 6).length;
  const deepest = Math.max(...top.days);
  const dayName = (i: number) =>
    new Date(Date.now() + i * 86_400_000).toLocaleDateString("en-US", {
      weekday: "long",
    });
  c.hero({
    // The dial fills at two feet.
    frac: top.total / 24,
    color: ICE,
    big: `${top.total.toFixed(1)}″`,
    small: "in 5 days",
    kicker: "Snowiest city ahead",
    name: top.city,
    body: `${dayName(top.days.indexOf(deepest))} brings the most, ${deepest.toFixed(1)} inches. ${list.length} of the 30 cities have snow on the way.`,
  });
  // Alaska's cities are in the ranking; the map frames the lower 48.
  const low = list.filter((x) => x.lat < 50);
  const map = low.length
    ? await snowMap(low, top.total, c.t.disp).catch(() => null)
    : null;
  if (map) c.frame(map, 760);
  c.tiles([
    { k: "Cities with snow", v: `${list.length} of 30` },
    { k: "6 inches or more", v: String(feet), color: ICE },
    {
      k: "Runner-up",
      v: list[1] ? `${list[1].total.toFixed(1)}″` : "–",
      sub: list[1]?.city,
    },
  ]);
  c.panel(
    "The ranking",
    null,
    () => {
      const g = c.g;
      list.slice(0, 12).forEach((x, i) => {
        const y = c.y;
        c.font(800, 20, true);
        g.fillStyle = c.t.muted;
        g.fillText(String(i + 1), c.x, y + 26);
        c.font(700, 22);
        g.fillStyle = c.t.text;
        g.fillText(x.city, c.x + 40, y + 26, 250);
        const x0 = c.x;
        const w0 = c.w;
        c.x = x0 + 300;
        c.w = w0 - 420;
        c.y = y + 13;
        c.meter(x.total / top.total, ICE);
        c.x = x0;
        c.w = w0;
        g.textAlign = "right";
        c.font(800, 27, true);
        g.fillStyle = ICE;
        g.fillText(`${x.total.toFixed(1)}″`, x0 + w0, y + 28);
        c.reset();
        c.y = y + 46;
      });
    },
    true,
  );
  return c.finish(
    "Source: Open-Meteo city snowfall forecasts. weather.sswx.space",
  );
}
