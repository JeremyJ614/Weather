"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { EVENTS } from "@/features/stormscope/events";

const Viewer = dynamic(
  () => import("@/features/stormscope/Viewer").then((m) => m.Viewer),
  { ssr: false },
);

const TABS = ["History", "Live"] as const;
const pill =
  "min-h-9 rounded-full border border-line px-4 text-xs font-bold aria-pressed:border-[var(--lit-line)] aria-pressed:bg-[var(--lit)] aria-pressed:text-accent";

export function ScopeView() {
  const [tab, setTab] = useState<(typeof TABS)[number]>("History");
  const [ev, setEv] = useState(EVENTS[0].slug);
  const e = EVENTS.find((x) => x.slug === ev) ?? EVENTS[0];
  return (
    <div className="grid gap-4">
      <div className="flex gap-2" role="tablist">
        {TABS.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={t === tab}
            aria-pressed={t === tab}
            className={pill}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </div>
      {tab === "History" ? (
        <>
          {EVENTS.length > 1 && (
            <select
              value={ev}
              onChange={(x) => setEv(x.target.value)}
              className="min-h-10 rounded-xl border border-line bg-bg px-3 text-sm"
            >
              {EVENTS.map((x) => (
                <option key={x.slug} value={x.slug}>
                  {x.name} · {x.when}
                </option>
              ))}
            </select>
          )}
          <section className="panel grid gap-1 p-4">
            <h2 className="text-lg font-semibold text-accent">{e.name}</h2>
            <p className="text-xs text-muted">
              {e.when} · {e.radar} · {e.rating}
            </p>
            <p className="text-sm">{e.summary}</p>
          </section>
          <Viewer key={e.slug} base={e.base} />
        </>
      ) : (
        <section className="panel grid gap-2 p-4">
          <h2 className="text-lg font-semibold text-accent">Live storms</h2>
          <p className="text-sm text-muted">
            Live 3D scans are built 2–4 minutes after a tornado warning&apos;s
            radar scan. No live volumes are available yet: this part switches on
            with the build pipeline (StormScope phase 2), and none will show
            while no tornado warnings are in effect.
          </p>
        </section>
      )}
    </div>
  );
}
