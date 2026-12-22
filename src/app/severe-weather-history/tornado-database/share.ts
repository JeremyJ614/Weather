/**
 * Tornado Database county card (owner's Weather list #42, item 2): the county outline lit in
 * the accent with every tornado path in its rating color, the record in three tiles, and the
 * source. Drawn on the phone when someone taps Share.
 */
import { S, card } from "@/features/share/card";
import { openStage, shareStyle } from "@/features/share/stage";

export type CountyCard = {
  name: string;
  st: string;
  stateName: string;
  n: number;
  top: { r: string; m: number; day: string } | null;
  last: { r: string; m: number; day: string } | null;
  outline: number[][];
  box: number[];
  /** [start lon, start lat, end lon, end lat, rating] */
  /** Each path's parts as flat lon,lat points, with its rating. */
  tracks: { m: number; p: number[][] }[];
  /** Rating (-1 to 5) to color, from the admin's color settings. */
  colors: Record<string, string>;
  through: string;
};

/** The county lit in the accent on the page's basemap, every path in its rating's color. */
async function countyMap(d: CountyCard, accent: string, W = 968, H = 700) {
  const cv = document.createElement("canvas");
  cv.width = W * S;
  cv.height = H * S;
  const g = cv.getContext("2d")!;
  g.scale(S, S);
  g.fillStyle = "#0a0e1a";
  g.fillRect(0, 0, W, H);
  // Without a basemap: framed with room around it, true to scale at its latitude.
  const [x0, y0, x1, y1] = d.box;
  const k = Math.cos((((y0 + y1) / 2) * Math.PI) / 180);
  const sc = Math.min(
    (W - 120) / ((x1 - x0) * k || 1),
    (H - 120) / (y1 - y0 || 1),
  );
  let at = (lon: number, lat: number): [number, number] => [
    W / 2 + (lon - (x0 + x1) / 2) * k * sc,
    H / 2 - (lat - (y0 + y1) / 2) * sc,
  ];
  const style = shareStyle("severe-weather-history");
  const st = style
    ? await openStage({
        style,
        w: W,
        h: H,
        scale: S,
        bounds: d.box as [number, number, number, number],
        padding: 60,
      }).catch(() => null)
    : null;
  if (st)
    try {
      await st.settle();
      await st.draw(g, 0, 0);
      at = st.at;
    } catch {
      /* the plain ground */
    }
  const ring = () => {
    g.beginPath();
    for (const r of d.outline)
      for (let i = 0; i < r.length; i += 2) {
        const [px, py] = at(r[i], r[i + 1]);
        if (i) g.lineTo(px, py);
        else g.moveTo(px, py);
      }
    g.closePath();
  };
  // Everything outside the county steps back, so the eye lands on it.
  g.save();
  ring();
  g.rect(W, 0, -W, H);
  g.fillStyle = "rgba(4,6,12,0.42)";
  g.fill("evenodd");
  g.restore();
  for (const { m, p: parts } of [...d.tracks].sort((p, q) => p.m - q.m)) {
    const col = d.colors[String(m)] ?? "#9aa0b8";
    const w = 3 + Math.max(0, m) * 1.6;
    const [ax, ay] = at(parts[0][0], parts[0][1]);
    g.lineCap = "round";
    g.lineJoin = "round";
    g.beginPath();
    for (const p of parts)
      for (let i = 0; i + 1 < p.length; i += 2) {
        const [px, py] = at(p[i], p[i + 1]);
        if (i) g.lineTo(px === ax && py === ay ? px + 0.1 : px, py);
        else g.moveTo(px, py);
      }
    // A dark casing first, so a path reads on any basemap.
    g.strokeStyle = "rgba(4,6,12,0.7)";
    g.lineWidth = w + 3;
    g.stroke();
    g.strokeStyle = col;
    g.shadowColor = col;
    g.shadowBlur = 14;
    g.lineWidth = w;
    g.stroke();
    g.shadowBlur = 0;
    g.fillStyle = col;
    g.beginPath();
    g.arc(ax, ay, w * 0.8, 0, Math.PI * 2);
    g.fill();
  }
  ring();
  g.strokeStyle = accent;
  g.lineWidth = 3;
  g.shadowColor = accent;
  g.shadowBlur = 18;
  g.stroke();
  g.shadowBlur = 0;
  st?.close();
  return cv;
}

export async function makeCountyCard(
  d: CountyCard,
  /** Only the map and its key (W18). */
  plain = false,
): Promise<Blob> {
  const c = await card(
    "Tornado Database",
    `${d.name}, ${d.stateName} · since 1950`,
    undefined,
    plain && [
      `Tornado paths in ${d.name}, ${d.st}`,
      `${d.n.toLocaleString("en-US")} on record, 1950 to ${d.through}`,
    ],
  );
  const color = d.top ? d.colors[String(d.top.m)] : undefined;
  c.hero({
    frac: d.top ? Math.max(0, d.top.m) / 5 : 0,
    color: color ?? c.t.accent,
    big: d.top?.r ?? "None",
    small: "strongest",
    kicker: `${d.name}, ${d.st}`,
    name: `${d.n.toLocaleString("en-US")} tornado${d.n === 1 ? "" : "es"}`,
    body: d.top
      ? `The strongest on record was rated ${d.top.r} on ${d.top.day}.${d.last ? ` The most recent was ${d.last.r} on ${d.last.day}.` : ""}`
      : "No tornado is on record here.",
  });
  c.frame(
    await (plain
      ? countyMap(d, c.t.accent, 1080, 860)
      : countyMap(d, c.t.accent)),
    760,
  );
  const rated = [5, 4, 3, 2, 1, 0, -1]
    .map((m) => ({ m, n: d.tracks.filter((t) => t.m === m).length }))
    .filter((x) => x.n);
  const label = (m: number) => (m < 0 ? "Unrated" : `EF${m}`);
  c.legend(
    rated.map(({ m, n }) => [
      plain ? `${label(m)} · ${n}` : label(m),
      d.colors[String(m)] ?? "#9aa0b8",
    ]),
  );
  c.tiles([
    { k: "On record", v: d.n.toLocaleString("en-US"), sub: "since 1950" },
    { k: "Strongest", v: d.top?.r ?? "None", sub: d.top?.day, color },
    {
      k: "Most recent",
      v: d.last ? d.last.day.slice(-4) : "Never",
      sub: d.last ? `${d.last.r}, ${d.last.day.replace(/, \d{4}$/, "")}` : "",
    },
  ]);
  if (rated.length)
    c.panel("By rating", null, () => {
      const most = Math.max(...rated.map((x) => x.n));
      const g = c.g;
      for (const { m, n } of rated) {
        const y = c.y;
        const x0 = c.x;
        const w0 = c.w;
        c.font(700, 21);
        g.fillStyle = c.t.text;
        g.fillText(label(m), x0, y + 24);
        c.x = x0 + 120;
        c.w = w0 - 210;
        c.y = y + 11;
        c.meter(n / most, d.colors[String(m)] ?? "#9aa0b8");
        c.x = x0;
        c.w = w0;
        g.textAlign = "right";
        c.font(800, 24, true);
        g.fillStyle = c.t.text;
        g.fillText(String(n), x0 + w0, y + 26);
        c.reset();
        c.y = y + 42;
      }
    });
  return c.finish(
    `Source: NOAA tornado record and NWS damage surveys, 1950 to ${d.through}. weather.sswx.space/severe-weather-history`,
  );
}
