"use client";

import { useEffect, useState } from "react";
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
  type Vol = {
    id: string;
    radar: string;
    time: string;
    name: string;
    base: string;
  };
  const [live, setLive] = useState<Vol[] | null>(null);
  const [pick, setPick] = useState(0);
  useEffect(() => {
    if (tab !== "Live") return;
    let on = true;
    const pull = () =>
      fetch("/api/stormscope/live")
        .then((r) => r.json())
        .then((d: { volumes: Vol[] }) => on && setLive(d.volumes))
        .catch(() => on && setLive([]));
    pull();
    const t = setInterval(pull, 60_000);
    return () => {
      on = false;
      clearInterval(t);
    };
  }, [tab]);
  const lv = live?.[Math.min(pick, (live?.length ?? 1) - 1)];
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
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
              className="min-h-10 w-full min-w-0 rounded-xl border border-line bg-bg px-3 text-sm"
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
          <Viewer key={e.slug} base={e.base} reflOnly={e.reflOnly} />
        </>
      ) : live && live.length && lv ? (
        <>
          <select
            value={pick}
            onChange={(x) => setPick(Number(x.target.value))}
            className="min-h-10 w-full min-w-0 rounded-xl border border-line bg-bg px-3 text-sm"
          >
            {live.map((v, i) => (
              <option key={v.id} value={i}>
                {v.radar} · {v.time} · {v.name}
              </option>
            ))}
          </select>
          <Viewer key={lv.id} base={lv.base} />
        </>
      ) : (
        <section className="panel grid gap-2 p-4">
          <h2 className="text-lg font-semibold text-accent">Live storms</h2>
          <p className="text-sm text-muted">
            {live === null
              ? "Checking for live scans…"
              : "No live 3D scans right now. One is built for every tornado warning, 2–10 minutes after its radar scan, and the newest 12 stay here."}
          </p>
        </section>
      )}
    </div>
  );
}
