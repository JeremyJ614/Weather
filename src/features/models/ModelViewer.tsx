"use client";

import { Down } from "@/features/down/Down";
import { Wait } from "@/components/ui/Wait";
import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import type { ImageSource, Map as MaplibreMap } from "maplibre-gl";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { WeatherMap, type ReadyMap } from "@/features/map/WeatherMap";
import { MODEL_CITIES } from "@/lib/models/cities";
import type { Recipe } from "@/lib/models/core";
import { canDraw, drawFrame, onPhone, reportFrameFailure } from "./frames";
import {
  fetchRun,
  fileFor,
  hourTag,
  hoursFor,
  kindRamps,
  type RunFiles,
  type RunFrom,
} from "./runs";
import { olderRun } from "@/lib/models/cycles";
import { frameWidth } from "@/lib/models/tpl";
import { FieldPicker } from "./FieldPicker";
import s from "./Models.module.css";
import { inColors } from "@/lib/colors/cv";
import { useDesign } from "@/features/designs/Designs";
import { Lens } from "@/features/lens/Lens";
import { MapKey } from "@/features/lens/MapKey";
import { Touch } from "@/features/lens/probe";
import { useModelProbe } from "./useModelProbe";

type P = Recipe & {
  label: string;
  group: string;
  unit: string;
  full: boolean;
  colors: string[];
  /** The ensemble's product file (chances, mean…). */
  file?: string;
  /** Hours the field exists at, where fewer than the run's. */
  hours?: number[];
  late?: boolean;
  /** Also there every 15 minutes. */
  fine?: boolean;
};
type Run = RunFiles & {
  label: string;
  res: string;
  /** Whose model it is, and the credit its license asks for. */
  by: string;
  credit?: string;
  cycles: string[];
  /** b: the view; f: the box frames are painted over (wider for the global GFS). */
  regions: { id: string; label: string; b: number[]; f?: number[] }[];
  params: P[];
};
const SPEED = { Slow: 1100, Normal: 650, Fast: 330 } as const;

const cycleDate = (c: string) =>
  new Date(
    Date.UTC(+c.slice(0, 4), +c.slice(4, 6) - 1, +c.slice(6, 8), +c.slice(8)),
  );
const cycleLabel = (c: string) =>
  `${c.slice(8)}Z ${cycleDate(c).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}`;
const validAt = (c: string, fh: number) =>
  new Date(cycleDate(c).getTime() + fh * 3600_000);
const validLabel = (c: string, fh: number) =>
  validAt(c, fh).toLocaleString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
const MotionShare = dynamic(() => import("@/features/share/MotionShare"), {
  ssr: false,
});
const MapShare = dynamic(() => import("@/features/share/MapShare"), {
  ssr: false,
});
/** The outline casing: the model frames are slipped in under it, so the lines stay on top. */
const UNDER = "us-lines-case";
/** This device's own store of drawn frames; runs over three days old are cleared once a visit. */
let opened: Promise<Cache | null> | null = null;
function frameCache() {
  opened ??= (async () => {
    if (typeof caches === "undefined") return null;
    const c = await caches.open("sswx-model-frames-v1");
    void c.keys().then((ks) => {
      const old = Date.now() - 3 * 86_400_000;
      for (const k of ks) {
        const m = /cycle%3D(\d{4})(\d{2})(\d{2})(\d{2})/.exec(k.url);
        if (!m || Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4]) < old)
          void c.delete(k);
      }
    });
    return c;
  })().catch(() => null);
  return opened;
}

