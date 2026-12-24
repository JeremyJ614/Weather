"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { usePlaces } from "@/features/location/usePlaces";
import { rpcDirect } from "@/lib/supabase/direct";
import { orderFor } from "../Globe";
import { sealAll, type SealPlace } from "../globe/seal";
import { tidy } from "../globe/sealed";
import { globePicture } from "../globe/maker";
import type { Colors } from "@/lib/colors/pick";
import { tierColors } from "./tint";
import { Corner } from "./Corner";
import { Reveal } from "./Reveal";
import { isBig, type NewsRow, type Ready } from "./types";

const within = <T,>(p: Promise<T>, ms: number): Promise<T | null> =>
  Promise.race([
    p.catch(() => null),
    new Promise<null>((ok) => setTimeout(() => ok(null), ms)),
  ]);

/** Nothing else is open, playing or full screen, and somebody is looking. */
const clear = () => {
  const d = document.documentElement.dataset;
  return (
    document.visibilityState === "visible" &&
    d.immersive === undefined &&
    d.intro === undefined &&
    !document.fullscreenElement &&
    !document.querySelector("dialog[open], [aria-modal='true']")
  );
};

/**
 * Shows new badges once everything about them is ready: the real sky of the minute they were
 * earned is sealed in and their globes are painted while the member goes on reading. Epic and
 * legendary ones strike first, one after the other; the others wait in the corner.
 */
export function Moments({
  rows,
  onDone,
}: {
  rows: NewsRow[];
  onDone: () => void;
}) {
  const { active } = usePlaces();
  const path = usePathname();
  const [ready, setReady] = useState<Ready[] | null>(null);
  const [open, setOpen] = useState(false);
  const [colors, setColors] = useState<Colors>({});
  const place = useRef<SealPlace | null>(null);
  useEffect(() => {
    place.current = active && {
      label: active.label,
      lat: active.lat,
      lon: active.lon,
    };
  }, [active]);

  useEffect(() => {
    let live = true;
    const ctl = new AbortController();
    const t = setTimeout(async () => {
      const bare = rows.filter((b) => !tidy(b.storm));
      const tint = tierColors();
      const got =
        bare.length && place.current
          ? await within(
              sealAll(
                bare.map((b) => ({ id: b.id, at: b.awarded_at })),
                place.current,
                ctl.signal,
              ),
              6000,
            )
          : null;
      got?.forEach((storm, id) => {
        void rpcDirect("seal_badge", { p_badge: id, p_storm: storm });
      });
      const out: Ready[] = [];
      const wear = await tint;
      for (const b of rows) {
        const sealed = tidy(b.storm) ?? got?.get(b.id) ?? null;
        const { order, own } = orderFor(b, sealed, wear);
        const pic = own ? await within(globePicture(order), 12_000) : null;
        out.push({ ...b, sealed, pic });
      }
      if (!live) return;
      setColors(wear);
      setReady(out);
    }, 200);
    return () => {
      live = false;
      clearTimeout(t);
      ctl.abort();
    };
  }, [rows]);

  // It waits for a quiet moment rather than landing on top of something.
  useEffect(() => {
    if (!ready || open) return;
    const look = () => clear() && setOpen(true);
    const t = setInterval(look, 1200);
    return () => clearInterval(t);
  }, [ready, open]);

  const seen = (ids: string[]) => void rpcDirect("see_badges", { p_ids: ids });
  const big = ready?.filter(isBig) ?? [];
  // The shelf on My Profile already sets new ones down in front of them.
  const small =
    path === "/profile" ? [] : (ready ?? []).filter((b) => !isBig(b));
  const [step, setStep] = useState<"big" | "small">("big");

  useEffect(() => {
    if (!open || !ready) return;
    if (path === "/profile") {
      const there = ready.filter((b) => !isBig(b)).map((b) => b.id);
      if (there.length) seen(there);
    }
  }, [open, ready, path]);
  const finished = open && (step === "small" || !big.length) && !small.length;
  useEffect(() => {
    if (finished) onDone();
  }, [finished, onDone]);

  if (!open || !ready) return null;
  if (step === "big" && big.length)
    return (
      <Reveal
        badges={big}
        colors={colors}
        onShow={(b) => seen([b.id])}
        onDone={() => setStep("small")}
      />
    );
  if (small.length)
    return (
      <Corner
        badges={small}
        colors={colors}
        onShow={(l) => seen(l)}
        onDone={onDone}
      />
    );
  return null;
}
