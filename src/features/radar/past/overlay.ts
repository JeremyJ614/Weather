import type { Box, Kind, Rep } from "@/lib/radar/past";

/**
 * A storm day's warnings and reports over the replayed radar. Everything of the day goes to the
 * map once; as time moves only the filters change, a few times a second and only when something
 * appeared or ended.
 */
type M = {
  addSource: (id: string, src: object) => void;
  getSource: (id: string) => { setData?: (d: object) => void } | undefined;
  removeSource: (id: string) => void;
  addLayer: (l: object) => void;
  getLayer: (id: string) => unknown;
  removeLayer: (id: string) => void;
  setFilter: (id: string, f: unknown) => void;
  setLayoutProperty: (id: string, k: string, v: unknown) => void;
};
const BOX = "past-box";
const REP = "past-rep";
const BOXES = [BOX, "past-box-case", "past-box-line"];
const DOTS = ["past-rep-old", "past-rep-new"];
/** Minutes a report stays bright. */
const FRESH = 12;
const many = (features: object[]) => ({ type: "FeatureCollection", features });
const none = ["==", ["get", "a"], -1];

export class Overlay {
  private reps: Rep[] = [];
  private boxes: Box[] = [];
  private day = 0;
  private sig = "";
  private at = 0;
  private due: ReturnType<typeof setTimeout> | null = null;
  private t = 0;

  constructor(
    private m: M,
    private warn: (event: string) => string,
    private report: Record<Kind, string>,
  ) {
    m.addSource(BOX, { type: "geojson", data: many([]) });
    m.addSource(REP, { type: "geojson", data: many([]) });
    const color = ["get", "c"];
    const layers = [
      {
        id: BOX,
        type: "fill",
        source: BOX,
        filter: none,
        paint: {
          "fill-color": color,
          "fill-opacity": ["match", ["get", "r"], 2, 0.2, 1, 0.14, 0.07],
        },
      },
      {
        id: "past-box-case",
        type: "line",
        source: BOX,
        filter: none,
        layout: { "line-join": "round" },
        paint: {
          "line-color": "#05060c",
          "line-width": 5,
          "line-opacity": 0.8,
        },
      },
      {
        id: "past-box-line",
        type: "line",
        source: BOX,
        filter: none,
        layout: { "line-join": "round" },
        paint: {
          "line-color": color,
          "line-width": ["match", ["get", "r"], 2, 4, 1, 3.2, 2.2],
        },
      },
      {
        id: "past-rep-old",
        type: "circle",
        source: REP,
        filter: none,
        paint: {
          "circle-color": color,
          "circle-radius": 3,
          "circle-opacity": 0.6,
          "circle-stroke-color": "#05060c",
          "circle-stroke-width": 1,
          "circle-stroke-opacity": 0.7,
        },
      },
      {
        id: "past-rep-new",
        type: "circle",
        source: REP,
        filter: none,
        paint: {
          "circle-color": color,
          "circle-radius": ["match", ["get", "k"], "tornado", 7, 5],
          "circle-stroke-color": "#fff",
          "circle-stroke-width": 2,
        },
      },
    ];
    for (const l of layers) m.addLayer(l);
  }

  /** Another day. */
  fill(day: number, reps: Rep[], boxes: Box[]) {
    Object.assign(this, { day, reps, boxes, sig: "" });
    const min = (t: number) => Math.round((t - day) / 60_000);
    this.m.getSource(REP)?.setData?.(
      many(
        reps.map((r) => ({
          type: "Feature",
          properties: { a: min(r.t), k: r.kind, c: this.report[r.kind] },
          geometry: { type: "Point", coordinates: [r.lon, r.lat] },
        })),
      ),
    );
    this.m.getSource(BOX)?.setData?.(
      many(
        boxes.map((b) => ({
          type: "Feature",
          properties: {
            a: min(b.from),
            b: min(b.to),
            r: b.rank,
            c: this.warn(b.event),
          },
          geometry: { type: "Polygon", coordinates: b.rings },
        })),
      ),
    );
    this.draw();
  }
  /** The playhead is here. */
  tell(t: number) {
    this.t = t;
    this.due ??= setTimeout(
      () => {
        this.due = null;
        this.draw();
      },
      Math.max(0, 320 - (performance.now() - this.at)),
    );
  }
  show(what: { boxes: boolean; dots: boolean }) {
    const set = (ids: string[], on: boolean) => {
      for (const id of ids)
        if (this.m.getLayer(id))
          this.m.setLayoutProperty(id, "visibility", on ? "visible" : "none");
    };
    set(BOXES, what.boxes);
    set(DOTS, what.dots);
  }
  private draw() {
    this.at = performance.now();
    const { t, day, m } = this;
    const now = Math.round((t - day) / 60_000);
    // Only when something appeared, faded or ended.
    const seen = this.reps.filter((r) => r.t <= t).length;
    const old = this.reps.filter((r) => r.t <= t - FRESH * 60_000).length;
    const up = this.boxes
      .map((b, i) => (b.from <= t && b.to > t ? i : -1))
      .filter((i) => i >= 0)
      .join();
    const sig = `${seen}|${old}|${up}`;
    if (sig === this.sig || !m.getLayer(BOX)) return;
    this.sig = sig;
    const age = ["get", "a"];
    m.setFilter("past-rep-old", ["<=", age, now - FRESH]);
    m.setFilter("past-rep-new", [
      "all",
      ["<=", age, now],
      [">", age, now - FRESH],
    ]);
    for (const id of BOXES)
      m.setFilter(id, ["all", ["<=", age, now], [">", ["get", "b"], now]]);
  }
  remove() {
    if (this.due) clearTimeout(this.due);
    try {
      for (const id of [...DOTS, ...BOXES])
        if (this.m.getLayer(id)) this.m.removeLayer(id);
      for (const id of [REP, BOX])
        if (this.m.getSource(id)) this.m.removeSource(id);
    } catch {
      /* the map is already gone */
    }
  }
}
