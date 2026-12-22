"use client";

import { useEffect, useState } from "react";
import type { SceneDef } from "@/features/tv/core";
import { input } from "./parts";
import { inColors } from "@/lib/colors/cv";

type ModelList = {
  cycles: string[];
  params: { key: string; label: string; group: string }[];
};
const lists = new Map<string, Promise<ModelList | null>>();
const listFor = (model: string) => {
  let l = lists.get(model);
  if (!l) {
    l = fetch(inColors(`/api/models/run?model=${model}&n=12`))
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    lists.set(model, l);
  }
  return l;
};
const runName = (c: string) => {
  const d = new Date(
    Date.UTC(+c.slice(0, 4), +c.slice(4, 6) - 1, +c.slice(6, 8), +c.slice(8)),
  );
  return `${d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" })} · ${c.slice(8)}Z`;
};

/** A model screen's field or run, picked from what the model has right now (Fix list #44 item 7). */
export default function ModelPick({
  o,
  value,
  pick,
  className = input,
}: {
  o: NonNullable<SceneDef["opts"]>[number];
  value: string;
  pick: (v: string) => void;
  /** Admin TV styles its own selects; Social Corner passes its own (or none) to match its form. */
  className?: string;
}) {
  const [list, setList] = useState<ModelList | null | "wait">("wait");
  useEffect(() => {
    let live = true;
    listFor(o.model ?? "hrrr").then((l) => live && setList(l));
    return () => {
      live = false;
    };
  }, [o.model]);
  if (list === "wait")
    return (
      <select className={className || undefined} disabled>
        <option>Loading…</option>
      </select>
    );
  if (o.type === "run") {
    const runs = list?.cycles ?? [];
    return (
      <select
        className={className || undefined}
        value={value}
        onChange={(e) => pick(e.target.value)}
      >
        <option value="">Newest run (always)</option>
        {value && !runs.includes(value) && (
          <option value={value}>{runName(value)}</option>
        )}
        {runs.map((c) => (
          <option key={c} value={c}>
            {runName(c)}
          </option>
        ))}
      </select>
    );
  }
  const groups = new Map<string, ModelList["params"]>();
  for (const p of list?.params ?? [])
    groups.set(p.group, [...(groups.get(p.group) ?? []), p]);
  return (
    <select
      className={className || undefined}
      value={value}
      onChange={(e) => pick(e.target.value)}
    >
      {!list?.params.some((p) => p.key === value) && (
        <option value={value}>{value}</option>
      )}
      {[...groups].map(([g, ps]) => (
        <optgroup key={g} label={g}>
          {ps.map((p) => (
            <option key={p.key} value={p.key}>
              {p.label}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}
