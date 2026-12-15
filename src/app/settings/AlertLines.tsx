"use client";

import { Dial } from "@/components/fx/Dial";
import { BarbSlider } from "@/components/fx/BarbSlider";
import { setLines, useLines } from "@/features/fx/lines";
import { useUnits } from "@/features/units/store";
import { tempWord } from "@/lib/fx/dial";
import { fToC } from "@/lib/units";
import s from "./Settings.module.css";

/** Your two alert lines: a high temperature and a wind speed. The Daily Brief checks them. */
export function AlertLines() {
  const lines = useLines();
  const u = useUnits();
  const metric = u === "metric";
  const toDisplay = (f: number) => Math.round(metric ? fToC(f) : f);
  const toF = (v: number) => (metric ? (v * 9) / 5 + 32 : v);
  return (
    <div className={s.lines}>
      <div className={s.line}>
        {lines.tempF === null ? (
          <button
            type="button"
            className={s.lineAdd}
            onClick={() => setLines({ tempF: 90 })}
          >
            Set a high temperature line
          </button>
        ) : (
          <>
            <Dial
              value={toDisplay(lines.tempF)}
              min={metric ? -18 : 0}
              max={metric ? 49 : 120}
              onChange={(v) => setLines({ tempF: Math.round(toF(v)) })}
              unit="°"
              eyebrow="Alert me above"
              word={tempWord(lines.tempF)}
              label={`Alert me when the temperature goes above, in degrees ${metric ? "Celsius" : "Fahrenheit"}`}
            />
            <button
              type="button"
              className={s.lineClear}
              onClick={() => setLines({ tempF: null })}
            >
              Remove this line
            </button>
          </>
        )}
      </div>
      <div className={s.line}>
        {lines.windKt === null ? (
          <button
            type="button"
            className={s.lineAdd}
            onClick={() => setLines({ windKt: 35 })}
          >
            Set a wind line
          </button>
        ) : (
          <>
            <BarbSlider
              value={lines.windKt}
              onChange={(kt) => setLines({ windKt: kt })}
              label="Alert me when the wind goes above, in knots"
            />
            <button
              type="button"
              className={s.lineClear}
              onClick={() => setLines({ windKt: null })}
            >
              Remove this line
            </button>
          </>
        )}
      </div>
    </div>
  );
}
