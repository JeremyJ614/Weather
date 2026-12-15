/**
 * Peel the cone (W5-7): the cone fades back and every model's newest track
 * draws itself on from the storm outward, the official forecast last and bold.
 * Each track is its own line with line metrics, so the draw is a gradient stop
 * moved along `line-progress` (one paint update per track per frame).
 */
import type { Map as MaplibreMap } from "maplibre-gl";
import { ROSTER } from "@/lib/tropical/atcf";
import { pick, type Colors } from "@/lib/colors/pick";

type Track = {
  tech: string;
  points: { tau: number; lat: number; lon: number; kt: number }[];
};

const CLEAR = "rgba(0,0,0,0)";
const grad = (color: string, p: number) =>
  p <= 0
    ? ["step", ["line-progress"], CLEAR, 0, CLEAR]
    : p >= 1
      ? ["step", ["line-progress"], color, 1, color]
      : [
          "interpolate",
          ["linear"],
          ["line-progress"],
          0,
          color,
          Math.max(0, p - 0.02),
          color,
          p,
          CLEAR,
        ];

export class ConePeel {
  private ids: { id: string; color: string; delay: number }[] = [];
  private raf = 0;
  constructor(
    private map: MaplibreMap,
    private colors: Colors,
  ) {}

  /** Draw the tracks on and fade the cone. Returns the models shown. */
  open(tracks: Track[], reduce: boolean) {
    this.clear();
    const order = [...tracks].sort(
      (a, b) => Number(a.tech === "OFCL") - Number(b.tech === "OFCL"),
    );
    order.forEach((t, i) => {
      const m = ROSTER.find((r) => r.tech === t.tech);
      if (!m || t.points.length < 2) return;
      const id = `peel-${t.tech}`;
      const color = pick(this.colors, `model:${t.tech}`, m.color);
      const official = t.tech === "OFCL";
      this.map.addSource(id, {
        type: "geojson",
        lineMetrics: true,
        data: {
          type: "Feature",
          properties: {},
          geometry: {
            type: "LineString",
            coordinates: t.points.map((p) => [p.lon, p.lat]),
          },
        },
      });
      this.map.addLayer({
        id,
        type: "line",
        source: id,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-width": official ? 4.5 : 2.2,
          "line-opacity": official ? 1 : 0.85,
          "line-blur": official ? 0.4 : 0,
          "line-gradient": grad(color, reduce ? 1 : 0) as never,
        },
      });
      this.ids.push({ id, color, delay: i * 120 });
    });
    this.cone(0.03);
    if (reduce) return order.length;
    const t0 = performance.now();
    const dur = 1300;
    const step = (now: number) => {
      let live = false;
      for (const x of this.ids) {
        const p = Math.min(1, Math.max(0, (now - t0 - x.delay) / dur));
        const e = 1 - Math.pow(1 - p, 3);
        if (p < 1) live = true;
        if (this.map.getLayer(x.id))
          this.map.setPaintProperty(
            x.id,
            "line-gradient",
            grad(x.color, e) as never,
          );
      }
      if (live) this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
    return order.length;
  }

  close() {
    this.clear();
    this.cone(0.12);
  }

  private cone(opacity: number) {
    if (!this.map.getLayer("cones-fill")) return;
    this.map.setPaintProperty("cones-fill", "fill-opacity-transition", {
      duration: 900,
      delay: 0,
    });
    this.map.setPaintProperty("cones-fill", "fill-opacity", opacity);
    this.map.setPaintProperty(
      "cones-line",
      "line-opacity",
      opacity > 0.05 ? 0.7 : 0.25,
    );
  }

  private clear() {
    cancelAnimationFrame(this.raf);
    for (const { id } of this.ids) {
      if (this.map.getLayer(id)) this.map.removeLayer(id);
      if (this.map.getSource(id)) this.map.removeSource(id);
    }
    this.ids = [];
  }
}
