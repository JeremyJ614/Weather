"use client";

import { PlaceFind } from "@/features/location/PlaceFind";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
} from "react";
import { clipSecs, mapArea, type SceneDef } from "@/features/tv/core";
import type { TvHandle } from "@/features/tv/capture";
import { FITS, type FitId } from "@/lib/tv/fits";
import { STYLE_IDS, type StyleId } from "@/features/map/styles/types";
import { STYLE_META } from "@/features/map/styles/meta";
import { STATE_CODES } from "@/lib/map/stateBounds";
import { DEFAULT_LOOK, LOOKS } from "@/lib/tv/share-pages";
import { fileScale, type Kind } from "@/features/social/size";
import { CUE_KEYS } from "@/lib/chasefilm/cues";
import dynamic from "next/dynamic";
import { said } from "@/features/social/said";
import { minutesLeft, type RenderJob } from "@/lib/social/jobs";
import { saveLook } from "./actions";
import {
  listRenders,
  queueRender,
  keepRender,
  removeRender,
  renderUrl,
  retryRender,
} from "./jobs";
import s from "./Social.module.css";

// Only some pages ask for a place or a model run, so those pickers load when one is chosen.
const PlaceSearch = dynamic(() =>
  import("@/features/location/PlaceSearch").then((m) => m.PlaceSearch),
);
const ModelPick = dynamic(() => import("../tv/ModelPick"));
const DayPick = dynamic(() => import("./DayPick"));
const ChasePick = dynamic(() => import("./ChasePick"));
const MultiPick = dynamic(() => import("./MultiPick"));
const AddToPage = dynamic(() => import("./AddToPage"));
const StoryDesk = dynamic(() => import("./StoryDesk"));
/** What the film's own controls already offer (they are left out of the options list). */
const ON_DESK = ["len", "view", "radar"];

/** A page's address without some of its options. */
const without = (src: string, opts: string[]) => {
  const q = new URLSearchParams(src.slice(src.indexOf("?") + 1));
  for (const k of opts) q.delete(`o.${k}`);
  return `/tv?${q.toString()}`;
};

/** Where the map starts for a share (the page's own view when none is picked). */
const VIEWS: {
  id: string;
  label: string;
  v: { center: [number, number]; zoom: number };
}[] = [
  { id: "us", label: "Lower 48", v: { center: [-96.5, 38.3], zoom: 3.4 } },
  { id: "plains", label: "Plains", v: { center: [-98, 37], zoom: 5 } },
  { id: "midwest", label: "Midwest", v: { center: [-90, 41.5], zoom: 5 } },
  { id: "southeast", label: "Southeast", v: { center: [-85, 33], zoom: 5 } },
  {
    id: "northeast",
    label: "Northeast",
    v: { center: [-74, 42.2], zoom: 5.3 },
  },
  { id: "west", label: "West", v: { center: [-115, 39], zoom: 4.4 } },
  { id: "gulf", label: "Gulf Coast", v: { center: [-90, 29.5], zoom: 5.2 } },
  { id: "world", label: "North America", v: { center: [-100, 45], zoom: 2.2 } },
  { id: "atlantic", label: "Atlantic", v: { center: [-60, 22], zoom: 3.1 } },
  { id: "epac", label: "East Pacific", v: { center: [-118, 16], zoom: 3.1 } },
  { id: "wpac", label: "West Pacific", v: { center: [135, 20], zoom: 2.9 } },
  { id: "indian", label: "Indian Ocean", v: { center: [78, -8], zoom: 2.9 } },
  { id: "earth", label: "Whole Earth", v: { center: [10, 18], zoom: 0.9 } },
];
const DAYS = [1, 3, 7, 14, 30, 60, 90, 180, 365, 730];
const KINDS: [Kind, string, string][] = [
  ["image", "Picture", "PNG, made in seconds"],
  ["gif", "GIF", "Plays everywhere, no sound"],
  ["video", "Video", "MP4 for Reels, Stories, Shorts"],
];

/** Where a GIF or video is made: a server by default (it finishes with the app closed), or this device. */
const SERVER_KEY = "sswx.social.server";
const heard = new Set<() => void>();
const onServerNow = () => localStorage.getItem(SERVER_KEY) !== "0";
const hearServer = (f: () => void) => {
  heard.add(f);
  addEventListener("storage", f);
  return () => {
    heard.delete(f);
    removeEventListener("storage", f);
  };
};
const setOnServer = (on: boolean) => {
  localStorage.setItem(SERVER_KEY, on ? "1" : "0");
  heard.forEach((f) => f());
};

