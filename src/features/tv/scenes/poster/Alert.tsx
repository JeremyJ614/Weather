"use client";

import { useEffect, useMemo, useState } from "react";
import { PRODUCTS, resilientTileUrl } from "@/lib/radar/products";
import { STATE_NAMES } from "@/lib/geo/stateNames";
import { tvc } from "@/lib/tv/colors";
import { feed, useColors, useFeed, useMapScene, useScene } from "../../core";
import { pathRings } from "../kit";
import { alpha, lift } from "../video/clip";
import { ringsOf, type Geo } from "../video/kit";
import {
  advice,
  localClock,
  localDay,
  pickWarning,
  type Warn,
} from "../video/warn";
import {
  face,
  fit,
  heading,
  lay,
  line,
  mixHex,
  out,
  say,
  setIn,
  shade,
  soft,
  tagline,
  type P,
} from "./kit";
import { Poster } from "./Poster";

type Item = Omit<Warn, "tags"> & {
  tags: (string | { label: string; level?: number })[];
  box: [number, number, number, number] | null;
};
type Ring = [number, number][];
const API = "https://api.weather.gov";

/** The exact shape of an alert given by zones: each zone's own outline from the Weather Service. */
async function zoneRings(id: string): Promise<Ring[]> {
  const a = await feed<{ properties: { affectedZones?: string[] } }>(
    `${API}/alerts/${id}`,
    600_000,
  );
  const zones = (a.properties.affectedZones ?? []).slice(0, 16);
  const shapes = await Promise.all(
    zones.map((z) =>
      feed<{ geometry: Geo | null }>(z, 86_400_000).catch(() => null),
    ),
  );
  return shapes.flatMap((s) =>
    s?.geometry ? (ringsOf(s.geometry) as Ring[]) : [],
  );
}

const boxOf = (rings: Ring[]): [number, number, number, number] => {
  const b: [number, number, number, number] = [180, 90, -180, -90];
  for (const r of rings)
    for (const [x, y] of r) {
      b[0] = Math.min(b[0], x);
      b[1] = Math.min(b[1], y);
      b[2] = Math.max(b[2], x);
      b[3] = Math.max(b[3], y);
    }
  return b;
};

/** "WINTER STORM WARNING" over two or three lines, the last word on its own. */
const headline = (event: string) => {
  const w = event.toUpperCase().split(" ");
  const last = w.pop() ?? "";
  const rest = w.join(" ");
  if (rest.length <= 13 || w.length < 2) return [rest, last].filter(Boolean);
  const half = Math.ceil(w.length / 2);
  return [w.slice(0, half).join(" "), w.slice(half).join(" "), last];
};
const left = (ms: number) => {
  const m = Math.max(0, Math.round(ms / 60_000));
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  if (d) return `${d} ${d === 1 ? "DAY" : "DAYS"} ${h} HR`;
  return h ? `${h} HR ${m % 60} MIN` : `${m} MIN`;
};
const nowMs = () => Date.now();

/**
 * Alert of the Hour (upgrade 12.2, zzw9:1): the most dangerous alert in the country right now as a
 * bold poster. Its real shape is cut out of the dark with live radar inside, hazard tape runs
 * across, and the clock counts down for real.
 */
