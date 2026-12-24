"use client";

import { useEffect, useRef, useState } from "react";
import { Wait } from "@/components/ui/Wait";
import { usePlaces } from "@/features/location/usePlaces";
import type { Colors } from "@/lib/colors/pick";
import { forecast } from "./data/feeds";
import { Engine } from "./engine";
import { Still } from "./Still";
import s from "./Newsroom.module.css";

const NONE = {};
/** Two real boards in the colors being edited (Admin → Map & data colors). */
export function LookPreview({
  look,
  colors,
}: {
  look: string;
  colors: Colors;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [engine, setEngine] = useState<Engine | null>(null);
  const { active } = usePlaces();
  const { lat, lon, label } = active ?? {
    lat: 35.319,
    lon: -82.461,
    label: "Hendersonville, NC",
  };
  useEffect(() => {
    let e: Engine | null = null;
    let on = true;
    const place = { lat, lon, label };
    void (async () => {
      const wx = await forecast(place).catch(() => null);
      if (!on || !box.current || !wx) return;
      e = new Engine(
        place,
        wx.place.timeZone,
        "wide",
        look,
        undefined,
        { who: "", role: "", show: "", site: "weather.sswx.space" },
        1024,
      );
      await e.ready(box.current);
      if (!on) return;
      e.want([
        { board: "now", opt: NONE },
        { board: "week", opt: NONE },
      ]);
      setEngine(e);
    })().catch(() => {});
    return () => {
      on = false;
      e?.close();
      setEngine(null);
    };
  }, [look, lat, lon, label]);
  useEffect(() => engine?.setColors(colors), [engine, colors]);
  return (
    <div ref={box} className="grid gap-2">
      {engine ? (
        ["now", "week"].map((b) => (
          <span key={b} className={s.pic}>
            <Still engine={engine} board={b} opt={NONE} wide={720} />
          </span>
        ))
      ) : (
        <Wait as="map" h={200} />
      )}
    </div>
  );
}
