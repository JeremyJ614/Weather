import { S } from "@/features/share/card";
import { openStage, shareStyle } from "@/features/share/stage";
import { SW } from "@/features/share/studio";
import { poster } from "@/features/maps/nationalShare";

const H = 960;

/**
 * The Aurora Forecast poster (W5): the oval glowing over the globe on the page's own basemap,
 * the Kp now, tonight's peak and where the view line runs. Drawn when someone taps Share.
 */
export async function auroraCard(o: {
  /** The map as it stands on screen, for a phone that can't draw a second one. */
  shot: HTMLCanvasElement;
  oval: {
    url: string;
    coordinates: [
      [number, number],
      [number, number],
      [number, number],
      [number, number],
    ];
    lines: { c: string; w: number; runs: [number, number][][] }[];
  } | null;
  you: { lat: number; lon: number; label: string } | null;
  kp: number | null;
  band: { g: string; label: string; desc: string } | null;
  kpColor: string;
  peak: number;
  south: number | null;
  forecast: string | null;
  legend: [string, string][];
}) {
  const c = document.createElement("canvas");
  c.width = SW * S;
  c.height = H * S;
  const g = c.getContext("2d")!;
  try {
    if (!o.oval) throw new Error("no oval");
    const st = await openStage({
      style: shareStyle("aurora-center", false) ?? "night-lights",
      w: SW,
      h: H,
      scale: S,
      camera: { center: [-98, 53], zoom: 2.7, pitch: 30 },
      globe: true,
    });
    try {
      st.map.addSource("oval", {
        type: "image",
        url: o.oval.url,
        coordinates: o.oval.coordinates,
      });
      st.map.addLayer({
        id: "oval",
        type: "raster",
        source: "oval",
        paint: { "raster-opacity": 0.92, "raster-fade-duration": 0 },
      });
      o.oval.lines.forEach((l, i) => {
        st.map.addSource(`line${i}`, {
          type: "geojson",
          data: {
            type: "Feature",
            properties: {},
            geometry: { type: "MultiLineString", coordinates: l.runs },
          },
        });
        for (const [k, w, blur, a] of [
          ["glow", l.w * 5, 8, 0.4],
          ["line", l.w, 0, 1],
        ] as const)
          st.map.addLayer({
            id: `line${i}-${k}`,
            type: "line",
            source: `line${i}`,
            paint: {
              "line-color": l.c,
              "line-width": w,
              "line-blur": blur,
              "line-opacity": a,
            },
          });
      });
      await st.settle();
      g.scale(S, S);
      await st.draw(g, 0, 0);
      if (o.you) {
        const [x, y] = st.at(o.you.lon, o.you.lat);
        g.fillStyle = "#fff";
        g.shadowColor = "#fff";
        g.shadowBlur = 18;
        g.beginPath();
        g.arc(x, y, 8, 0, Math.PI * 2);
        g.fill();
        g.shadowBlur = 0;
      }
    } finally {
      st.close();
    }
  } catch {
    // Cover the frame with the live map's own picture.
    const k = Math.max(c.width / o.shot.width, c.height / o.shot.height);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(
      o.shot,
      (c.width - o.shot.width * k) / 2,
      (c.height - o.shot.height * k) / 2,
      o.shot.width * k,
      o.shot.height * k,
    );
  }
  return poster({
    page: "Aurora Forecast",
    sub: o.forecast
      ? `The northern lights oval for ${o.forecast}`
      : "The northern lights oval",
    story:
      o.kp != null && o.band
        ? {
            color: o.kpColor,
            dial: {
              frac: o.kp / 9,
              big: o.kp.toFixed(1),
              small: "Kp now",
              kicker: "Geomagnetic activity",
            },
            name:
              o.band.g === "G0" ? o.band.label : `${o.band.g} ${o.band.label}`,
            body: o.band.desc,
          }
        : undefined,
    legend: o.legend.map(([label, color]) => ({ label, color })),
    map: c,
    maxH: 900,
    tiles: [
      ...(o.peak
        ? [
            {
              k: "Forecast peak",
              v: `Kp ${o.peak.toFixed(1)}`,
              sub: "next 15 hours",
            },
          ]
        : []),
      ...(o.south != null
        ? [
            {
              k: "View line reaches",
              v: `${Math.round(o.south)}°N`,
              sub: "farthest south",
            },
          ]
        : []),
      ...(o.you && o.south != null
        ? [
            {
              k: "Your spot",
              v:
                o.you.lat >= o.south
                  ? "In view"
                  : `${Math.round((o.south - o.you.lat) * 69)} mi south`,
              sub: o.you.label,
            },
          ]
        : []),
    ],
    panels: [
      {
        label: "How to read the map",
        text: "Color is NOAA's OVATION chance of aurora directly overhead. North of the view line, a strong display can be seen low on the northern horizon; the farther north, the higher it climbs.",
      },
      {
        label: "Seeing it",
        bullets: [
          "Get away from town lights and face north once it's fully dark.",
          "Give your eyes 20 minutes; a phone camera on night mode catches what eyes miss.",
          "Kp is the planet-wide average; the oval is the 30-minute forecast that counts.",
        ],
      },
    ],
    source:
      "NOAA Space Weather Prediction Center, OVATION Prime 30-minute forecast and planetary Kp",
  });
}
