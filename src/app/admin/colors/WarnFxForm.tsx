"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/Button";
import { FxLayers } from "@/features/maps/WarnPolys";
import { LIVE } from "@/lib/fx/liveInfo";
import { PAGES, type SiteFx } from "@/lib/warnfx";
import { saveWarnFx } from "./actions";
import s from "./Colors.module.css";

const SAMPLE = [
  { c: "#5b5ea6", k: "tor" as const, d: "M14 14 L96 10 L104 62 L20 68 Z" },
  { c: "#ffa500", k: "svr" as const, d: "M120 12 L204 16 L198 66 L126 60 Z" },
  { c: "#00a860", k: "ffw" as const, d: "M226 14 L292 12 L288 64 L232 66 Z" },
];

/**
 * The owner's motion switches: the warning glow (pages, pace and strength, with a live preview)
 * and every live component. All are on unless switched off here; visitors have no switch.
 */
export function WarnFxForm({
  site,
  colors,
}: {
  site: SiteFx;
  colors: Record<string, string>;
}) {
  const [on, setOn] = useState(site.on);
  const [speed, setSpeed] = useState(site.speed);
  const [strength, setStrength] = useState(site.strength);
  const [state, action, pending] = useActionState(saveWarnFx, null);
  return (
    <details className={s.group}>
      <summary>
        <b>Live components and warning glow</b>
        <em>
          {LIVE.filter((l) => site.live[l.id]).length + (site.on ? 1 : 0)} of{" "}
          {LIVE.length + 1} on
        </em>
      </summary>
      <form action={action} className={s.form}>
        <p className={s.note}>
          Everything here is on for every visitor until you switch it off. Only
          you can change it; each one still stays still for visitors whose
          device asks for reduced motion. First, the glow inside tornado, severe
          thunderstorm and flash flood warnings.
        </p>
        <svg
          viewBox="0 0 306 78"
          role="img"
          aria-label="Preview of the three warning effects"
          style={{
            width: "100%",
            maxWidth: 460,
            background: "#05080f",
            borderRadius: 12,
          }}
        >
          {SAMPLE.map((p) => (
            <path key={p.k} d={p.d} fill={p.c} fillOpacity={0.85} />
          ))}
          {on && (
            <FxLayers
              polys={SAMPLE}
              colors={colors}
              speed={speed}
              strength={strength}
            />
          )}
        </svg>
        <label className={s.row}>
          <input
            type="checkbox"
            name="on"
            checked={on}
            onChange={(e) => setOn(e.target.checked)}
          />
          <span className={s.label}>Warning glow on across the site</span>
        </label>
        {PAGES.map((p) => (
          <label key={p.id} className={s.row}>
            <input
              type="checkbox"
              name={`page:${p.id}`}
              defaultChecked={!site.offPages.includes(p.id)}
              disabled={!on}
            />
            <span className={s.label}>{p.label}</span>
          </label>
        ))}
        <label className={s.row}>
          <span className={s.label}>Seconds for one breath ({speed})</span>
          <input
            type="range"
            name="speed"
            min={2}
            max={12}
            step={0.5}
            value={speed}
            onChange={(e) => setSpeed(Number(e.target.value))}
          />
        </label>
        <label className={s.row}>
          <span className={s.label}>Glow strength ({strength}%)</span>
          <input
            type="range"
            name="strength"
            min={10}
            max={100}
            step={5}
            value={strength}
            onChange={(e) => setStrength(Number(e.target.value))}
          />
        </label>
        <p className={s.note}>Live components</p>
        {LIVE.map((l) => (
          <label key={l.id} className={s.row}>
            <input
              type="checkbox"
              name={`live:${l.id}`}
              defaultChecked={site.live[l.id]}
            />
            <span className={s.label}>
              {l.label}
              <small className={s.note}> {l.hint}</small>
            </span>
          </label>
        ))}
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "Saving…" : "Save live components"}
        </Button>
        {state && (
          <p className={state.error ? s.err : s.ok} role="status">
            {state.error ?? state.ok}
          </p>
        )}
      </form>
    </details>
  );
}