const STATUS: Record<RenderJob["status"], string> = {
  queued: "Starting",
  working: "Making it",
  done: "Ready",
  failed: "Didn't finish",
  expired: "Expired",
};

/** Past this a start has been lost: the list asks again by itself and offers to make it here. */
const SLOW_START_MS = 30_000;

/** A job the server hasn't picked up yet: a bar that moves and a clock, so it never looks stuck. */
function Starting({ at, onHere }: { at: string; onHere: () => void }) {
  // Unknown until this device's own clock has ticked: the server's reading would never match it.
  const [ms, setMs] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setMs(Math.max(0, Date.now() - Date.parse(at)));
    const first = setTimeout(tick, 0);
    const t = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [at]);
  const slow = (ms ?? 0) > SLOW_START_MS;
  return (
    <>
      <div className={`${s.bar} ${s.starting}`} role="status">
        <i />
        <span>
          {slow
            ? "The server is slow to answer. Asking again"
            : "Starting the server"}
          {ms === null ? "" : ` · ${Math.round(ms / 1000)} s`}
        </span>
      </div>
      {slow && (
        <div className={s.pills}>
          <button type="button" onClick={onHere}>
            Make it on this device now
          </button>
        </div>
      )}
    </>
  );
}

/** Why the server didn't start at once, in GitHub's own words when it gave any. */
function whyNot(w?: Awaited<ReturnType<typeof queueRender>>["why"]) {
  if (!w || w.status === "error")
    return "GitHub didn't answer, so the server couldn't start.";
  if (w.status === "no-token")
    return "The server can't start: Vercel has no GITHUB_DISPATCH_TOKEN.";
  return `GitHub wouldn't start the server (${w.status}${w.said ? `: ${w.said}` : ""}).${w.needs ? ` The token needs ${w.needs.replace(/=/g, ": ")}.` : ""}`;
}

type Made = {
  url: string;
  kind: Kind;
  w: number;
  h: number;
  ext: string;
  blob: Blob;
};

/**
 * Admin → Jay's Social Corner. Every Weather Center TV page is shown live in a frame the shape
 * of the post, then made into a picture, GIF or video on this device (features/social/make.ts).
 */
type Registry = typeof import("@/features/tv/scenes");
const NO_SCENES = new Map<string, SceneDef>();

/** The screen catalogue (every TV page, about 9 kB) loads right after the studio draws. */
function useScenes() {
  const [reg, setReg] = useState<Registry | null>(null);
  useEffect(() => {
    let on = true;
    void import("@/features/tv/scenes").then((m) => on && setReg(m));
    return () => {
      on = false;
    };
  }, []);
  return reg;
}