export default function AlertPoster() {
  const ctx = useScene();
  const colors = useColors();
  const kind = String(ctx.opt.kind ?? "auto");
  const { data, failed } = useFeed<{ items: Item[] }>("/api/warnings", 60_000);
  const w = useMemo(
    () =>
      data
        ? (pickWarning(
            data.items as unknown as Warn[],
            kind,
          ) as unknown as Item | null)
        : null,
    [data, kind],
  );
  const drawn = useMemo(() => (w?.d ? pathRings(w.d) : null), [w]);
  const [zones, setZones] = useState<{ id: string; rings: Ring[] } | null>(
    null,
  );
  const id = w && !w.d ? w.id : "";
  useEffect(() => {
    if (!id) return;
    let on = true;
    zoneRings(id)
      .catch(() => [])
      .then((rings) => on && setZones({ id, rings }));
    return () => {
      on = false;
    };
  }, [id]);
  const rings = drawn ?? (zones?.id === id && id ? zones.rings : null);
  const box = useMemo(() => (rings?.length ? boxOf(rings) : null), [rings]);

  useMapScene(
    (kit) => {
      const p = PRODUCTS.find((x) => x.id === "n0q") ?? PRODUCTS[0];
      kit.src("pst-r", {
        type: "raster",
        tiles: [resilientTileUrl(p, Math.floor(nowMs() / 300_000), "")],
        tileSize: 256,
        maxzoom: 8,
      });
      kit.layer({
        id: "pst-r",
        type: "raster",
        source: "pst-r",
        paint: { "raster-opacity": 0.95, "raster-fade-duration": 0 },
      });
      if (!box) return;
      const c = kit.m.getCanvas();
      const r = c.clientHeight / Math.max(1, c.clientWidth);
      const pad =
        r > 1.12
          ? { top: 0.45, bottom: 0.27, left: 0.1, right: 0.1 }
          : r < 0.75
            ? { top: 0.12, bottom: 0.14, left: 0.54, right: 0.06 }
            : { top: 0.47, bottom: 0.27, left: 0.2, right: 0.2 };
      const cam = kit.fit(box, pad);
      const zoom = Math.min(cam.zoom, 9.2);
      kit.shot(
        { center: cam.center, zoom: zoom - 0.35 },
        { center: cam.center, zoom },
        { fixed: true },
      );
    },
    [box],
  );

  const color = lift(w?.color ?? tvc(colors, "tv:vw:breaking"), 0.34);
  const gold = tvc(colors, "tv:gold");
  const text = useMemo(() => {
    if (!w) return null;
    const state = w.states[0] ? (STATE_NAMES[w.states[0]] ?? w.states[0]) : "";
    const places = w.area
      .split(";")
      .map((x) => x.trim().replace(/, [A-Z]{2}$/, ""));
    const where = `${places.slice(0, 2).join(" and ")}${places.length > 2 ? ` and ${places.length - 2} more` : ""}${state ? `, ${state}` : ""}`;
    const day = localDay(w.expires);
    const today = localDay(w.sent) === day;
    return {
      lines: headline(w.event),
      where,
      until: `${today ? "" : `${day} `}${localClock(w.expires, w.headline)}`,
      tags: [
        ...(w.pds ? ["PARTICULARLY DANGEROUS"] : []),
        ...w.tags.map((x) =>
          (typeof x === "string" ? x : x.label).toUpperCase(),
        ),
      ].slice(0, 3),
      act: advice(w.event),
    };
  }, [w]);
  const m = ctx.map as unknown as {
    project: (p: [number, number]) => { x: number; y: number };
  } | null;

  const draw = (p: P) => {
    if (!w || !text) return;
    const { g, W, H, t, wide, tall } = p;
    const all: Ring[] = rings ?? [];
    const trace = () => {
      g.beginPath();
      for (const r of all)
        r.forEach(([lon, lat], i) => {
          const q = m!.project([lon, lat]);
          if (i) g.lineTo(q.x / p.u, q.y / p.u);
          else g.moveTo(q.x / p.u, q.y / p.u);
        });
    };
    // The country goes dark around the alert.
    const dim = soft(t, 0.2, 0.9);
    if (m && all.length) {
      g.save();
      trace();
      g.closePath();
      g.rect(0, 0, W, H);
      g.fillStyle = `rgba(3,5,11,${0.74 * dim})`;
      g.fill("evenodd");
      g.restore();
      const breathe = 0.75 + 0.25 * Math.sin(t * 2.6);
      g.save();
      trace();
      g.lineJoin = "round";
      g.globalAlpha = dim;
      g.shadowColor = color;
      g.shadowBlur = 46 * p.px * breathe;
      g.lineWidth = 11;
      g.strokeStyle = color;
      g.stroke();
      g.shadowBlur = 0;
      g.lineWidth = 3;
      g.strokeStyle = "#fff";
      g.stroke();
      // A bright bead runs round the edge.
      g.lineWidth = 11;
      g.setLineDash([70, 900]);
      g.lineDashOffset = -t * 260;
      g.lineCap = "round";
      g.strokeStyle = "rgba(255,255,255,.85)";
      g.stroke();
      g.restore();
    }
    const M = 64;
    lay(p, "shade", `${wide}`, (q) => {
      if (wide) {
        shade(
          q,
          { x: 0, y: 0, w: W, h: H },
          [
            [0, "rgba(3,4,9,.97)"],
            [0.4, "rgba(3,4,9,.9)"],
            [0.62, "rgba(3,4,9,0)"],
          ],
          "right",
        );
        shade(q, { x: 0, y: H * 0.8, w: W, h: H * 0.2 }, [
          [0, "rgba(3,4,9,0)"],
          [1, "rgba(3,4,9,.9)"],
        ]);
        return;
      }
      const head = tall ? 0.52 : 0.56;
      shade(q, { x: 0, y: 0, w: W, h: H * head }, [
        [0, "rgba(3,4,9,.98)"],
        [0.66, "rgba(3,4,9,.9)"],
        [1, "rgba(3,4,9,0)"],
      ]);
      shade(q, { x: 0, y: H * 0.62, w: W, h: H * 0.38 }, [
        [0, "rgba(3,4,9,0)"],
        [0.4, "rgba(3,4,9,.9)"],
        [1, "rgba(3,4,9,.99)"],
      ]);
    });
    const cw = wide ? W * 0.47 : W - M * 2;
    const deep = mixHex(color, "#000000", 0.42);
    const y0 = heading(p, {
      kick: "The most dangerous alert right now",
      lines: text.lines,
      x: M,
      y: 92,
      w: cw,
      max: wide ? 210 : tall ? 236 : 168,
      accent: gold,
      last: [mixHex(color, "#ffffff", 0.55), color, deep],
      at: 0.25,
    });

    // Hazard tape across the picture, the words running along it.
    const ty = y0 + (tall ? 58 : 44);
    const slide = out(t, 0.95, 0.7);
    if (slide > 0) {
      const th = 58;
      const tw = (wide ? cw + M : W) + 160;
      g.save();
      g.beginPath();
      g.rect(0, 0, wide ? cw + M + 40 : W, H);
      g.clip();
      g.translate(-80 - (1 - slide) * tw, ty);
      g.rotate(-0.024);
      g.fillStyle = color;
      g.shadowColor = "rgba(0,0,0,.7)";
      g.shadowBlur = 26 * p.px;
      g.fillRect(0, 0, tw, th);
      g.shadowBlur = 0;
      g.fillStyle = "rgba(4,5,10,.92)";
      g.fillRect(0, 7, tw, th - 14);
      g.save();
      g.beginPath();
      g.rect(0, 0, tw, th);
      g.clip();
      const word = `${w.event.toUpperCase()}   ◆   UNTIL ${text.until}   ◆   ${text.where.toUpperCase()}   ◆   `;
      g.font = face(p, 700)(32);
      g.letterSpacing = "2.4px";
      const len = g.measureText(word).width;
      g.fillStyle = color;
      g.textBaseline = "middle";
      for (let x = -((t * 58) % len); x < tw; x += len)
        g.fillText(word, x, th / 2 + 2);
      g.restore();
      g.restore();
    }

    // Where, until when, how long that is, and what to do.
    const base = H - 92;
    const px = M;
    const pw = wide ? cw : W - M * 2;
    const up = (i: number) => out(t, 1.25 + i * 0.12, 0.6);
    const row = wide || tall ? 128 : 104;
    const adv = 62;
    const act = up(2);
    g.save();
    g.globalAlpha = act;
    say(p, text.act.big, px, base - 34, { size: 40, color });
    g.font = face(p, 600, "body")(26);
    const small = setIn(
      g,
      text.act.small,
      face(p, 600, "body"),
      { w: pw, h: 34 },
      { max: 27, min: 17 },
    );
    say(p, small.lines[0] ?? "", px, base + 4, {
      size: small.size,
      kind: "body",
      weight: 600,
      color: alpha(p.ink, 0.86),
    });
    g.restore();
    const cy = base - 34 - adv - row;
    const cells: [string, string, string][] = [
      ["In effect until", text.until, p.ink],
      ["Time left", left(Date.parse(w.expires) - nowMs()), color],
    ];
    const gap = 18;
    const bw = (pw - gap) / 2;
    cells.forEach(([label, v, c], i) => {
      const k = up(1 + i * 0.5);
      if (k <= 0) return;
      const x = px + i * (bw + gap);
      g.save();
      g.globalAlpha = k;
      g.translate(0, (1 - k) * 30);
      g.beginPath();
      g.roundRect(x, cy, bw, row, 18);
      g.fillStyle = "rgba(8,11,20,.86)";
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = alpha(i ? color : p.ink, i ? 0.8 : 0.22);
      g.stroke();
      tagline(p, label, x + 24, cy + 38, { size: 19 });
      const f = fit(g, v, face(p), bw - 48, row * 0.52);
      say(p, v, x + 24, cy + row - 24, { size: f, color: c });
      if (i) {
        // How much of its life is left.
        const from = Date.parse(w.sent);
        const to = Date.parse(w.expires);
        const share = Math.min(
          1,
          Math.max(0.02, (to - nowMs()) / Math.max(1, to - from)),
        );
        g.beginPath();
        g.roundRect(
          x + 2,
          cy + row - 8,
          (bw - 4) * share * line(t, 1.6, 0.9),
          6,
          3,
        );
        g.fillStyle = color;
        g.fill();
      }
      g.restore();
    });
    const k = up(0);
    const wh = setIn(
      g,
      text.where,
      face(p, 700),
      { w: pw, h: wide ? 130 : 104 },
      { max: 62, min: 28, lead: 1.02 },
    );
    const wy = cy - 26 - (wh.lines.length - 1) * wh.lead;
    g.save();
    g.globalAlpha = k;
    wh.lines.forEach((l, i) =>
      say(p, l, px, wy + i * wh.lead, { size: wh.size, weight: 700 }),
    );
    // What the office tagged it with.
    let x = px;
    const ly = wy - wh.size * 0.8 - 58;
    text.tags.forEach((q) => {
      g.font = face(p, 700, "mono")(20);
      const tw = g.measureText(q).width + 30;
      if (x + tw > px + pw) return;
      g.beginPath();
      g.roundRect(x, ly, tw, 38, 19);
      g.fillStyle = color;
      g.fill();
      say(p, q, x + 15, ly + 26, {
        size: 20,
        weight: 700,
        kind: "mono",
        color: "#05060c",
      });
      x += tw + 10;
    });
    g.restore();
    tagline(p, `1 of ${data?.items.length ?? 1} active`, W - M, 92, {
      align: "right",
      size: wide ? 24 : 0.01,
      a: soft(t, 0.6, 0.5),
    });
  };

  return (
    <Poster
      ready={!!w && !!ctx.map && (!!rings || failed)}
      draw={draw}
      settle={3}
      words={
        w && text
          ? {
              kick: "The most dangerous alert right now",
              title: w.event,
              sub: `${text.where}. Until ${text.until}.`,
              lines: [...text.tags, text.act.big, text.act.small],
            }
          : null
      }
      empty={
        (data && !w) || (failed && !data) ? (
          <>
            <b>
              {data
                ? "Nothing dangerous right now"
                : "The alerts aren’t answering"}
            </b>
            <span>
              {data
                ? "The Weather Service has no alert of this kind out."
                : "Try again in a minute."}
            </span>
          </>
        ) : undefined
      }
    />
  );
}
