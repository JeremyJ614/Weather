"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useViewer } from "@/features/account/useViewer";
import type { Track, WarnPoly } from "@/lib/history/data";
import { loadCampaign, saveCampaign } from "./campaign-actions";

/**
 * Campaigns (Fix list #44, 3rd round, item 2; founder only): a running collection of tracks and
 * warnings picked across any years, dates, states and filters. Everything picked stays on both
 * maps until it's taken off, and saves itself to the founder's account as it changes.
 */
export type Campaign = {
  id: string;
  name: string;
  tracks: Track[];
  warnings: WarnPoly[];
};
type Save = "saved" | "saving" | "error";
type Ctx = {
  /** Only the founder sees campaigns; everyone else gets the page as it always was. */
  founder: boolean;
  active: Campaign | null;
  save: Save;
  hasTrack: (t: Track) => boolean;
  hasWarn: (w: WarnPoly) => boolean;
  toggleTrack: (t: Track, on?: boolean) => void;
  toggleWarn: (w: WarnPoly, on?: boolean) => void;
  start: (name: string) => Promise<string | null>;
  open: (id: string) => Promise<void>;
  rename: (name: string) => void;
  end: () => void;
  clearAll: () => void;
};

export const trackKey = (t: Track) => `${t.date}|${t.d}`;
export const warnKey = (w: WarnPoly) => `${w.date}|${w.kind}|${w.d}`;
const STORE = "sswx-campaign";
const get = () => {
  try {
    return localStorage.getItem(STORE);
  } catch {
    return null;
  }
};
const put = (id: string | null) => {
  try {
    if (id) localStorage.setItem(STORE, id);
    else localStorage.removeItem(STORE);
  } catch {}
};

const NONE: Ctx = {
  founder: false,
  active: null,
  save: "saved",
  hasTrack: () => false,
  hasWarn: () => false,
  toggleTrack: () => {},
  toggleWarn: () => {},
  start: async () => null,
  open: async () => {},
  rename: () => {},
  end: () => {},
  clearAll: () => {},
};
const C = createContext<Ctx>(NONE);
export const useCampaign = () => useContext(C);

export function CampaignProvider({ children }: { children: ReactNode }) {
  const viewer = useViewer();
  const founder = Boolean(viewer.roles?.includes("founder"));
  const [active, setActive] = useState<Campaign | null>(null);
  const [save, setSave] = useState<Save>("saved");
  // Content edits bump `rev`; a rename or a load doesn't save twice.
  const [rev, setRev] = useState(0);
  const latest = useRef<Campaign | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  useEffect(() => {
    latest.current = active;
  }, [active]);

  // Reopens the campaign that was open last time on this device.
  useEffect(() => {
    if (!founder) return;
    const id = get();
    if (!id) return;
    let live = true;
    loadCampaign(id)
      .then((c) => {
        if (!live) return;
        if (c)
          setActive({
            id: c.id,
            name: c.name,
            tracks: c.tracks,
            warnings: c.warnings,
          });
        else put(null);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [founder]);

  // Saves a second after the last change, one save at a time, always the newest picks.
  useEffect(() => {
    if (!rev) return;
    const t = setTimeout(() => {
      queue.current = queue.current.then(async () => {
        const c = latest.current;
        if (!c) return;
        const r = await saveCampaign(c).catch(() => ({ error: "x" }));
        setSave(r.error ? "error" : "saved");
      });
    }, 900);
    return () => clearTimeout(t);
  }, [rev]);

  const keys = useMemo(
    () => ({
      t: new Set(active?.tracks.map(trackKey)),
      w: new Set(active?.warnings.map(warnKey)),
    }),
    [active],
  );
  const edit = useCallback((f: (c: Campaign) => Campaign) => {
    setActive((c) => (c ? f(c) : c));
    setSave("saving");
    setRev((r) => r + 1);
  }, []);

  const value = useMemo<Ctx>(
    () =>
      founder
        ? {
            founder,
            active,
            save,
            hasTrack: (t) => keys.t.has(trackKey(t)),
            hasWarn: (w) => keys.w.has(warnKey(w)),
            toggleTrack: (t, on) =>
              edit((c) => {
                const k = trackKey(t);
                const has = c.tracks.some((x) => trackKey(x) === k);
                const want = on ?? !has;
                if (want === has) return c;
                return {
                  ...c,
                  tracks: want
                    ? [...c.tracks, t]
                    : c.tracks.filter((x) => trackKey(x) !== k),
                };
              }),
            toggleWarn: (w, on) =>
              edit((c) => {
                const k = warnKey(w);
                const has = c.warnings.some((x) => warnKey(x) === k);
                const want = on ?? !has;
                if (want === has) return c;
                return {
                  ...c,
                  warnings: want
                    ? [...c.warnings, w]
                    : c.warnings.filter((x) => warnKey(x) !== k),
                };
              }),
            // The row is made up front, so every later save updates that one row.
            start: async (name) => {
              const r = await saveCampaign({
                id: null,
                name,
                tracks: [],
                warnings: [],
              });
              if (!r.id) return r.error ?? "It couldn't be started.";
              setActive({
                id: r.id,
                name: name.trim() || "Campaign",
                tracks: [],
                warnings: [],
              });
              setSave("saved");
              put(r.id);
              return null;
            },
            open: async (id) => {
              const c = await loadCampaign(id);
              if (!c) return;
              setActive({
                id: c.id,
                name: c.name,
                tracks: c.tracks,
                warnings: c.warnings,
              });
              setSave("saved");
              put(c.id);
            },
            rename: (name) => edit((c) => ({ ...c, name })),
            end: () => {
              setActive(null);
              put(null);
            },
            clearAll: () => edit((c) => ({ ...c, tracks: [], warnings: [] })),
          }
        : NONE,
    [founder, active, save, keys, edit],
  );
  return <C.Provider value={value}>{children}</C.Provider>;
}
