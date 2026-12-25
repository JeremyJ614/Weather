"use client";

import { useMemo, useState } from "react";
import { pick } from "@/lib/colors/registry";
import { seasonNames } from "@/lib/tropical/names";
import { tierOf, windMph } from "@/lib/tropical/style";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useScene } from "../../core";
import { alpha } from "../video/clip";
import {
  GOLD,
  face,
  fit,
  foil,
  glow,
  grain,
  heading,
  lay,
  mixHex,
  out,
  pop,
  rnd,
  say,
  shade,
  soft,
  tagline,
  vignette,
  type Box,
  type G,
  type P,
} from "./kit";
import { Poster } from "./Poster";

type Storm = {
  id: string;
  name: string;
  peakKt: number;
  first: string;
  last: string;
};
type State = "active" | "used" | "retired" | "waiting";
const when = (s: string) =>
  Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8), +s.slice(8, 10));

/** A hurricane from above, painted once: soft bands winding into a clear eye. */
function eye(q: G, x: number, y: number, r: number, tint: string) {
  const z = rnd(41);
  q.save();
  q.globalCompositeOperation = "screen";
  for (let arm = 0; arm < 7; arm++) {
    const a0 = (arm / 7) * Math.PI * 2 + (arm % 2) * 0.2;
    const long = arm % 2 ? 0.72 : 1;
    for (let i = 0; i < 620; i++) {
      const k = Math.pow(z(), 0.8);
      const d = r * (0.1 + k * 0.9 * long);
      const a =
        a0 + Math.log(d / (r * 0.1)) * 1.65 + (z() - 0.5) * (0.5 + k * 0.4);
      const px = x + Math.cos(a) * d;
      const py = y + Math.sin(a) * d;
      const s = r * (0.016 + z() * 0.05) * (0.7 + k * 0.6);
      const f = (1 - k) * 0.24 + 0.06;
      const g = q.createRadialGradient(px, py, 0, px, py, s);
      const c = z() < 0.5 ? "#dbe8ff" : mixHex(tint, "#ffffff", 0.78);
      g.addColorStop(0, alpha(c, f));
      g.addColorStop(1, alpha(c, 0));
      q.fillStyle = g;
      q.fillRect(px - s, py - s, s * 2, s * 2);
    }
  }
  q.restore();
  const hole = q.createRadialGradient(x, y, 0, x, y, r * 0.11);
  hole.addColorStop(0, "rgba(2,5,14,.98)");
  hole.addColorStop(0.6, "rgba(2,5,14,.85)");
  hole.addColorStop(1, "rgba(2,5,14,0)");
  q.fillStyle = hole;
  q.beginPath();
  q.arc(x, y, r * 0.11, 0, 7);
  q.fill();
}

/**
 * Hurricane Name Tracker (upgrade 12.2, zzw9:13): the season's name list as bolted steel plates in
 * front of a turning hurricane. Used names are lit in the color of their strength, one that is out
 * there now glows, waiting ones stay dark, and retired ones are plated in gold.
 */
