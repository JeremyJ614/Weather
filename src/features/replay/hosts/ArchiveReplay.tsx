"use client";

import { useEffect, useState } from "react";
import { canUnpack } from "@/features/replay/archive/unpack";
import { loadArchive } from "@/features/replay/archive/loadArchive";
import type { Replayable } from "@/features/replay/map/replayable";
import type { ReplayEntry } from "@/features/replay/entries";
import { Replay } from "@/features/replay/Replay";
import { useImmersive } from "@/lib/immersive";
import type { Colors } from "@/lib/colors/pick";

type Loaded = {
  id: string;
  try: number;
  replay?: Replayable;
  error?: string;
};

/** One archive event on the replay screen: a famous event's file, or an NWS day built live. */
export default function ArchiveReplay({
  id,
  entries,
  colors,
  onPick,
  onBack,
}: {
  id: string;
  entries: ReplayEntry[];
  colors: Colors;
  onPick: (e: ReplayEntry) => void;
  onBack: () => void;
}) {
  useImmersive(true);
  const [got, setGot] = useState<Loaded | null>(null);
  const [tries, setTries] = useState(0);
  const auto = entries.find((e) => e.id === id)?.auto ?? false;

  useEffect(() => {
    const ctl = new AbortController();
    loadArchive(
      auto
        ? `/api/archive/auto/${id}`
        : // The packed event is about a sixth of the JSON and parses at once (W4B-1).
          `/archive/${id}.${canUnpack() ? "bin" : "json"}`,
      ctl.signal,
    )
      .then((replay) => setGot({ id, try: tries, replay }))
      .catch((e: Error) => {
        if (e.name !== "AbortError")
          setGot({ id, try: tries, error: e.message });
      });
    return () => ctl.abort();
  }, [id, auto, tries]);

  const ready = got?.id === id && got.try === tries;
  return (
    <Replay
      startCamera="storm"
      replay={ready ? (got.replay ?? null) : null}
      loading={!ready}
      progress={null}
      error={ready ? (got.error ?? null) : null}
      onRetry={() => setTries((n) => n + 1)}
      note={
        !auto
          ? null
          : id < "2026"
            ? "From NOAA's Storm Prediction Center tornado database, drawn on the NWS survey's path wherever one exists."
            : "Added automatically from the NWS survey; it updates when the survey does."
      }
      entries={entries}
      onPick={onPick}
      onBack={onBack}
      backLabel="Archive"
      colors={colors}
    />
  );
}
