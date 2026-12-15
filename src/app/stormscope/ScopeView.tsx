"use client";

import { pollWhileVisible } from "@/lib/client/poll";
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
const select =
  "min-h-10 w-full min-w-0 rounded-xl border border-line bg-bg px-3 text-sm";

type Vol = {
  id: string;
  radar: string;
  time: string;
  name: string;
  base: string;
  keep?: boolean;
};

const utc = (t: string) =>
  new Date(t.replace(" ", "T").replace(/Z?$/, "Z")).toLocaleString([], {
    dateStyle: "medium",
    timeStyle: "short",
  });

/**
 * StormScope: History (famous tornadoes at their peak, plus scans the owner kept) and Live (a 3D
 * scan for every tornado warning and every scan the owner loads). `?scan=<id>` opens one scan.
 */
export function ScopeView({ scan }: { scan?: string }) {
  const [tab, setTab] = useState<(typeof TABS)[number] | null>(null);
  /** The History pick; until there is one, a kept scan the link asked for, else the first event. */
  const [ev, setEv] = useState<string | null>(null);
  const [vols, setVols] = useState<Vol[] | null>(null);
  const [pick, setPick] = useState(scan ?? "");
  useEffect(() => {
    let on = true;
    const pull = () =>
      fetch("/api/stormscope/live")
        .then((r) => r.json())
        .then((d: { volumes: Vol[] }) => on && setVols(d.volumes))
        .catch(() => on && setVols([]));
    const stop = pollWhileVisible(pull, 60_000);
    return () => {
      on = false;
      stop();
    };
  }, []);
  const kept = (vols ?? []).filter((v) => v.keep);
  const live = (vols ?? []).filter((v) => !v.keep);
  const linked = vols?.find((v) => v.id === scan);
  const historyKey = ev ?? (linked?.keep ? `k:${linked.id}` : EVENTS[0].slug);
  const k = historyKey.startsWith("k:")
    ? kept.find((v) => `k:${v.id}` === historyKey)
    : null;
  const e = EVENTS.find((x) => x.slug === historyKey) ?? EVENTS[0];
  const lv = live.find((v) => v.id === pick) ?? live[0];
  // A linked scan opens its own tab (History when it was kept).
  const shown = tab ?? (scan && linked && !linked.keep ? "Live" : "History");
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <div className="flex gap-2" role="tablist">
        {TABS.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={t === shown}
            aria-pressed={t === shown}
            className={pill}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </div>
      {shown === "History" ? (
        <>
          <select
            value={historyKey}
            onChange={(x) => setEv(x.target.value)}
            className={select}
            aria-label="Tornado"
          >
            {EVENTS.map((x) => (
              <option key={x.slug} value={x.slug}>
                {x.name} · {x.when}
              </option>
            ))}
            {kept.map((v) => (
              <option key={v.id} value={`k:${v.id}`}>
                {v.name} · {utc(v.time)}
              </option>
            ))}
          </select>
          {k ? (
            <>
              <section className="panel grid gap-1 p-4">
                <h2 className="text-lg font-semibold text-accent">{k.name}</h2>
                <p className="text-xs text-muted">
                  {utc(k.time)} · {k.radar}
                </p>
              </section>
              <Viewer key={k.id} base={k.base} />
            </>
          ) : (
            <>
              <section className="panel grid gap-1 p-4">
                <h2 className="text-lg font-semibold text-accent">{e.name}</h2>
                <p className="text-xs text-muted">
                  {e.when} · {e.radar} · {e.rating}
                </p>
                <p className="text-sm">{e.summary}</p>
              </section>
              <Viewer key={e.slug} base={e.base} reflOnly={e.reflOnly} />
            </>
          )}
        </>
      ) : lv ? (
        <>
          <select
            value={lv.id}
            onChange={(x) => setPick(x.target.value)}
            className={select}
            aria-label="Live scan"
          >
            {live.map((v) => (
              <option key={v.id} value={v.id}>
                {v.radar} · {utc(v.time)} · {v.name}
              </option>
            ))}
          </select>
          <Viewer key={lv.id} base={lv.base} />
        </>
      ) : (
        <section className="panel grid gap-2 p-4">
          <h2 className="text-lg font-semibold text-accent">Live storms</h2>
          <p className="text-sm text-muted">
            {vols === null
              ? "Checking for live scans…"
              : "No live 3D scans right now. One is built for every tornado warning, a few minutes after its radar scan, and the newest 12 stay here."}
          </p>
        </section>
      )}
    </div>
  );
}
