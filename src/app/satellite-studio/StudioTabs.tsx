"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { StudioView } from "./StudioView";
import { useUrlParam } from "@/lib/client/useUrlParam";
import s from "./Studio.module.css";

// The true color tools (two maps, a date picker) load only when someone opens them.
const TrueColor = dynamic(
  () => import("./TrueColor").then((m) => m.TrueColor),
  {
    ssr: false,
    loading: () => <p className={s.muted}>Loading the true color view…</p>,
  },
);

/** Live GOES-19 first; true color for any day is one tap away. */
export function StudioTabs() {
  const asked = useUrlParam("view") === "true-color";
  const [picked, setPicked] = useState<"live" | "color" | null>(null);
  const tab = picked ?? (asked ? "color" : "live");
  return (
    <div className="grid gap-4">
      <div
        className={s.pills}
        role="tablist"
        aria-label="Satellite Studio view"
      >
        {(
          [
            ["live", "Live GOES-19"],
            ["color", "True color, any day"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setPicked(id)}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === "live" ? <StudioView /> : <TrueColor />}
    </div>
  );
}