const valuesId = (u: string) => u.replace(/&region=[^&]*/, "");
/** The visitor asked their phone to save data. */
const saving = () =>
  !!(navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
const corners = (b: number[]) =>
  [
    [b[0], b[3]],
    [b[2], b[3]],
    [b[2], b[1]],
    [b[0], b[1]],
  ] as [[number, number], [number, number], [number, number], [number, number]];

/** The city labels for one frame: the value over the name, or the name alone where none. */
const cityLabels = (v: (number | null)[] | null) => ({
  type: "FeatureCollection" as const,
  features: MODEL_CITIES.map(([name, lat, lon, tier], k) => ({
    type: "Feature" as const,
    properties: {
      name,
      tier,
      ...(v && v[k] !== null ? { v: String(v[k]) } : {}),
    },
    geometry: { type: "Point" as const, coordinates: [lon, lat] },
  })),
});

/**
 * VIP's Model Runs, on our own map: pick a model, a run, a field and a region; the frames
 * are rendered from NOAA's GRIB2 on demand (/api/models/map) and play as a loop. Frames
 * preload from the playhead onward, and playback waits for a frame rather than skipping it.
 */
export function ModelViewer({
  model,
}: {
  model: "hrrr" | "rrfs" | "gfs" | "ecmwf" | "refs";
}) {
  const [run, setRun] = useState<Run | "error" | null>(null);
  // How sure the run list is (live, guessed by the clock, or a saved copy), when to ask again,
  // when to redraw frames that failed, and the run we stepped back from if the newest had none.
  const [from, setFrom] = useState<RunFrom>("live");
  const [retry, setRetry] = useState(0);
  const [again, setAgain] = useState(0);
  const [stepped, setStepped] = useState<string | null>(null);
  const picked = useRef(false);
  const have = useRef(false);
  const [cycle, setCycle] = useState("");
  const [key, setKey] = useState("");
  const [region, setRegion] = useState("conus");
  const [i, setI] = useState(0);
  const [quarter, setQuarter] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<keyof typeof SPEED>("Normal");
  const [loaded, setLoaded] = useState<Record<string, "ok" | "err">>({});
  const map = useRef<MaplibreMap | null>(null);
  const [ready, setReady] = useState(false);
  const sharing = useDesign("map-share");
  // While a share films the map, the run on it stays put.
  const filming = useRef(false);
  /** The zoomed redraw under way (settles once it's on the map), for a share to wait on. */
  const crisp = useRef<Promise<void>>(Promise.resolve());
  // City values per frame: they come with the frame, and are the same in every region.
  const values = useRef(new Map<string, (number | null)[]>());

  useEffect(() => {
    let live = true;
    const ctl = new AbortController();
    fetchRun<Run>(model, ctl.signal, ({ run: d, from: f }) => {
      // The live answer is slow: show the saved copy meanwhile (only if nothing is showing).
      if (!live || have.current) return;
      have.current = true;
      setRun(d);
      setFrom(f);
      setCycle(d.cycles[0]);
      setKey(d.params[0].key);
    })
      .then(({ run: d, from: f }) => {
        if (!live) return;
        have.current = true;
        setRun(d);
        setFrom(f);
        // A refresh keeps what the viewer picked; otherwise the newest run.
        setCycle((c) =>
          picked.current && d.cycles.includes(c) ? c : d.cycles[0],
        );
        setKey((k) =>
          d.params.some((x) => x.key === k) ? k : d.params[0].key,
        );
      })
      .catch(() => live && setRun((old) => (old ? old : "error")));
    return () => {
      live = false;
      ctl.abort();
    };
  }, [model, retry]);
  // Keep asking: every 20 s with nothing to show, every 45 s on a saved or guessed list, and
  // every ten minutes on a live one so a new run turns up without a reload.
  useEffect(() => {
    const wait = run === "error" ? 20000 : from === "live" ? 600000 : 45000;
    const t = setInterval(() => {
      if (!filming.current) setRetry((n) => n + 1);
    }, wait);
    return () => clearInterval(t);
  }, [run, from, retry]);

  const r = run && run !== "error" ? run : null;
  const p = r?.params.find((x) => x.key === key) ?? r?.params[0];
  const reg = r?.regions.find((x) => x.id === region) ?? r?.regions[0];
  // The field's own hours where it has fewer (multi-hour REFS totals), else the run's; or every
  // 15 minutes of the first 18 hours, where the model publishes them and the viewer asks.
  const steps = !!(r?.fine && p?.fine);
  const hours = useMemo(
    () => (r && p && cycle ? hoursFor(r, cycle, p, quarter) : []),
    [p, r, cycle, quarter],
  );
  /** Changes the steps and stays at the same time (or the nearest one there is). */
  const stepBy = (q: boolean) => {
    if (!r || !p) return;
    const now = hours[Math.min(i, hours.length - 1)] ?? 0;
    const next = hoursFor(r, cycle, p, q);
    let k = 0;
    next.forEach((h, n) => {
      if (Math.abs(h - now) < Math.abs(next[k] - now)) k = n;
    });
    setPlaying(false);
    setQuarter(q);
    setI(k);
  };
  const urls = useMemo(
    () =>
      r && p && cycle
        ? hours.map(
            (fh) =>
              `/api/models/map?model=${model}&cycle=${cycle}&fh=${fh}&p=${p.key}&region=${region}`,
          )
        : [],
    [r, p, hours, cycle, region, model],
  );

  // Frames are drawn on this device from NOAA's own files (frame.worker.ts), so they cost the
  // server nothing (owner, 2026-11-02, after Vercel paused the project for going over its free
  // usage; the RRFS Ensemble too since upgrade 5.2). A frame is kept as an in-memory copy (keyed
  // by its URL) with its city values. The frame on screen is first in line, then the next three;
  // the whole run while the loop plays.
  const direct = !!r?.tpl && canDraw();
  const blobs = useRef(new Map<string, string>());
  // The inspector lens and the live key (7.4).
  const lensed = useDesign("radar-lens") !== "off";
  const keyed = useDesign("map-key") !== "classic";
  const [touch] = useState(() => new Touch());
  const times = useMemo(
    () => hours.map((h) => (cycle ? validAt(cycle, h).getTime() : 0)),
    [hours, cycle],
  );
  const { look, probe } = useModelProbe({
    map,
    ready: ready && (lensed || keyed),
    p,
    box: reg?.f ?? reg?.b,
    times,
    urls,
    at: Math.min(i, Math.max(0, urls.length - 1)),
    playing,
    drawn: urls.filter((u) => loaded[u] === "ok").length,
    here: loaded[urls[Math.min(i, Math.max(0, urls.length - 1))]] === "ok",
    blobs,
    file: (k) => ({
      ...fileFor(r!, cycle, p!, hours[k]),
      fh: hours[k],
      recipe: p!,
    }),
  });
  const at = useRef(0);
  const looping = useRef(false);
  const kick = useRef(() => {});
  useEffect(() => {
    if (!urls.length || !r || !p || !reg) return;
    let live = true;
    const store = blobs.current;
    const started = new Set<string>();
    const made = new Map<string, string>();
    let busy = 0;
    const box = reg.f ?? reg.b;
    // A phone's screen is about 1,300 dots across, so its frames are drawn for that: a third
    // less to unpack, paint and hold for every hour (zoomed in, the view is redrawn anyway).
    const phone = onPhone();
    const width = Math.min(
      frameWidth(model, reg.id === "conus"),
      phone ? 1700 : Infinity,
    );
    // The server is the second way: if reading NOAA's AWS files from this device fails twice,
    // it reads them (or NOAA's own servers) for this one frame, so a bad AWS minute or a blocked
    // network never leaves the map empty.
    type Out = { blob: Blob; cities: (number | null)[] | null };
    const fromServer = async (
      u: string,
      fb = false,
      quiet = false,
    ): Promise<Out> => {
      let last: unknown;
      for (let k = 0; k < 2; k++) {
        try {
          const res = await fetch(inColors(fb ? `${u}&fb=1` : u), {
            signal: AbortSignal.timeout(30000),
          });
          if (!res.ok) throw new Error(String(res.status));
          const v = res.headers.get("X-City-Values");
          return {
            blob: await res.blob(),
            cities:
              v === null
                ? null
                : v.split(",").map((x) => (x === "" ? null : Number(x))),
          };
        } catch (e) {
          last = e;
          await new Promise((ok) => setTimeout(ok, 1200));
        }
      }
      // Every way failed: now it is an error worth reporting (once per visit).
      if (!quiet) reportFrameFailure(last);
      throw last;
    };
    // The device draws the frame; if it hasn't finished in 20 s (a stuck worker, a
    // slow phone or link, NOAA's files out of reach) the server draws it too and whichever
    // arrives first is used, so no frame waits forever on a device that went quiet. Only when
    // both fail is it an error.
    const fromDevice = (u: string) =>
      new Promise<Out>((ok, no) => {
        const fh = hours[urls.indexOf(u)];
        const job = {
          ...fileFor(r, cycle, p, fh),
          fh,
          recipe: p,
          colors: p.colors,
          box,
          width,
          cities: true,
        };
        let done = false;
        let asked = false;
        let deviceErr: unknown;
        let serverErr: unknown;
        let deviceFailed = false;
        let serverFailed = false;
        const finish = (v: Out) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          ok(v);
        };
        const fail = () => {
          if (done || !deviceFailed || !serverFailed) return;
          done = true;
          clearTimeout(timer);
          reportFrameFailure(serverErr ?? deviceErr);
          no(serverErr ?? deviceErr);
        };
        const ask = () => {
          if (asked || done) return;
          asked = true;
          fromServer(u, true, true).then(finish, (e) => {
            serverErr = e;
            serverFailed = true;
            fail();
          });
        };
        // The frame on screen gets the server's help sooner than the ones ahead of it.
        // Server drawing is the heaviest work Vercel does, so it only steps in for a frame the
        // device is clearly stuck on (free limits, owner 2026-12-17).
        const timer = setTimeout(
          ask,
          urls.indexOf(u) === at.current ? 20000 : 45000,
        );
        const attempt = async () => {
          try {
            const d = await drawFrame(job, true);
            return { blob: d.png, cities: d.cities };
          } catch {
            await new Promise((go) => setTimeout(go, 1500));
            const d = await drawFrame(job, true);
            return { blob: d.png, cities: d.cities };
          }
        };
        attempt().then(finish, (e) => {
          deviceErr = e;
          deviceFailed = true;
          ask();
          fail();
        });
      });
    // A device that can't draw (no worker, or one that stalled here) has the server draw
    // the frames (`fb=1`), instead of a map that never fills.
    // Frames already drawn on this device (any earlier visit) come straight from its own
    // cache: a run's frames never change, so the second look at a run is instant.
    let colorKey = 0;
    for (const ch of p.colors.join())
      colorKey = (colorKey * 31 + ch.charCodeAt(0)) | 0;
    const ck = (u: string) =>
      `${location.origin}/__frames/${encodeURIComponent(u)}&c=${colorKey}`;
    const fromCache = async (u: string): Promise<Out | null> => {
      try {
        const hit = await (await frameCache())?.match(ck(u));
        if (!hit) return null;
        const v = hit.headers.get("X-City-Values");
        return {
          blob: await hit.blob(),
          cities:
            v === null
              ? null
              : v.split(",").map((x) => (x === "" ? null : Number(x))),
        };
      } catch {
        return null;
      }
    };
    const keep = (u: string, o: Out) => {
      void frameCache()
        .then((c) =>
          c?.put(
            ck(u),
            new Response(o.blob, {
              headers: o.cities
                ? { "X-City-Values": o.cities.map((x) => x ?? "").join(",") }
                : {},
            }),
          ),
        )
        .catch(() => undefined);
    };
    const fetchFrame = async (u: string) => {
      const hit = await fromCache(u);
      if (hit) return hit;
      const o = await (direct ? fromDevice(u) : fromServer(u, true));
      keep(u, o);
      return o;
    };
    const load = (u: string) => {
      started.add(u);
      busy++;
      fetchFrame(u)
        .then(({ blob, cities }) => {
          if (!live) return;
          const local = URL.createObjectURL(blob);
          made.set(u, local);
          store.set(u, local);
          if (cities) values.current.set(valuesId(u), cities);
          setLoaded((m) => ({ ...m, [u]: "ok" }));
        })
        .catch(() => live && setLoaded((m) => ({ ...m, [u]: "err" })))
        .finally(() => {
          busy--;
          if (live) pump();
        });
    };
    const pump = () => {
      const n = urls.length;
      const here = Math.min(at.current, n - 1);
      if (!started.has(urls[here])) load(urls[here]);
      // Paused: the next three hours are already coming, so scrubbing feels instant (owner's
      // pick, upgrade 5.2). Playing: the whole run, or just ahead of the playhead for server
      // frames and fields built from several records. Data saver: only what's on screen.
      const heavy = !direct || (p.extra?.length ?? 0) >= 3;
      // A long run (the RRFS and the Euro have 85 steps) is fetched as the playhead gets there.
      const reach = saving()
        ? looping.current
          ? 2
          : 1
        : looping.current && !heavy
          ? Math.min(n, n > 30 ? 14 : n)
          : Math.min(n, 4);
      const most = phone ? 2 : direct ? 4 : 3;
      for (let k = 1; k < reach && busy < most; k++) {
        const u = urls[(here + k) % n];
        if (!started.has(u)) load(u);
      }
    };
    kick.current = pump;
    pump();
    return () => {
      live = false;
      kick.current = () => {};
      // The map keeps showing the last frame until the next set's first frame replaces it,
      // so the old copies are let go a little later.
      setTimeout(() => {
        for (const [u, local] of made) {
          if (store.get(u) === local) store.delete(u);
          URL.revokeObjectURL(local);
        }
      }, 15000);
    };
    // `urls` stands for the model, run, field and region; `again` is "redraw what failed".
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urls, again]);
  useEffect(() => {
    at.current = i;
    looping.current = playing;
    kick.current();
  }, [i, playing]);

  const cur = urls[Math.min(i, urls.length - 1)];
  // The newest run's first hour failed both ways (NOAA lists it but a file isn't really there
  // yet, or the feed is mid-update): step back to the previous run instead of an empty map,
  // unless the viewer chose this run themselves.
  useEffect(() => {
    if (!r || picked.current || !urls.length || loaded[urls[0]] !== "err")
      return;
    const older = olderRun(r.cycles, cycle);
    if (!older) return;
    const t = setTimeout(() => {
      setStepped((x) => x ?? cycle);
      setCycle(older);
      setI(0);
    });
    return () => clearTimeout(t);
  }, [loaded, urls, r, cycle]);
  const redraw = () => {
    setLoaded((m) =>
      Object.fromEntries(Object.entries(m).filter(([, v]) => v !== "err")),
    );
    setAgain((n) => n + 1);
  };
  useEffect(() => {
    const m = map.current;
    if (!m || !ready || !cur || !reg || loaded[cur] !== "ok") return;
    const box = corners(reg.f ?? reg.b);
    const url = blobs.current.get(cur) ?? cur;
    const src = m.getSource("model") as ImageSource | undefined;
    if (src) src.updateImage({ url, coordinates: box });
    else {
      m.addSource("model", { type: "image", url, coordinates: box });
      m.addLayer(
        {
          id: "model",
          type: "raster",
          source: "model",
          paint: { "raster-opacity": 1, "raster-fade-duration": 0 },
        },
        UNDER,
      );
    }
  }, [cur, ready, reg, loaded]);

  // The current frame's city values (names alone until they arrive, never another hour's).
  useEffect(() => {
    const m = map.current;
    if (!m || !ready || !cur) return;
    const src = m.getSource("model-cities") as
      { setData: (d: unknown) => void } | undefined;
    src?.setData(cityLabels(values.current.get(valuesId(cur)) ?? null));
  }, [cur, ready, loaded]);

  // Paused and zoomed in (Fix list 2026-10-30 #8): the frame is redrawn just for the view,
  // snapped to half degrees, and laid over the loop's frame, so fields stay crisp up close.
  const [view, setView] = useState<number[] | null>(null);
  useEffect(() => {
    const m = map.current;
    if (!m || !ready || !reg) return;
    const look = () => {
      const b = m.getBounds();
      const w = b.getWest();
      const e = b.getEast();
      const span = (reg.b[2] - reg.b[0]) / (e - w);
      if (span < 1.8) return setView(null);
      const lo = (v: number) => Math.floor(v * 2) / 2;
      const hi = (v: number) => Math.ceil(v * 2) / 2;
      const box = [lo(w), lo(b.getSouth()), hi(e), hi(b.getNorth())];
      setView(box[2] - box[0] <= 25 && box[3] - box[1] <= 20 ? box : null);
    };
    m.on("moveend", look);
    return () => {
      m.off("moveend", look);
    };
  }, [ready, reg]);
  // Drawn on the device only: on the server a zoomed redraw would be another render.
  const detail = direct && !playing && view && cur ? cur : null;
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const src = m.getSource("model-detail") as ImageSource | undefined;
    if (!detail || !view || !r?.tpl || !p) {
      if (m.getLayer("model-detail"))
        m.setLayoutProperty("model-detail", "visibility", "none");
      return;
    }
    let live = true;
    let local = "";
    const fh = hours[urls.indexOf(detail)];
    crisp.current = drawFrame({
      ...fileFor(r, cycle, { ...p, coarse: false }, fh),
      fh,
      recipe: p,
      colors: p.colors,
      box: view,
      width: 1600,
      cities: false,
    })
      .then((d) => {
        if (!live) return;
        local = URL.createObjectURL(d.png);
        const url = local;
        if (src) src.updateImage({ url, coordinates: corners(view) });
        else {
          m.addSource("model-detail", {
            type: "image",
            url,
            coordinates: corners(view),
          });
          m.addLayer(
            {
              id: "model-detail",
              type: "raster",
              source: "model-detail",
              paint: { "raster-opacity": 1, "raster-fade-duration": 0 },
            },
            UNDER,
          );
        }
        m.setLayoutProperty("model-detail", "visibility", "visible");
      })
      .catch(() => {});
    return () => {
      live = false;
      // Let the map finish taking the picture before its copy goes.
      if (local) setTimeout(() => URL.revokeObjectURL(local), 15000);
    };
    // `detail` and `view` stand for the frame and box being redrawn.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail, view, ready]);

  useEffect(() => {
    const m = map.current;
    if (!m || !ready || !reg) return;
    m.fitBounds(
      [
        [reg.b[0], reg.b[1]],
        [reg.b[2], reg.b[3]],
      ],
      { padding: 10, duration: 700 },
    );
  }, [reg, ready]);

  // Play: step when the next frame is in (or failed), so the loop waits rather than skips.
  useEffect(() => {
    if (!playing || !urls.length) return;
    const t = setInterval(() => {
      setI((k) => {
        const n = (k + 1) % urls.length;
        return loaded[urls[n]] ? n : k;
      });
    }, SPEED[speed]);
    return () => clearInterval(t);
  }, [playing, urls, loaded, speed]);

  const onReady = ({ map: any, provider }: ReadyMap) => {
    const m = any as unknown as MaplibreMap;
    map.current = m;
    // Like Max Velocity's maps: the field solid, the states, coasts and borders drawn bright
    // over it, and our own city values instead of the base map's labels.
    for (const l of m.getStyle().layers)
      if (l.type === "symbol") m.setLayoutProperty(l.id, "visibility", "none");
    m.addSource("us-lines", { type: "geojson", data: "/geo/us-lines.json" });
    const width = (state: number, nation: number) =>
      [
        "interpolate",
        ["linear"],
        ["zoom"],
        3,
        ["match", ["get", "kind"], "nation", nation, state],
        8,
        ["match", ["get", "kind"], "nation", nation * 2, state * 2],
      ] as unknown as number;
    m.addLayer({
      id: UNDER,
      type: "line",
      source: "us-lines",
      layout: { "line-join": "round", "line-cap": "round" },
      paint: {
        "line-color": "#05060a",
        "line-opacity": 0.55,
        "line-width": width(2.6, 3.2),
      },
    });
    m.addLayer({
      id: "us-lines",
      type: "line",
      source: "us-lines",
      layout: { "line-join": "round", "line-cap": "round" },
      paint: {
        "line-color": "#ffffff",
        "line-opacity": 0.92,
        "line-width": width(1.1, 1.5),
      },
    });
    m.addSource("model-cities", {
      type: "geojson",
      data: cityLabels(null),
    });
    m.addLayer({
      id: "model-cities",
      type: "symbol",
      source: "model-cities",
      layout: {
        "text-field": [
          "case",
          ["has", "v"],
          [
            "format",
            ["get", "v"],
            { "font-scale": 1.3 },
            "\n",
            {},
            ["get", "name"],
            { "font-scale": 0.78 },
          ],
          ["format", ["get", "name"], { "font-scale": 0.78 }],
        ] as unknown as string,
        "text-font":
          provider === "mapbox"
            ? ["DIN Pro Bold", "Arial Unicode MS Bold"]
            : ["Noto Sans Bold"],
        "text-size": 13,
        "text-line-height": 1.05,
        "text-padding": 3,
        "symbol-sort-key": ["get", "tier"],
      },
      paint: {
        "text-color": "#ffffff",
        "text-halo-color": "rgba(5, 6, 10, 0.85)",
        "text-halo-width": 1.6,
      },
    });
    setReady(true);
  };

  if (run === "error")
    return (
      <Down
        who="The model feed"
        note="This page keeps asking every few seconds and fills in on its own."
        path="/api/models"
        retry={() => setRetry((n) => n + 1)}
      />
    );
  if (!r || !p || !reg)
    return <Wait as="map" h={620} say="Finding the newest run…" />;
  const fh = hours[Math.min(i, hours.length - 1)];
  const done = urls.filter((u) => loaded[u]).length;
  const name = `sswx-${model}-${p.key}-${cycle}-${hourTag(fh ?? 0)
    .toLowerCase()
    .replace(":", "-")}`;
  const ramps = kindRamps(p);
  /** The loop as it stands, for a share. */
  const loop = () => ({
    map: map.current,
    model: r.label,
    by: r.by,
    credit: r.credit,
    param: p,
    region: reg.label,
    run: cycleLabel(cycle),
    count: urls.length,
    at: Math.min(i, urls.length - 1),
    blob: (k: number) => blobs.current.get(urls[k]),
    want: (k: number) => {
      at.current = k;
      kick.current();
    },
    cities: (k: number) =>
      cityLabels(values.current.get(valuesId(urls[k])) ?? null),
    coords: corners(reg.f ?? reg.b),
    frame: reg.f ?? reg.b,
    view: reg.b,
    values: (k: number) => values.current.get(valuesId(urls[k])) ?? null,
    label: (k: number): [string, string] => [
      validLabel(cycle, hours[k]),
      hourTag(hours[k]),
    ],
    pause: () => setPlaying(false),
  });
  return (
    <div className="grid gap-3">
      <div className={s.runCard}>
        <div>
          <small>Model run</small>
          <b>
            <i aria-hidden /> {cycleLabel(cycle)}
            {cycle === r.cycles[0] && <em>Latest</em>}
          </b>
        </div>
        <label>
          <small>Archive</small>
          <select
            value={cycle}
            onChange={(e) => (
              (picked.current = true),
              setStepped(null),
              setCycle(e.target.value),
              setI(0)
            )}
          >
            {r.cycles.map((c, k) => (
              <option key={c} value={c}>
                {cycleLabel(c)}
                {k === 0 ? " (latest)" : ""}
              </option>
            ))}
          </select>
        </label>
        <div>
          <small>Range</small>
          <b>
            {hourTag(hours[0])}–{hourTag(hours[hours.length - 1])}
          </b>
        </div>
        <div>
          <small>Resolution</small>
          <b>{r.res}</b>
        </div>
      </div>
      {(from !== "live" || stepped) && (
        <p className={s.notice} role="status">
          {stepped
            ? `The ${cycleLabel(stepped)} run isn't fully available yet, so this is the ${cycleLabel(cycle)} run. The newest takes over by itself.`
            : from === "saved"
              ? "Showing the run list saved on this device. The data service isn't answering; this page keeps trying."
              : `${r.by}'s file index was slow to answer, so these runs are listed by the clock. Each frame is checked as it loads.`}
        </p>
      )}
      <FieldPicker params={r.params} value={p.key} onPick={setKey} />
      <div className={s.tabs} role="group" aria-label="Region">
        {r.regions.map((x) => (
          <button
            key={x.id}
            type="button"
            aria-pressed={x.id === region}
            onClick={() => setRegion(x.id)}
          >
            {x.label}
          </button>
        ))}
      </div>
      <div className="relative">
        <WeatherMap
          center={[-96, 38]}
          zoom={3.2}
          label={`${r.label} ${p.label} map`}
          className="h-[58dvh] min-h-80"
          onReady={onReady}
          actions={false}
        />
        <span className={s.stamp}>
          {r.label} · {p.label}
        </span>
        {loaded[cur] !== "ok" && (
          <span className={s.wait}>
            {loaded[cur] === "err"
              ? "This hour couldn't be drawn yet. "
              : `Drawing from ${r.by}'s data…`}
            {loaded[cur] === "err" && (
              <button type="button" onClick={redraw}>
                Try again
              </button>
            )}
          </span>
        )}
        {ready && lensed && (
          <Lens map={map} ready={ready} probe={probe} touch={touch} />
        )}
      </div>
      {keyed && look && (
        <MapKey
          key={look.id}
          look={look}
          probe={probe}
          touch={touch}
          map={map}
          ready={ready}
          reads={lensed}
        />
      )}
      <div className={s.player}>
        <div className={s.buttons}>
          <button
            type="button"
            aria-label="Previous hour"
            onClick={() => (setPlaying(false), setI((k) => Math.max(0, k - 1)))}
          >
            <ChevronLeft className="size-4" />
          </button>
          <button
            type="button"
            className={s.play}
            aria-label={playing ? "Pause" : "Play"}
            onClick={() => setPlaying(!playing)}
          >
            {playing ? (
              <Pause className="size-4" />
            ) : (
              <Play className="size-4" />
            )}
          </button>
          <button
            type="button"
            aria-label="Next hour"
            onClick={() => (
              setPlaying(false),
              setI((k) => Math.min(urls.length - 1, k + 1))
            )}
          >
            <ChevronRight className="size-4" />
          </button>
          <span className={s.hour}>
            <b>
              {fh
                ? `Forecast hour ${Math.floor(fh)}${fh % 1 ? `:${(fh % 1) * 60}` : ""}`
                : "Analysis (F000)"}
            </b>
            <small>Valid {validLabel(cycle, fh)}</small>
          </span>
        </div>
        <div className={s.speed} role="group" aria-label="Speed">
          {(Object.keys(SPEED) as (keyof typeof SPEED)[]).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={k === speed}
              onClick={() => setSpeed(k)}
            >
              {k}
            </button>
          ))}
        </div>
        {steps && (
          <div className={s.speed} role="group" aria-label="Steps">
            {([false, true] as const).map((q) => (
              <button
                key={String(q)}
                type="button"
                aria-pressed={q === quarter}
                onClick={() => stepBy(q)}
              >
                {q ? "Every 15 minutes, first 18 hours" : "Every hour"}
              </button>
            ))}
          </div>
        )}
        <input
          type="range"
          min={0}
          max={urls.length - 1}
          value={i}
          onChange={(e) => (setPlaying(false), setI(+e.target.value))}
          aria-label="Forecast hour"
        />
        <div className={s.ends}>
          <span>{hourTag(hours[0])}</span>
          <span>
            {done < urls.length ? `${done}/${urls.length} frames ready` : ""}
          </span>
          <span>{hourTag(hours[hours.length - 1])}</span>
        </div>
      </div>
      {ready &&
        reg &&
        (sharing === "classic" ? (
          <MotionShare
            file={name}
            frames={urls.length}
            reel={async () =>
              (await import("@/features/share/reels")).modelReel(loop())
            }
          />
        ) : (
          <MapShare
            file={name}
            cast={async () =>
              (await import("@/features/share/cast/casts")).modelCast({
                ...loop(),
                valid: (k) => validAt(cycle, hours[k]),
                crisp: () =>
                  // The redraw for the share's own view starts a moment after the map moves.
                  new Promise<void>((ok) => {
                    setTimeout(() => void crisp.current.then(ok), 200);
                    setTimeout(ok, 8000);
                  }),
              })
            }
            onFilming={(on) => (filming.current = on)}
          />
        ))}
      {!(keyed && look) && (
        <div className={s.legend}>
          <small>
            {p.label}
            {p.unit ? ` (${p.unit})` : ""}
          </small>
          {(ramps.length ? ramps : [{ name: "", colors: p.colors }]).map(
            (x) => (
              <div key={x.name} className={x.name ? s.kind : undefined}>
                {x.name && <span>{x.name}</span>}
                <div
                  className={s.bar}
                  style={{
                    background: `linear-gradient(to right, ${x.colors.join(", ")})`,
                  }}
                />
              </div>
            ),
          )}
          <div className={s.ticks}>
            {p.levels.map((v, k) => (
              <span key={k}>{v}</span>
            ))}
          </div>
        </div>
      )}
      {r.credit && <p className={s.credit}>{r.credit}</p>}
    </div>
  );
}