export function SocialCorner({
  looks: saved,
  jobs: firstJobs,
}: {
  looks: Record<string, string>;
  jobs: RenderJob[];
}) {
  const [id, setId] = useState("spc-d1-cat");
  const [fit, setFit] = useState<FitId>("facebook");
  const [looks, setLooks] = useState(saved);
  const [style, setStyle] = useState<StyleId | "">("");
  const [days, setDays] = useState(30);
  const [state, setState] = useState("US");
  const [place, setPlace] = useState<{
    lat: number;
    lon: number;
    name: string;
  } | null>(null);
  const [optVals, setOptVals] = useState<Record<string, string>>({});
  const [find, setFind] = useState("");
  const [kind, setKind] = useState<Kind>("image");
  const [secs, setSecs] = useState(10);
  const [max, setMax] = useState(true);
  const [brand, setBrand] = useState(true);
  const [readyKey, setReadyKey] = useState("");
  const [busy, setBusy] = useState<{ p: number; note: string } | null>(null);
  const [made, setMade] = useState<Made | null>(null);
  const [note, setNote] = useState("");
  const [nonce, setNonce] = useState(0);
  const [adding, setAdding] = useState(false);
  const [saving, start] = useTransition();
  const onServer = useSyncExternalStore(hearServer, onServerNow, () => true);
  const [jobs, setJobs] = useState(firstJobs);
  const [clock, setClock] = useState(() => Date.now());
  const frame = useRef<HTMLIFrameElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const cancel = useRef(false);
  const [k, setK] = useState(0.4);

  const reg = useScenes();
  const SCENES = reg?.SCENES ?? [];
  const SCENE_BY_ID = reg?.SCENE_BY_ID ?? NO_SCENES;
  const def = SCENE_BY_ID.get(id);
  const shape = FITS.find((x) => x.id === fit)!;
  const look = LOOKS[id]
    ? (looks[id] ?? DEFAULT_LOOK[id] ?? LOOKS[id][0].id)
    : "";

  const optFields = (def?.opts ?? []).filter(
    (o) =>
      /^[a-z]{1,12}$/i.test(o.key) &&
      !(def?.live && ON_DESK.includes(o.key)) &&
      (o.type === "select" ||
        o.type === "text" ||
        o.type === "number" ||
        o.type === "field" ||
        o.type === "run" ||
        o.type === "day" ||
        o.type === "chase" ||
        o.type === "multi"),
  );

  // Pages drawn without the shared map have nothing to put a basemap or a view on.
  const mapped = mapArea(def, look || def?.opt?.look) !== "none";

  // How long a story video runs for the options picked (some can be paced slower or faster).
  const over: Record<string, string> = {};
  for (const o of def?.opts ?? []) {
    const v = optVals[`${id}.${o.key}`];
    if (v && /^[\w .,:-]{1,40}$/.test(v)) over[o.key] = v;
  }
  const clip = clipSecs(def, over);

  const src = useMemo(() => {
    const sc = SCENE_BY_ID.get(id);
    const q = new URLSearchParams({ scene: id, clean: "1", fit });
    if (look) q.set("o.look", look);
    if (sc?.place && place) {
      q.set("o.lat", String(place.lat));
      q.set("o.lon", String(place.lon));
      q.set("o.name", place.name.replace(/[^\w .,:-]/g, "").slice(0, 40));
    }
    for (const o of sc?.opts ?? []) {
      const v = optVals[`${id}.${o.key}`];
      if (v && /^[a-z]{1,12}$/i.test(o.key) && /^[\w .,:-]{1,40}$/.test(v))
        q.set(`o.${o.key}`, v);
    }
    if (id === "tracks-warn") {
      q.set("o.days", String(days));
      q.set("o.state", state);
      q.set("o.warn", "1");
    }
    // The basemap rides in the address: a new map reloads the screen from the start with that
    // style (smooth and reliable), instead of swapping styles under a running screen.
    if (style) q.set("base", style);
    return `/tv?${q.toString()}`;
  }, [reg, id, fit, look, days, state, place, optVals, style]); // eslint-disable-line react-hooks/exhaustive-deps -- reg holds the catalogue

  // A film changes these while it plays (its page listens), so they alone never reload the frame.
  const live = def?.live;
  const bare = live?.length ? without(src, live) : src;

  // The frame keeps the post's shape; scale it to the room there is.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const w = e.contentRect.width;
      const maxH = Math.max(380, innerHeight * 0.78);
      setK(Math.max(0.1, Math.min(w / shape.w, maxH / shape.h)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [shape.w, shape.h]);

  const handle = (): TvHandle | undefined =>
    (frame.current?.contentWindow as Window | null)?.__sswxTv;

  const film = () =>
    (frame.current?.contentWindow as Window | null)?.__sswxStory;

  // Ready when the page has drawn (or after 40 s, in case it never says).
  const key = `${bare}#${nonce}`;
  const ready = readyKey === key;
  // The address the frame opened with: later live changes are sent to it instead.
  const [open, setOpen] = useState({ key, src });
  if (open.key !== key) setOpen({ key, src });
  useEffect(() => {
    let n = 0;
    const t = setInterval(() => {
      n++;
      const h = handle();
      // A film is up (and its controls work) while its radar is still loading; a file waits for all of it.
      if (h && (h.ready() || film()?.state() || n > 80)) {
        setReadyKey(key);
        clearInterval(t);
      }
    }, 500);
    return () => clearInterval(t);
  }, [key]);

  // What the owner set while the film loads, and every change after.
  const liveNow = live
    ? JSON.stringify(
        Object.fromEntries(
          live.map((x) => [x, over[x] ?? String(def?.opt?.[x] ?? "")]),
        ),
      )
    : "";
  useEffect(() => {
    if (ready && liveNow) film()?.set(JSON.parse(liveNow));
  }, [ready, liveNow]);

  // The server's list: every few seconds while something is being made, every two minutes after.
  const active = jobs.some(
    (j) => j.status === "queued" || j.status === "working",
  );
  const refresh = async () => {
    try {
      setJobs(await listRenders());
      setClock(Date.now());
    } catch {
      // the next tick tries again
    }
  };
  // A hidden tab asks nothing (each ask is a Vercel function run on the free plan); coming back asks at once.
  useEffect(() => {
    const ask = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const t = setInterval(ask, active ? 3000 : 120_000);
    document.addEventListener("visibilitychange", ask);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", ask);
    };
  }, [active]);

  useEffect(
    () => () => {
      if (made) URL.revokeObjectURL(made.url);
    },
    [made],
  );

  const groups = useMemo(() => {
    const out = new Map<string, typeof SCENES>();
    for (const d of SCENES) {
      if (
        find &&
        !`${d.group} ${d.name}`.toLowerCase().includes(find.toLowerCase())
      )
        continue;
      out.set(d.group, [...(out.get(d.group) ?? []), d]);
    }
    return [...out.entries()];
  }, [reg, find]); // eslint-disable-line react-hooks/exhaustive-deps -- reg holds the catalogue

  const pick = (x: string) => {
    setId(x);
    setMade(null);
    setNote("");
  };
  const frameMap = (fn: (h: TvHandle) => void) => {
    const h = handle();
    if (h) fn(h);
    else setNote("The page is still loading. Try again in a moment.");
  };
  const pickLook = (l: string) => {
    setLooks((x) => ({ ...x, [id]: l }));
    start(async () => {
      const r = await saveLook(
        id,
        l,
        def && { on: !def.off && !def.social, secs: def.secs },
      );
      setNote(r.error ?? "Saved: the Weather Center TV uses this design too.");
    });
  };

  /** Sends the clip to the server: the same page, size, basemap and map view, drawn there. */
  const queue = async () => {
    const h = handle();
    if (!h) return setNote("The page is still loading. Try again in a moment.");
    setNote("");
    setMade(null);
    setBusy({ p: 0.3, note: "Sending it to the server" });
    try {
      const r = await queueRender({
        scene: id,
        src,
        fit,
        kind,
        max,
        secs: clip ?? secs,
        brand,
        style,
        view: h.hasMap() ? h.view() : null,
        label: `${def?.name ?? "Page"} · ${shape.label}`,
      });
      if (r.error) return setNote(r.error);
      if (!r.now) {
        // Weather goes stale in line: a server that won't start hands the clip to this device.
        if (r.id) await removeRender(r.id);
        void refresh();
        return void make(
          `${whyNot(r.why)} It's being made on this device instead, so keep this page open.`,
        );
      }
      setNote(
        "Sent. The server is starting on it now, and you can close this page.",
      );
      await refresh();
    } catch {
      setNote("It couldn't be sent. Check the connection and try again.");
    } finally {
      setBusy(null);
    }
  };
  const fetchJob = async (j: RenderJob) => {
    const r = await renderUrl(j.id);
    if (!r.url) {
      setNote(r.error ?? "That file couldn't be opened. Try again.");
      return refresh();
    }
    const a = document.createElement("a");
    a.href = r.url;
    a.download = r.name ?? "";
    a.click();
  };
  const again = async (j: RenderJob) => {
    const r = await retryRender(j.id);
    if (r.error) setNote(r.error);
    await refresh();
  };
  const drop = async (j: RenderJob) => {
    await removeRender(j.id);
    await refresh();
  };
  const keep = async (j: RenderJob) => {
    const r = await keepRender(j.id, !j.kept);
    setNote(
      r.error ??
        (j.kept
          ? "Back on the two hour clock."
          : "Kept. It stays here until you remove it."),
    );
    await refresh();
  };

  /** Makes the file on this device; `why` stays on screen while it does. */
  const make = async (why = "") => {
    const h = handle();
    if (!h) return setNote("The page is still loading. Try again in a moment.");
    cancel.current = false;
    setNote(why);
    setMade(null);
    setBusy({ p: 0, note: "Starting" });
    try {
      const { makeFile } = await import("@/features/social/make");
      const r = await makeFile(h, {
        kind,
        scale: max ? 2 : 1, // clips size themselves from this (features/social/size.ts)
        secs: clip ?? secs,
        brand,
        progress: (p, n) => setBusy({ p, note: n }),
        cancelled: () => cancel.current,
      });
      setMade({ ...r, kind, url: URL.createObjectURL(r.blob) });
    } catch (e) {
      setNote(said(e, "That didn't work. Try again."));
    } finally {
      setBusy(null);
    }
  };

  const go = () => (kind !== "image" && onServer ? queue() : make());

  /** A clip the server never picked up: off its list, and made here from the page on screen. */
  const here = async (j: RenderJob) => {
    await drop(j);
    setOnServer(false);
    if (j.scene === id && j.kind === kind) return make();
    setKind(j.kind);
    pick(j.scene);
    setNote(
      "Taken off the server. Once the page shows below, tap Make and it is made on this device.",
    );
  };

  const name = made ? `sswx-${id}-${fit}-${made.w}x${made.h}.${made.ext}` : "";
  const share = async () => {
    if (!made) return;
    const file = new File([made.blob], name, { type: made.blob.type });
    try {
      if (navigator.canShare?.({ files: [file] }))
        return await navigator.share({
          files: [file],
          title: def?.title ?? "SSWX Weather",
        });
    } catch {
      return; // closed the share sheet
    }
    download();
  };
  const download = () => {
    if (!made) return;
    const a = document.createElement("a");
    a.href = made.url;
    a.download = name;
    a.click();
  };

  return (
    <div className={s.wrap}>
      <aside className={`panel ${s.side}`}>
        <input
          className={s.input}
          placeholder={
            SCENES.length
              ? `Find a page (${SCENES.length})`
              : "Loading the pages"
          }
          value={find}
          onChange={(e) => setFind(e.target.value)}
          aria-label="Find a page"
        />
        <nav className={s.groups} aria-label="Pages">
          {groups.map(([g, list]) => (
            <section key={g}>
              <h3>{g}</h3>
              {list.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  aria-pressed={d.id === id}
                  onClick={() => pick(d.id)}
                >
                  {d.name}
                  {LOOKS[d.id] && <small>{LOOKS[d.id].length} designs</small>}
                </button>
              ))}
            </section>
          ))}
        </nav>
      </aside>

      <section className={s.main}>
        <header className={s.head}>
          <div>
            <small>{def?.group}</small>
            <h2>{def?.name}</h2>
          </div>
          <span className={s.pills}>
            <button
              type="button"
              aria-pressed={adding}
              onClick={() => setAdding((a) => !a)}
            >
              Add to a page
            </button>
            <a href={src} target="_blank" rel="noopener" className={s.link}>
              Open full page
            </a>
          </span>
        </header>
        {adding && def && (
          <AddToPage
            key={id}
            src={src}
            name={def.name}
            fit={fit}
            style={style}
            onClose={() => setAdding(false)}
          />
        )}

        <div className={`panel ${s.stage}`} ref={box}>
          <div className={s.frame} style={{ height: shape.h * k }}>
            <iframe
              key={key}
              ref={frame}
              src={open.src}
              title={def?.name ?? "Page"}
              style={{
                width: shape.w,
                height: shape.h,
                transform: `scale(${k})`,
              }}
              allow="fullscreen"
            />
            {!ready && <div className={s.loading}>Loading the live page…</div>}
          </div>
        </div>

        {def && live && (
          <StoryDesk
            key={id}
            frame={frame}
            def={def}
            value={(x) => over[x] ?? String(def.opt?.[x] ?? "")}
            set={(o) =>
              setOptVals((m) => ({
                ...m,
                ...Object.fromEntries(
                  Object.entries(o).map(([x, v]) => [`${id}.${x}`, v]),
                ),
              }))
            }
          />
        )}

        <div className={`panel ${s.controls}`}>
          <fieldset>
            <legend>Size</legend>
            <div className={s.pills}>
              {FITS.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  aria-pressed={fit === x.id}
                  onClick={() => setFit(x.id)}
                  title={x.hint}
                >
                  {x.label}
                  <small>
                    {Math.round(x.w * fileScale(kind, max, x))}×
                    {Math.round(x.h * fileScale(kind, max, x))}
                  </small>
                </button>
              ))}
            </div>
          </fieldset>

          {LOOKS[id] && (
            <fieldset>
              <legend>Design</legend>
              <div className={s.looks} role="radiogroup" aria-label="Design">
                {LOOKS[id].map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    role="radio"
                    aria-checked={look === l.id}
                    disabled={saving}
                    onClick={() => pickLook(l.id)}
                  >
                    <b>{l.label}</b>
                    <small>{l.hint}</small>
                  </button>
                ))}
              </div>
            </fieldset>
          )}

          {def?.place && (
            <fieldset>
              <legend>Place</legend>
              <p className={s.hint}>
                {place
                  ? place.name
                  : "The place saved on this device (set it on the homepage)"}
              </p>
              <PlaceSearch
                placeholder="City, state or ZIP"
                onPick={(x) =>
                  setPlace({ lat: x.lat, lon: x.lon, name: x.label })
                }
              />
              {place && (
                <button
                  type="button"
                  className={s.link}
                  onClick={() => setPlace(null)}
                >
                  Use my saved place
                </button>
              )}
            </fieldset>
          )}

          {optFields.length > 0 && (
            <fieldset>
              <legend>Options</legend>
              <div className={s.row}>
                {optFields.some((o) => o.key === "lat") &&
                  optFields.some((o) => o.key === "lon") && (
                    <PlaceFind
                      className={s.placeFind}
                      inputClass={s.input}
                      pick={(p) =>
                        setOptVals((m) => ({
                          ...m,
                          [`${id}.lat`]: String(p.lat),
                          [`${id}.lon`]: String(p.lon),
                          ...(optFields.some((o) => o.key === "label")
                            ? { [`${id}.label`]: p.label }
                            : {}),
                          ...(optFields.some((o) => o.key === "name")
                            ? { [`${id}.name`]: p.label }
                            : {}),
                          ...(optFields.some((o) => o.key === "where")
                            ? { [`${id}.where`]: "place" }
                            : {}),
                        }))
                      }
                    />
                  )}
                {optFields.map((o) => {
                  const k = `${id}.${o.key}`;
                  const v = optVals[k] ?? "";
                  const set = (x: string) =>
                    setOptVals((m) => ({ ...m, [k]: x }));
                  if (o.type === "multi")
                    return (
                      <MultiPick
                        key={o.key}
                        label={o.label}
                        choices={o.choices ?? []}
                        value={v || String(o.def ?? "")}
                        pick={set}
                      />
                    );
                  if (o.type === "chase" && o.list)
                    return (
                      <div key={o.key} className={s.dayField}>
                        <span>{o.label}</span>
                        <ChasePick
                          list={o.list}
                          value={v}
                          // Switches recorded on one chase mean nothing on another.
                          pick={(day) =>
                            setOptVals((m) => ({
                              ...m,
                              [k]: day,
                              ...Object.fromEntries(
                                CUE_KEYS.map((x) => [`${id}.${x}`, ""]),
                              ),
                            }))
                          }
                        />
                      </div>
                    );
                  if (o.type === "day" && o.list)
                    return (
                      <div key={o.key} className={s.dayField}>
                        <span>{o.label}</span>
                        <DayPick
                          list={o.list}
                          value={v}
                          pick={(day, n) =>
                            setOptVals((m) => ({
                              ...m,
                              [k]: day,
                              [`${id}.n`]: String(n),
                            }))
                          }
                        />
                      </div>
                    );
                  return (
                    <label key={o.key}>
                      <span>{o.label}</span>
                      {o.type === "field" || o.type === "run" ? (
                        <ModelPick
                          o={o}
                          value={v || String(o.def ?? "")}
                          pick={set}
                          className=""
                        />
                      ) : o.type === "select" ? (
                        <select value={v} onChange={(e) => set(e.target.value)}>
                          <option value="">Default</option>
                          {o.choices?.map(([val, label]) => (
                            <option key={val} value={val}>
                              {label}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          className={s.input}
                          type={o.type === "number" ? "number" : "text"}
                          value={v}
                          placeholder="Automatic"
                          onChange={(e) => set(e.target.value)}
                        />
                      )}
                    </label>
                  );
                })}
              </div>
            </fieldset>
          )}

          {id === "tracks-warn" && (
            <fieldset>
              <legend>Tracks</legend>
              <div className={s.row}>
                <label>
                  <span>Time frame</span>
                  <select
                    value={days}
                    onChange={(e) => setDays(Number(e.target.value))}
                  >
                    {DAYS.map((d) => (
                      <option key={d} value={d}>
                        {d === 1 ? "Last 24 hours" : `Last ${d} days`}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>State</span>
                  <select
                    value={state}
                    onChange={(e) => setState(e.target.value)}
                  >
                    <option value="US">Whole country</option>
                    {STATE_CODES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </fieldset>
          )}

          {mapped && (
            <fieldset>
              <legend>Basemap</legend>
              <div className={s.pills}>
                <button
                  type="button"
                  aria-pressed={style === ""}
                  onClick={() => {
                    setStyle("");
                    setNonce((n) => n + 1);
                  }}
                >
                  The page&apos;s own
                </button>
                {STYLE_IDS.map((x) => (
                  <button
                    key={x}
                    type="button"
                    aria-pressed={style === x}
                    onClick={() => setStyle(x)}
                    title={STYLE_META[x].desc}
                  >
                    {STYLE_META[x].label}
                  </button>
                ))}
              </div>
            </fieldset>
          )}

          {mapped && (
            <fieldset>
              <legend>Map view</legend>
              <div className={s.pills}>
                {VIEWS.map((x) => (
                  <button
                    key={x.id}
                    type="button"
                    disabled={!ready}
                    onClick={() => frameMap((h) => h.jump(x.v))}
                  >
                    {x.label}
                  </button>
                ))}
              </div>
              <div className={s.nudge} role="group" aria-label="Move the map">
                <button
                  type="button"
                  disabled={!ready}
                  onClick={() => frameMap((h) => h.pan(-0.2, 0))}
                >
                  ◀ Left
                </button>
                <button
                  type="button"
                  disabled={!ready}
                  onClick={() => frameMap((h) => h.pan(0, -0.2))}
                >
                  ▲ Up
                </button>
                <button
                  type="button"
                  disabled={!ready}
                  onClick={() => frameMap((h) => h.pan(0, 0.2))}
                >
                  ▼ Down
                </button>
                <button
                  type="button"
                  disabled={!ready}
                  onClick={() => frameMap((h) => h.pan(0.2, 0))}
                >
                  Right ▶
                </button>
                <button
                  type="button"
                  disabled={!ready}
                  onClick={() =>
                    frameMap((h) => h.jump({ zoom: h.view().zoom + 0.5 }))
                  }
                >
                  ＋ Closer
                </button>
                <button
                  type="button"
                  disabled={!ready}
                  onClick={() =>
                    frameMap((h) =>
                      h.jump({ zoom: Math.max(1, h.view().zoom - 0.5) }),
                    )
                  }
                >
                  － Wider
                </button>
                <button
                  type="button"
                  disabled={!ready}
                  onClick={() =>
                    frameMap((h) =>
                      h.jump({ pitch: Math.min(70, h.view().pitch + 10) }),
                    )
                  }
                >
                  Tilt up
                </button>
                <button
                  type="button"
                  disabled={!ready}
                  onClick={() =>
                    frameMap((h) =>
                      h.jump({ pitch: Math.max(0, h.view().pitch - 10) }),
                    )
                  }
                >
                  Tilt down
                </button>
                <button type="button" onClick={() => setNonce((n) => n + 1)}>
                  Reset
                </button>
              </div>
            </fieldset>
          )}
        </div>

        <div className={`panel ${s.controls}`}>
          <fieldset>
            <legend>Make a</legend>
            <div className={s.kinds} role="radiogroup" aria-label="File type">
              {KINDS.map(([x, label, hint]) => (
                <button
                  key={x}
                  type="button"
                  role="radio"
                  aria-checked={kind === x}
                  onClick={() => {
                    setKind(x);
                    // Pictures default to the sharpest; clips to the smoother size a phone can keep up with.
                    setMax(x === "image");
                  }}
                >
                  <b>{label}</b>
                  <small>{hint}</small>
                </button>
              ))}
            </div>
          </fieldset>
          <div className={s.row}>
            {kind !== "image" && clip && (
              <p className={s.hint}>
                This video plays one story from start to finish:{" "}
                {Math.round(clip)} seconds.
              </p>
            )}
            {kind !== "image" && !clip && (
              <label>
                <span>Length</span>
                <select
                  value={secs}
                  onChange={(e) => setSecs(Number(e.target.value))}
                >
                  {[5, 8, 10, 15, 20, 30].map((v) => (
                    <option key={v} value={v}>
                      {v} seconds
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              <span>Quality</span>
              <select
                value={max ? "max" : "std"}
                onChange={(e) => setMax(e.target.value === "max")}
              >
                <option value="max">
                  Highest, {Math.round(shape.w * fileScale(kind, true, shape))}{" "}
                  wide
                </option>
                <option value="std">
                  Standard,{" "}
                  {Math.round(shape.w * fileScale(kind, false, shape))} wide
                  (smoother)
                </option>
              </select>
            </label>
            <label className={s.check}>
              <input
                type="checkbox"
                checked={brand}
                onChange={(e) => setBrand(e.target.checked)}
              />
              <span>Site name and map credits on the file</span>
            </label>
          </div>
          {kind !== "image" && (
            <div className={s.where} role="group" aria-label="Where it is made">
              <button
                type="button"
                aria-pressed={onServer}
                onClick={() => setOnServer(true)}
              >
                <b>On a server</b>
                <small>
                  Finishes even if you close the app. Kept two hours to
                  download.
                </small>
              </button>
              <button
                type="button"
                aria-pressed={!onServer}
                onClick={() => setOnServer(false)}
              >
                <b>On this device</b>
                <small>Stay on this page; it plays as it records.</small>
              </button>
            </div>
          )}
          {kind !== "image" && (
            <p className={s.hint}>
              {onServer
                ? "The server draws every frame at the exact size and basemap you see here, so it comes out smooth at Highest too. It starts within seconds, a short clip takes a few minutes, and you can leave and come back to the list below."
                : "Clips record what the page does while you wait, so they take about as long as they play. Standard is sized so a phone keeps up and the motion stays smooth; Highest is bigger and can look choppier."}
            </p>
          )}

          <div className={s.go}>
            <button
              type="button"
              className={s.make}
              disabled={!ready || !!busy}
              onClick={go}
            >
              {busy
                ? kind !== "image" && onServer
                  ? "Sending…"
                  : "Making…"
                : kind !== "image" && onServer
                  ? `Make the ${kind === "gif" ? "GIF" : "video"} on a server`
                  : `Make the ${kind === "image" ? "picture" : kind === "gif" ? "GIF" : "video"}`}
            </button>
            {busy && !(kind !== "image" && onServer) && (
              <button type="button" onClick={() => (cancel.current = true)}>
                Cancel
              </button>
            )}
          </div>
          {busy && (
            <div
              className={s.bar}
              role="progressbar"
              aria-valuenow={Math.round(busy.p * 100)}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <i style={{ transform: `scaleX(${busy.p})` }} />
              <span>{busy.note}</span>
            </div>
          )}
          {note && (
            <p className={s.note} role="status">
              {note}
            </p>
          )}
        </div>

        {jobs.length > 0 && (
          <div className={`panel ${s.jobs}`}>
            <h3>On the server</h3>
            <ul>
              {jobs.map((j) => {
                const left = minutesLeft(j, clock);
                return (
                  <li key={j.id} data-status={j.status}>
                    <div className={s.jobHead}>
                      <span>
                        <b>{j.label || SCENE_BY_ID.get(j.scene)?.name}</b>
                        <small>
                          {j.kind === "gif" ? "GIF" : "Video"} · {j.secs} s
                          {j.w && j.h ? ` · ${j.w}×${j.h}` : ""}
                          {j.bytes
                            ? ` · ${(j.bytes / 1048576).toFixed(1)} MB`
                            : ""}
                        </small>
                      </span>
                      <em className={s.chip}>{STATUS[j.status]}</em>
                    </div>
                    {j.status === "queued" && (
                      <Starting at={j.created_at} onHere={() => here(j)} />
                    )}
                    {j.status === "working" && (
                      <div
                        className={s.bar}
                        role="progressbar"
                        aria-label={`${j.label} progress`}
                        aria-valuenow={Math.round(j.progress * 100)}
                        aria-valuemin={0}
                        aria-valuemax={100}
                      >
                        <i style={{ transform: `scaleX(${j.progress})` }} />
                        <span>{j.note || "Making it"}</span>
                      </div>
                    )}
                    {j.status === "failed" && (
                      <p className={s.note}>{j.error}</p>
                    )}
                    {j.status === "done" && j.kept && (
                      <p className={s.hint}>Kept until you remove it.</p>
                    )}
                    {left != null && !j.kept && (
                      <p className={s.hint}>
                        Ready for {left} more minute{left === 1 ? "" : "s"}.
                      </p>
                    )}
                    <div className={s.pills}>
                      {j.status === "done" && (
                        <button type="button" onClick={() => fetchJob(j)}>
                          Download
                        </button>
                      )}
                      {j.status === "done" && (
                        <button
                          type="button"
                          aria-pressed={j.kept}
                          onClick={() => keep(j)}
                        >
                          {j.kept ? "Kept" : "Keep for later"}
                        </button>
                      )}
                      {(j.status === "failed" || j.status === "expired") && (
                        <button type="button" onClick={() => again(j)}>
                          Make it again
                        </button>
                      )}
                      <button type="button" onClick={() => drop(j)}>
                        Remove
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {made && (
          <div className={`panel ${s.result}`}>
            <h3>
              Ready · {made.w}×{made.h} ·{" "}
              {(made.blob.size / 1048576).toFixed(1)} MB
            </h3>
            {made.kind === "video" ? (
              <video src={made.url} controls loop muted playsInline autoPlay />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={made.url} alt={`${def?.name} as a ${made.kind}`} />
            )}
            <div className={s.pills}>
              <button type="button" onClick={share}>
                Share
              </button>
              <button type="button" onClick={download}>
                Download
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
