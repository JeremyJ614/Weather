"use client";

import { useEffect, useState } from "react";
import { Gauge, RotateCw } from "lucide-react";
import {
  chooseEffects,
  readEffects,
  readMeasured,
  TIER_KEY,
  type Effects as Choice,
  type Measured,
} from "@/lib/device/effects";
import type { Tier } from "@/lib/device/tier";
import e from "./Effects.module.css";
import s from "./Settings.module.css";

const NAMES: Record<Tier, string> = {
  high: "High",
  mid: "Balanced",
  low: "Light",
};
const LEVELS: { id: Tier; note: string }[] = [
  { id: "high", note: "Blurred glass, glows and every animation." },
  {
    id: "mid",
    note: "Frosted panels instead of live blur. Smoother scrolling.",
  },
  {
    id: "low",
    note: "Still backgrounds and short motion. Easiest on battery.",
  },
];

/** Account Settings → Effects: how much this device draws. Kept on the device, not the account. */
export function Effects() {
  const [now, setNow] = useState<{ pick: Choice; m: Measured | null } | null>(
    null,
  );
  useEffect(() => {
    const t = setTimeout(() =>
      setNow({ pick: readEffects(), m: readMeasured(Date.now()) }),
    );
    return () => clearTimeout(t);
  }, []);
  const choose = (pick: Choice) => {
    chooseEffects(pick, Date.now());
    setNow({ pick, m: readMeasured(Date.now()) });
  };
  const m = now?.m;
  return (
    <section className={s.card} aria-labelledby="fx-h">
      <header>
        <Gauge aria-hidden />
        <h2 id="fx-h">Effects</h2>
        <small>This device only</small>
      </header>
      <button
        type="button"
        className={e.auto}
        aria-pressed={now?.pick === "auto"}
        onClick={() => choose("auto")}
      >
        <i aria-hidden />
        <span>
          <b>Let this device decide</b>
          <small>
            {m
              ? `Measured${m.fps ? ` at ${m.fps} frames a second` : ""}: ${NAMES[m.t]}`
              : "It times how fast it draws once, then remembers."}
          </small>
        </span>
      </button>
      <div className={e.levels} role="group" aria-label="Pick a level yourself">
        {LEVELS.map((l) => (
          <button
            key={l.id}
            type="button"
            aria-pressed={now?.pick === l.id}
            data-now={(now?.pick === "auto" && m?.t === l.id) || undefined}
            onClick={() => choose(l.id)}
          >
            <span className={e.scene} data-level={l.id} aria-hidden>
              <u />
              <u />
              <em />
              <s>
                <q />
                <q />
              </s>
            </span>
            <b>{NAMES[l.id]}</b>
            <small>{l.note}</small>
          </button>
        ))}
      </div>
      {m && (
        <button
          type="button"
          className={s.play}
          onClick={() => {
            try {
              localStorage.removeItem(TIER_KEY);
            } catch {}
            chooseEffects("auto", Date.now());
            location.reload();
          }}
        >
          <RotateCw aria-hidden /> Measure again
        </button>
      )}
    </section>
  );
}
