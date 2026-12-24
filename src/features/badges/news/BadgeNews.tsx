"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useViewer } from "@/features/account/useViewer";
import { useDesign } from "@/features/designs/Designs";
import { pollWhileVisible } from "@/lib/client/poll";
import { rpcDirect } from "@/lib/supabase/direct";
import { EARNED } from "./earned";
import type { Moments as M } from "./Moments";
import type { NewsRow } from "./types";

const KEY = "sswx-badge-news";
const EVERY = 30 * 60_000;
/** Pages where nothing should come up: work, sign in, checkout, and pages shown in frames. */
const QUIET =
  /^\/(admin|tv|tv-render|login|signup|join|welcome|embed|screens|auth|preview)(\/|$)/;

const last = () => {
  try {
    return Number(localStorage.getItem(KEY)) || 0;
  } catch {
    return 0;
  }
};

/**
 * Looks for badges the member has just earned: every half hour, and right after something that
 * can earn one. The browser asks the database itself, so it costs no server time; everything
 * that shows them is loaded only when there is one.
 */
export function BadgeNews() {
  const { signedIn, lens } = useViewer();
  const on = useDesign("badge-news") === "show" && signedIn && !lens;
  const quiet = QUIET.test(usePathname() ?? "");
  const [rows, setRows] = useState<NewsRow[]>([]);
  const [Moments, setMoments] = useState<typeof M | null>(null);
  const shown = useRef<string[]>([]);
  const next = useRef<NewsRow[]>([]);
  const any = rows.length > 0;
  const done = useCallback(() => {
    shown.current = next.current.map((x) => x.id);
    setRows(next.current);
    next.current = [];
  }, []);

  useEffect(() => {
    if (!on || document.documentElement.dataset.embed) return;
    let live = true;
    let soon: ReturnType<typeof setTimeout>;
    const ask = async () => {
      const r = await rpcDirect<NewsRow[]>("badge_news");
      if (!r || !live) return;
      try {
        localStorage.setItem(KEY, String(Date.now()));
      } catch {
        /* private mode: it asks a little more often */
      }
      const got = r.data ?? [];
      if (!shown.current.length) {
        shown.current = got.map((x) => x.id);
        setRows(got);
      } else
        // Earned while another one is on screen: it comes up after.
        next.current = got.filter((x) => !shown.current.includes(x.id));
    };
    const due = () => {
      if (Date.now() - last() >= EVERY) void ask();
    };
    const now = () => {
      clearTimeout(soon);
      soon = setTimeout(ask, 900);
    };
    // The page comes first.
    const first = setTimeout(due, 6000);
    const stop = pollWhileVisible(due, 5 * 60_000, { immediate: false });
    addEventListener(EARNED, now);
    return () => {
      live = false;
      clearTimeout(first);
      clearTimeout(soon);
      stop();
      removeEventListener(EARNED, now);
    };
  }, [on]);

  useEffect(() => {
    if (!any) return;
    let live = true;
    import("./Moments")
      .then((m) => live && setMoments(() => m.Moments))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [any]);

  if (!on || quiet || !any || !Moments) return null;
  return <Moments key={rows[0].id} rows={rows} onDone={done} />;
}
