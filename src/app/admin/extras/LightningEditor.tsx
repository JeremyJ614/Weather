"use client";

import { useMemo, useState, useTransition } from "react";
import { ALL_PAGES } from "@/lib/nav/registry";
import type { LightningBackdrop } from "@/lib/lightning";
import { saveLightning } from "./actions";

const box =
  "min-h-10 rounded-xl border border-line bg-surface px-3 text-sm text-text";

/**
 * Admin → Extras → Lightning Storm backdrop: pick the pages whose top banner has the storm behind it,
 * and how it looks there. Starts with none; the Lightning Storm itself stays in the Randoms tabs.
 */
export function LightningEditor({ initial }: { initial: LightningBackdrop }) {
  const [v, setV] = useState(initial);
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const pages = useMemo(
    () =>
      ALL_PAGES.filter((p) =>
        p.label.toLowerCase().includes(q.trim().toLowerCase()),
      ).sort((a, b) => a.label.localeCompare(b.label)),
    [q],
  );
  const toggle = (slug: string) =>
    setV((o) => ({
      ...o,
      pages: o.pages.includes(slug)
        ? o.pages.filter((x) => x !== slug)
        : [...o.pages, slug],
    }));
  const range = (
    label: string,
    k: "hue" | "intensity" | "speed",
    min: number,
    max: number,
    step: number,
  ) => (
    <label className="grid gap-1 text-sm text-text">
      <span className="flex justify-between">
        {label}
        <b className="font-mono text-muted">{v[k]}</b>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={v[k]}
        onChange={(e) => setV((o) => ({ ...o, [k]: Number(e.target.value) }))}
      />
    </label>
  );
  return (
    <section className="grid gap-3 rounded-2xl border border-line bg-surface p-4">
      <h2 className="eyebrow">Lightning Storm backdrop</h2>
      <p className="text-sm text-muted">
        The Lightning Storm lives in the Randoms tabs. Tick a page here to put
        it behind that page&apos;s top banner too, under a dark veil so the
        title stays readable. It loads only when the banner is on screen and
        pauses when it isn&apos;t. Nothing is ticked until you choose.
      </p>
      <div className="grid gap-3 sm:grid-cols-3">
        {range("Hue", "hue", 0, 360, 1)}
        {range("Intensity", "intensity", 0.2, 2, 0.05)}
        {range("Speed", "speed", 0.2, 3, 0.05)}
      </div>
      <input
        className={box}
        type="search"
        placeholder="Find a page"
        aria-label="Find a page"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      <ul className="grid max-h-72 gap-1 overflow-y-auto pr-1 sm:grid-cols-2">
        {pages.map((p) => (
          <li key={p.slug}>
            <label className="flex min-h-11 items-center gap-3 rounded-xl px-2 text-sm text-text">
              <input
                type="checkbox"
                className="h-5 w-5"
                checked={v.pages.includes(p.slug)}
                onChange={() => toggle(p.slug)}
              />
              {p.label}
            </label>
          </li>
        ))}
        {pages.length === 0 && (
          <li className="p-2 text-sm text-muted">No page matches.</li>
        )}
      </ul>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="min-h-11 rounded-full border px-5 text-sm font-bold text-accent"
          style={{ borderColor: "var(--lit-line)" }}
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await saveLightning(v);
              setMsg(
                r.error ??
                  `Saved. ${v.pages.length} page${v.pages.length === 1 ? "" : "s"} show it within a minute.`,
              );
            })
          }
        >
          {pending ? "Saving…" : "Save backdrop"}
        </button>
        {v.pages.length > 0 && (
          <button
            type="button"
            className="text-xs text-muted underline"
            onClick={() => setV((o) => ({ ...o, pages: [] }))}
          >
            Clear all
          </button>
        )}
        {msg && (
          <p className="text-sm text-muted" role="status">
            {msg}
          </p>
        )}
      </div>
    </section>
  );
}
