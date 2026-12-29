"use client";

import { Wait } from "@/components/ui/Wait";
import dynamic from "next/dynamic";
import Link from "@/components/IntentLink";
import { useCallback, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Map as MapIcon, Pencil, Plus, Trash2 } from "lucide-react";
import { EF_COLORS } from "@/lib/colors/ef";
import { pick, type Colors } from "@/lib/colors/pick";
import type { ReplayEntry } from "@/features/replay/entries";
import { DEFAULTS as REPLAY } from "@/features/replay/palette";
import { KIND, type ReportKind } from "@/lib/warnings/reports";
import type { ChaseFacts } from "./stats";
import type { StoredChase } from "@/features/replay/chaselog/codec";
import { RouteSketch } from "./RouteSketch";
import { useChaseSummaries } from "./useChaseSummaries";
import { dateRange } from "@/features/replay/import/drives";
import s from "./ChaseLog.module.css";

const loading = () => <Wait as="list" h={400} />;
const ChaseImport = dynamic(
  () => import("./ChaseImport").then((m) => m.ChaseImport),
  { ssr: false, loading },
);
const ChaseEdit = dynamic(
  () => import("./ChaseEdit").then((m) => m.ChaseEdit),
  { ssr: false, loading },
);
// Season stats read each chase's track once; only the signed in log needs them.
const SeasonWrapped = dynamic(
  () => import("./SeasonWrapped").then((m) => m.SeasonWrapped),
  { ssr: false },
);
// Every route on one map; the map library loads only when the card is opened.
const SeasonMap = dynamic(
  () => import("./SeasonMap").then((m) => m.SeasonMap),
  {
    ssr: false,
    loading: () => <p className={s.small}>Loading the map…</p>,
  },
);
const ChaseReplay = dynamic(
  () => import("@/features/replay/hosts/ChaseReplay"),
  {
    ssr: false,
    loading: () => <div className={s.cover}>Loading the replay…</div>,
  },
);

export type ChaseRow = {
  id: string;
  title: string;
  day: string;
  /** The first and last dates of a chase that ran over several days. */
  day_from?: string | null;
  day_to?: string | null;
  miles: number;
  tornadoes: number;
  strongest: string | null;
  /** The summary saved with the chase (W4B-17); absent on chases saved before it, measured once on open. */
  duration_min?: number | null;
  bbox?: number[] | null;
  sketch?: string | null;
  facts?: ChaseFacts | null;
};

export const LIMIT = 30;

