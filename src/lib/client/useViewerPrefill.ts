"use client";

import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/browser";

export type Prefill = { name: string; email: string };
const NONE: Prefill = { name: "", email: "" };

/**
 * The signed-in reader's name and email for a form's first fields. Pages that guests and members
 * share are cached for everyone, so who is reading is looked up here, after the page is up.
 */
export function useViewerPrefill(): Prefill {
  const [me, setMe] = useState<Prefill>(NONE);
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const { data } = await supabaseBrowser().auth.getSession();
        if (!data.session) return;
        const r = await fetch("/api/me", { cache: "no-store" });
        const v = r.ok ? ((await r.json()) as { name?: string | null }) : {};
        if (live)
          setMe({
            name: v.name ?? "",
            email: data.session.user.email ?? "",
          });
      } catch {
        // A form that opens empty is fine.
      }
    })();
    return () => {
      live = false;
    };
  }, []);
  return me;
}
