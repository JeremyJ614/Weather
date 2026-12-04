"use client";

import { useEffect, useMemo, useState } from "react";
import { dataFetch, dataUrls, latest } from "@/lib/data/branch";
import {
  lut,
  stops,
  TICKS,
  type CodeTable,
  type Kind,
} from "@/features/sevenday/codes";
import { tvc } from "@/lib/tv/colors";
import { useColors, useScene } from "../core";
import { AlbersPanel } from "./Albers";
import { LegendCard } from "./kit";
import s from "./Albers.module.css";

type Meta = {
  start: string;
  end: string;
  scale: number;
  codes: CodeTable;
  max: { in: number; x: number; y: number; near: string };
  total?: string;
};

/** The last seven days of rain (MRMS) or snow (NOHRSC): the week's total on the tilted national map. */
export default function SevenDay() {
  const ctx = useScene();
  const colors = useColors();
  const kind = (ctx.opt.kind === "snow" ? "snow" : "rain") as Kind;
  const ramp = useMemo(() => stops(kind, colors), [kind, colors]);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [img, setImg] = useState<ImageBitmap | null>(null);
  const [none, setNone] = useState(false);

  useEffect(() => {
    let on = true;
    (async () => {
      const l = await latest();
      if (!l?.[kind]) return on && setNone(true);
      const m = (await (
        await dataFetch(l, `${kind}/meta.json`)
      ).json()) as Meta;
      if (!on) return;
      setMeta(m);
      if (!m.total) return;
      const { buildTotal } = await import("@/features/sevenday/build");
      const f = await buildTotal({
        kind: "total",
        urls: dataUrls(l, `${kind}/${m.total}`),
        lut: lut(m.codes, ramp),
        w: 975 * m.scale,
        h: 610 * m.scale,
      });
      const bmp = await createImageBitmap(f.png);
      if (on) setImg(bmp);
    })()
      .catch(() => on && setNone(true))
      .finally(() => on && ctx.done());
    return () => {
      on = false;
    };
    // The owner's colors are read once per screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);

  const fmt = (v: number) =>
    v >= 10 ? Math.round(v) : Math.round(v * 10) / 10;
  const day = (iso?: string) =>
    iso
      ? new Date(iso).toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
        })
      : "";
  return (
    <div className={s.single}>
      <AlbersPanel
        label={
          meta
            ? `${day(meta.start)} – ${day(meta.end)}`
            : kind === "rain"
              ? "Last 7 days of rain"
              : "Last 7 days of snow"
        }
        deps={[img]}
        draw={(g) => {
          if (img) g.drawImage(img, 0, 0, 975, 610);
          if (meta?.max && meta.max.in > 0) {
            const { x, y } = meta.max;
            g.strokeStyle = tvc(colors, "tv:line");
            g.lineWidth = 2;
            g.shadowColor = tvc(colors, "tv:gold");
            g.shadowBlur = 12;
            g.beginPath();
            g.arc(x, y, 14, 0, Math.PI * 2);
            g.stroke();
            g.shadowBlur = 0;
            g.font = "700 15px system-ui, sans-serif";
            g.fillStyle = tvc(colors, "tv:line");
            g.fillText(`${fmt(meta.max.in)}" ${meta.max.near}`, x + 20, y + 5);
          }
        }}
      />
      {none ? (
        <p className={s.none}>
          The week&apos;s {kind} map isn&apos;t built yet.
        </p>
      ) : (
        <LegendCard
          title={
            kind === "rain" ? "Rain total, inches" : "Snowfall total, inches"
          }
          items={TICKS[kind].map((t) => {
            let c = ramp[0].color;
            for (const r of ramp) if (t >= r.at) c = r.color;
            return { label: `${t}"`, color: c };
          })}
          foot={
            meta?.max
              ? `Most: ${fmt(meta.max.in)}" near ${meta.max.near}`
              : undefined
          }
        />
      )}
    </div>
  );
}