export function ChaseLogView({
  chases: initial,
  signedIn,
  colors,
}: {
  chases: ChaseRow[];
  signedIn: boolean;
  colors: Colors;
}) {
  const router = useRouter();
  const path = usePathname();
  const open = useSearchParams().get("c");
  const [chases, setChases] = useState(initial);
  const [adding, setAdding] = useState(false);
  // A saved chase being changed: its name and times, or (with `stored`) the route itself.
  const [editing, setEditing] = useState<{
    row: ChaseRow;
    stored?: StoredChase;
  } | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  const [confirm, setConfirm] = useState<string | null>(null);
  const routeColor = pick(colors, "replay:track:done", REPLAY.track.done);
  const ef = (k: string) =>
    pick(colors, `ef:${k}`, EF_COLORS[k] ?? EF_COLORS.EFU);

  const { sums, failed } = useChaseSummaries(chases);
  const sketches = useMemo(
    () =>
      Object.fromEntries(Object.entries(sums).map(([id, v]) => [id, v.sketch])),
    [sums],
  );
  const colorOf = useCallback(
    (c: ChaseRow) =>
      c.strongest
        ? pick(
            colors,
            `ef:${c.strongest}`,
            EF_COLORS[c.strongest] ?? EF_COLORS.EFU,
          )
        : pick(colors, "replay:track:done", REPLAY.track.done),
    [colors],
  );
  const facts = useMemo(
    () =>
      Object.fromEntries(Object.entries(sums).map(([id, v]) => [id, v.facts])),
    [sums],
  );
  const entries = useMemo<ReplayEntry[]>(
    () =>
      chases.map((c) => ({
        id: c.id,
        kind: "chase" as const,
        title: c.title,
        subtitle: `${Math.round(c.miles)} mi`,
        count: c.tornadoes,
        strongest: c.strongest ?? undefined,
        date: c.day,
      })),
    [chases],
  );

  if (!signedIn)
    return (
      <section className={s.panel}>
        <h2>Your chases, replayed</h2>
        <p className={s.small}>
          Sign in to keep your chase log. Your chases are saved to your account
          and only you can see them.
        </p>
        <Link href="/login?next=/chasing-log" className={s.primary}>
          Sign in
        </Link>
      </section>
    );

  const go = (id: string) =>
    router.push(`${path}?c=${encodeURIComponent(id)}`, { scroll: false });

  const remove = async (id: string) => {
    // Loaded on demand: the Supabase client would otherwise ride on every visit.
    const { supabaseBrowser } = await import("@/lib/supabase/browser");
    const { error } = await supabaseBrowser()
      .from("chases")
      .delete()
      .eq("id", id);
    if (!error) setChases((list) => list.filter((c) => c.id !== id));
    setConfirm(null);
  };

  const byDay = (list: ChaseRow[]) =>
    [...list].sort((a, b) => b.day.localeCompare(a.day));
  const paint = {
    ef,
    report: (k: string) =>
      pick(colors, `report:${k}`, KIND[k as ReportKind]?.color ?? "#888"),
    route: routeColor,
  };
  const changed = (row: ChaseRow) => {
    setChases((list) =>
      byDay(list.map((c) => (c.id === row.id ? { ...c, ...row } : c))),
    );
    setEditing(null);
  };

  if (editing)
    return (
      <div className={s.wrap}>
        {editing.stored ? (
          <ChaseImport
            {...paint}
            edit={{ row: editing.row, stored: editing.stored }}
            onCancel={() => setEditing({ row: editing.row })}
            onSaved={changed}
          />
        ) : (
          <ChaseEdit
            row={editing.row}
            color={routeColor}
            onCancel={() => setEditing(null)}
            onSaved={changed}
            onRoute={(stored) => setEditing({ row: editing.row, stored })}
          />
        )}
      </div>
    );

  return (
    <div className={s.wrap}>
      {chases.length > 0 && !adding && (
        <SeasonWrapped chases={chases} facts={facts} failed={failed} ef={ef} />
      )}
      {chases.length > 0 && !adding && (
        <section className={s.mapCard}>
          <button
            type="button"
            className={s.mapToggle}
            aria-expanded={mapOpen}
            onClick={() => setMapOpen((v) => !v)}
          >
            <MapIcon className="size-5" aria-hidden />
            <span>
              <b>Season map</b>
              <small>Every chase route on one map</small>
            </span>
          </button>
          {mapOpen && (
            <SeasonMap
              chases={chases}
              sketches={sketches}
              colorOf={colorOf}
              onPick={go}
            />
          )}
        </section>
      )}
      {adding ? (
        <ChaseImport
          {...paint}
          onCancel={() => setAdding(false)}
          onSaved={(row) => {
            setAdding(false);
            setChases((list) => byDay([row, ...list]));
            go(row.id);
          }}
        />
      ) : (
        <button
          type="button"
          className={s.add}
          disabled={chases.length >= LIMIT}
          onClick={() => setAdding(true)}
        >
          <Plus className="size-5" aria-hidden />
          {chases.length >= LIMIT
            ? `Your log is full (${LIMIT} chases)`
            : "Add a chase"}
        </button>
      )}

      {chases.length === 0 && !adding && (
        <p className={s.small}>
          No chases yet. Add the GPS track from a chase day and it replays on
          the map with every tornado the NWS surveyed near your route, your
          closest approach, the warnings you drove through, and a 3D chase
          camera.
        </p>
      )}

      <ul className={s.list}>
        {chases.map((c) => (
          <li key={c.id} className={s.item}>
            <button type="button" className={s.row} onClick={() => go(c.id)}>
              <span
                className={s.rating}
                style={
                  c.strongest
                    ? { borderColor: ef(c.strongest), color: ef(c.strongest) }
                    : undefined
                }
              >
                {c.strongest ?? "—"}
              </span>
              <span className={s.rowMain}>
                <b>{c.title}</b>
                <small>
                  {dateRange(c.day_from ?? c.day, c.day_to ?? c.day, "long")} ·{" "}
                  {Math.round(c.miles)} mi · {c.tornadoes}{" "}
                  {c.tornadoes === 1 ? "tornado" : "tornadoes"}
                </small>
              </span>
              <RouteSketch
                sketch={sums[c.id]?.sketch ?? c.sketch}
                color={c.strongest ? ef(c.strongest) : routeColor}
              />
            </button>
            {confirm === c.id ? (
              <span className={s.confirm}>
                <button type="button" onClick={() => void remove(c.id)}>
                  Delete
                </button>
                <button type="button" onClick={() => setConfirm(null)}>
                  Keep
                </button>
              </span>
            ) : (
              <span className={s.tools}>
                <button
                  type="button"
                  aria-label={`Edit ${c.title}`}
                  onClick={() => {
                    setEditing({ row: c });
                    window.scrollTo({ top: 0 });
                  }}
                >
                  <Pencil className="size-4" aria-hidden />
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${c.title}`}
                  onClick={() => setConfirm(c.id)}
                >
                  <Trash2 className="size-4" aria-hidden />
                </button>
              </span>
            )}
          </li>
        ))}
      </ul>
      {chases.length > 0 && (
        <p className={s.small}>
          {chases.length} of {LIMIT} chases. Tracks are thinned to their key
          points when saved, so a full log stays small.
        </p>
      )}

      {open && entries.some((e) => e.id === open) && (
        <ChaseReplay
          id={open}
          entries={entries}
          colors={colors}
          onPick={(e) =>
            router.replace(`${path}?c=${encodeURIComponent(e.id)}`, {
              scroll: false,
            })
          }
          onBack={() => router.replace(path, { scroll: false })}
        />
      )}
    </div>
  );
}
