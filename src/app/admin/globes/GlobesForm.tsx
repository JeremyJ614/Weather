"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/Button";
import { GLOBE_NAMES, GLOBE_SLOTS, type GlobeChoice } from "@/lib/map/globes";
import { saveGlobes } from "./actions";

const sel = "min-h-10 w-full rounded-xl border border-line bg-bg px-3 text-sm";

export function GlobesForm({ slots }: { slots: Record<string, GlobeChoice> }) {
  const [state, action, pending] = useActionState(saveGlobes, null);
  return (
    <form action={action} className="grid gap-4">
      {GLOBE_SLOTS.map((s) => (
        <section key={s.id} className="panel grid gap-2 p-4">
          <h2 className="font-semibold text-accent">{s.label}</h2>
          {s.only ? (
            <p className="text-xs text-muted">{GLOBE_NAMES[s.only]}</p>
          ) : (
            <select
              name={`g:${s.id}`}
              defaultValue={slots[s.id].globe}
              className={sel}
            >
              {Object.entries(GLOBE_NAMES).map(([id, n]) => (
                <option key={id} value={id}>
                  {n}
                </option>
              ))}
            </select>
          )}
          <select
            name={`l:${s.id}`}
            defaultValue={slots[s.id].look}
            className={sel}
          >
            <option value="dots">Dots look</option>
            <option value="map">Map look</option>
            <option value="merge">Dots + map</option>
          </select>
        </section>
      ))}
      <Button type="submit" variant="primary" disabled={pending}>
        {pending ? "Saving…" : "Save globes"}
      </Button>
      {state?.ok && <p className="text-sm text-accent">{state.ok}</p>}
      {state?.error && <p className="text-sm text-red-400">{state.error}</p>}
    </form>
  );
}