export default function NamesPoster() {
  const ctx = useScene();
  const colors = useColors();
  const [now] = useState(() => Date.now());
  const year0 = new Date(now).getUTCFullYear();
  const y = Number(ctx.opt.year);
  const year = y >= 2021 && y <= year0 ? y : year0;
  const basin = ctx.opt.basin === "ep" ? "ep" : "al";
  const { data, failed } = useFeed<{ storms: Storm[] }>(
    `/api/tropical/season?year=${year}&basin=${basin}`,
    600_000,
  );
  const rows = useMemo(() => {
    const named = (data?.storms ?? []).filter(
      (s) =>
        s.peakKt >= 34 &&
        !/^(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|unnamed|invest)/i.test(
          s.name,
        ),
    );
    return seasonNames(basin, year, named).map((r) => ({
      ...r,
      state: (!r.storm
        ? "waiting"
        : r.next
          ? "retired"
          : year === year0 && now - when(r.storm.last) < 18 * 3_600_000
            ? "active"
            : "used") as State,
    }));
  }, [data, basin, year, year0, now]);
  const gold = tvc(colors, "tv:gold");
  const used = rows.filter((r) => r.storm);
  const strongest = [...used].sort(
    (a, b) => b.storm!.peakKt - a.storm!.peakKt,
  )[0];
  const canes = used.filter((r) => r.storm!.peakKt >= 64).length;
  const gone = rows.filter((r) => r.state === "retired");
  const live = rows.filter((r) => r.state === "active");
  const next = rows.find((r) => !r.storm);
  const where = basin === "al" ? "Atlantic" : "Eastern Pacific";
  const over = year < year0 || new Date(now).getUTCMonth() === 11;
  const kick = `${year} ${where} hurricane season`;
  const headline = `${used.length} ${used.length === 1 ? "NAME" : "NAMES"} USED`;
  const tail = [
    `${canes} ${canes === 1 ? "became a hurricane" : "became hurricanes"}`,
    gone.length
      ? `${gone.map((r) => r.storm!.name).join(", ")} retired`
      : live.length
        ? `${live.map((r) => r.name).join(" and ")} active now`
        : over
          ? `${rows.length - used.length} never needed`
          : next
            ? `${next.name} is next`
            : "The list ran out",
  ].join(" · ");
  const tint = strongest
    ? pick(
        colors,
        `trop:${tierOf(strongest.storm!.peakKt).key}`,
        tierOf(strongest.storm!.peakKt).color,
      )
    : gold;

  const draw = (p: P) => {
    const { g, W, H, t, wide, tall } = p;
    const M = 64;
    const story = H / W > 1.5;
    const cx = wide ? W * 0.62 : W * 0.5;
    const cy = H * (wide ? 0.56 : 0.6);
    const R = Math.max(W, H) * (wide ? 0.46 : 0.5);
    lay(p, "bg", tint, (q) => {
      shade(q, { x: 0, y: 0, w: W, h: H }, [
        [0, "#08101f"],
        [0.6, "#050a17"],
        [1, "#020409"],
      ]);
      glow(q, cx, cy, R * 1.15, tint, 0.24);
      glow(q, cx, cy, R * 0.8, "#2e66b8", 0.34);
      grain(q, { x: 0, y: 0, w: W, h: H }, 0.3, { sx: 1.7 });
    });
    lay(p, "eye", tint, (q) => eye(q, cx, cy, R, tint), {
      box: { x: cx - R * 1.1, y: cy - R * 1.1, w: R * 2.2, h: R * 2.2 },
      turn: -t * 0.075 - 0.4,
      fade: soft(t, 0, 1),
      scale: 1.12 - 0.12 * out(t, 0, 1.6),
    });
    lay(p, "veil", "", (q) => {
      shade(q, { x: 0, y: 0, w: W, h: H }, [
        [0, "rgba(3,6,14,.86)"],
        [0.26, "rgba(3,6,14,.12)"],
        [0.8, "rgba(3,6,14,.1)"],
        [1, "rgba(3,6,14,.8)"],
      ]);
      vignette(q, W, H, 0.36);
    });
    const hw = wide ? W * 0.31 : W - M * 2;
    const y1 = heading(p, {
      kick,
      lines: wide
        ? [String(used.length), used.length === 1 ? "NAME USED" : "NAMES USED"]
        : [headline],
      x: M,
      y: 92,
      w: hw,
      max: wide ? 290 : 176,
      accent: gold,
    });
    const ts = fit(g, tail, face(p, 700), hw, 46);
    if (wide)
      tail
        .split(" · ")
        .forEach((l, i) =>
          say(p, l, M, y1 + 64 + i * 58, {
            size: fit(g, l, face(p, 700), hw, 48),
            weight: 700,
            color: alpha(p.ink, 0.86),
            a: soft(t, 0.5 + i * 0.12, 0.5),
          }),
        );
    else
      say(p, tail, M, y1 + ts, {
        size: ts,
        weight: 700,
        color: alpha(p.ink, 0.86),
        a: soft(t, 0.5, 0.5),
      });

    const n = rows.length;
    const cols = wide ? 4 : 3;
    const lines = Math.ceil(n / cols);
    const area = wide
      ? { x: W * 0.37, y: 64, w: W * 0.63 - 64, h: H - 64 - 130 }
      : {
          x: M - 14,
          y: y1 + ts + 30,
          w: W - (M - 14) * 2,
          h: H - (y1 + ts + 30) - (story ? 260 : tall ? 142 : 132),
        };
    const gap = wide ? 18 : 14;
    const pw = (area.w - gap * (cols - 1)) / cols;
    const ph = Math.min(
      story ? 150 : 134,
      (area.h - gap * (lines - 1)) / lines,
    );
    const oy = area.y + (area.h - (ph * lines + gap * (lines - 1))) / 2;
    rows.forEach((r, i) => {
      const b: Box = {
        x: area.x + (i % cols) * (pw + gap),
        y: oy + Math.floor(i / cols) * (ph + gap),
        w: pw,
        h: ph,
      };
      const e = out(t, 0.45 + i * 0.045, 0.45);
      if (e <= 0) return;
      const tier = r.storm ? tierOf(r.storm.peakKt) : null;
      const c = tier ? pick(colors, `trop:${tier.key}`, tier.color) : "#5b6b8c";
      const flip = r.storm ? pop(t, 1.15 + i * 0.06, 0.4) : 0;
      const plate = (q: G, on: boolean) => {
        const kind = on ? r.state : "waiting";
        q.save();
        q.shadowColor = "rgba(0,0,0,.75)";
        q.shadowBlur = 16 * p.px;
        q.shadowOffsetY = 8 * p.px;
        q.beginPath();
        q.roundRect(b.x, b.y, b.w, b.h, 13);
        const f = q.createLinearGradient(b.x, b.y, b.x + b.w * 0.4, b.y + b.h);
        if (kind === "retired") {
          f.addColorStop(0, "#fff0c4");
          f.addColorStop(0.32, "#e2b04e");
          f.addColorStop(0.6, "#a8752a");
          f.addColorStop(1, "#5f3d10");
        } else if (kind === "waiting") {
          f.addColorStop(0, "rgba(38,51,82,.6)");
          f.addColorStop(1, "rgba(11,16,32,.66)");
        } else {
          f.addColorStop(0, mixHex(c, "#ffffff", 0.42));
          f.addColorStop(0.5, mixHex(c, "#ffffff", 0.12));
          f.addColorStop(1, mixHex(c, "#050812", 0.24));
        }
        q.fillStyle = f;
        q.fill();
        q.restore();
        q.save();
        q.beginPath();
        q.roundRect(b.x, b.y, b.w, b.h, 13);
        q.clip();
        grain(q, b, kind === "waiting" ? 0.22 : 0.34, { sx: 44, sy: 0.8 });
        const sheen = q.createLinearGradient(0, b.y, 0, b.y + b.h);
        sheen.addColorStop(
          0,
          `rgba(255,255,255,${kind === "waiting" ? 0.07 : 0.3})`,
        );
        sheen.addColorStop(0.48, "rgba(255,255,255,0)");
        q.fillStyle = sheen;
        q.fillRect(b.x, b.y, b.w, b.h);
        q.restore();
        q.beginPath();
        q.roundRect(b.x + 1.5, b.y + 1.5, b.w - 3, b.h - 3, 12);
        q.lineWidth = 2.4;
        q.strokeStyle =
          kind === "waiting"
            ? "rgba(150,176,226,.28)"
            : kind === "retired"
              ? "#ffeab6"
              : mixHex(c, "#ffffff", 0.5);
        q.stroke();
        for (const [ex, ey] of [
          [0, 0],
          [1, 0],
          [0, 1],
          [1, 1],
        ]) {
          q.beginPath();
          q.arc(
            b.x + 14 + ex * (b.w - 28),
            b.y + 14 + ey * (b.h - 28),
            3.6,
            0,
            7,
          );
          q.fillStyle =
            kind === "waiting" ? "rgba(170,192,236,.4)" : "rgba(8,10,18,.62)";
          q.fill();
        }
        const nm = r.name.toUpperCase();
        const two = kind !== "waiting" && b.h >= 74;
        const size = fit(q, nm, face(p), b.w - 56, b.h * (two ? 0.5 : 0.52));
        const ny = b.y + (two ? b.h * 0.5 : b.h * 0.5 + size * 0.35);
        const dark = kind === "waiting" ? alpha(p.ink, 0.6) : "#070a13";
        if (kind !== "waiting")
          say(
            p,
            nm,
            b.x + b.w / 2,
            ny + 2,
            { size, align: "center", color: "rgba(255,255,255,.4)" },
            q,
          );
        say(
          p,
          nm,
          b.x + b.w / 2,
          ny,
          { size, align: "center", color: dark },
          q,
        );
        if (two && tier) {
          const sub =
            kind === "retired"
              ? `RETIRED · ${windMph(r.storm!.peakKt)} MPH`
              : `${tier.short === "TS" ? "TROPICAL STORM" : tier.short.toUpperCase()} · ${windMph(r.storm!.peakKt)} MPH`;
          say(
            p,
            sub,
            b.x + b.w / 2,
            b.y + b.h * 0.83,
            {
              size: fit(q, sub, face(p, 700), b.w - 52, b.h * 0.25),
              weight: 700,
              align: "center",
              color: "#070a13",
            },
            q,
          );
        }
      };
      const bb = { x: b.x - 22, y: b.y - 14, w: b.w + 44, h: b.h + 44 };
      const key = `${r.name}${year}${c}${b.w}${b.h}`;
      if (flip < 1)
        lay(p, `w${i}`, key, (q) => plate(q, false), {
          box: bb,
          fade: e,
          dy: (1 - e) * 40,
        });
      if (flip > 0) {
        if (r.state === "active" || (r.state === "retired" && t > 2.2)) {
          const k =
            r.state === "active"
              ? 0.5 + 0.5 * Math.sin(t * 3.4)
              : 0.34 + 0.2 * Math.sin(t * 1.6 + i);
          g.save();
          g.globalCompositeOperation = "lighter";
          glow(
            g,
            b.x + b.w / 2,
            b.y + b.h / 2,
            b.w * 0.95,
            r.state === "active" ? c : gold,
            0.55 * k,
          );
          g.restore();
        }
        lay(p, `o${i}`, key, (q) => plate(q, true), {
          box: bb,
          fade: Math.min(1, flip),
          scale: 0.86 + 0.14 * flip,
        });
        if (r.state === "active") {
          g.save();
          g.globalAlpha = 0.55 + 0.45 * Math.sin(t * 3.4);
          g.beginPath();
          g.roundRect(b.x - 5, b.y - 5, b.w + 10, b.h + 10, 17);
          g.lineWidth = 4;
          g.strokeStyle = "#fff";
          g.stroke();
          g.restore();
        }
      }
    });
    // A band of light crosses the lit plates now and then.
    const pass = ((t - 2.4) % 5) / 1.3;
    if (t > 2.4 && pass < 1) {
      const x = area.x - 200 + (area.w + 400) * pass;
      g.save();
      g.beginPath();
      rows.forEach((r, i) => {
        if (r.storm)
          g.roundRect(
            area.x + (i % cols) * (pw + gap),
            oy + Math.floor(i / cols) * (ph + gap),
            pw,
            ph,
            13,
          );
      });
      g.clip();
      g.globalCompositeOperation = "overlay";
      const s = g.createLinearGradient(x - 110, 0, x + 110, 60);
      s.addColorStop(0, "rgba(255,255,255,0)");
      s.addColorStop(0.5, "rgba(255,255,255,.75)");
      s.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = s;
      g.fillRect(area.x, oy, area.w, area.h);
      g.restore();
    }
    if (strongest && wide) {
      const e = soft(t, 2.2, 0.6);
      tagline(p, "The strongest", M, H - 264, { color: gold, a: e });
      const nm = strongest.storm!.name.toUpperCase();
      const s = fit(g, nm, face(p), hw, 130);
      say(p, nm, M, H - 254 + s * 0.8, {
        size: s,
        a: e,
        color: foil(g, H - 254 + s * 0.8, s, GOLD),
      });
      say(
        p,
        `${windMph(strongest.storm!.peakKt)} mph winds`,
        M,
        H - 206 + s * 0.8,
        { size: 42, weight: 700, a: e },
      );
    }
  };

  return (
    <Poster
      ready={!!data}
      draw={draw}
      settle={3.2}
      words={{
        kick,
        title: `${used.length} ${used.length === 1 ? "name" : "names"} used`,
        sub: `${tail}.`,
        lines: used.map(
          (r) =>
            `${r.name}: ${tierOf(r.storm!.peakKt).label}, ${windMph(r.storm!.peakKt)} mph`,
        ),
      }}
      empty={
        failed && !data ? (
          <>
            <b>The season isn’t answering</b>
            <span>Try again in a minute.</span>
          </>
        ) : undefined
      }
    />
  );
}
