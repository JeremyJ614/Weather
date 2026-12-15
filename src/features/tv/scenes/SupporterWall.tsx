"use client";

import { useEffect } from "react";
import { GROUPS, type GroupId, type Star, type Wall } from "@/lib/social/wall";
import { JOIN_QR } from "@/lib/social/qr";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useScene } from "../core";
import { Empty, useDone } from "./PlaceKit";
import { Hud, alpha, ease, haloText, rr, type HudCtx } from "./video/clip";

/**
 * Supporter Wall (Jay's Social Corner, list W3): a night sky where every member and donor is a
 * star, lit one by one into a constellation per plan. A name shows only for people who turned on
 * "Show on the Supporter Wall" in their profile (or asked to be on the donation wall); everyone
 * else is initials. The corner carries a QR code to the sign up page. One canvas.
 */
export const SUPPORTER_WALL_CLIP = 15;

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const seg = (sec: number, a: number, b: number) => clamp((sec - a) / (b - a));
const rnd = (i: number) => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

type Spot = { s: Star; x: number; y: number; at: number; i: number };
type Cell = { id: GroupId; label: string; cx: number; cy: number; r: number };
type Laid = { cells: Cell[]; spots: Spot[]; edges: [Spot, Spot][] };

/** Short, non crossing links: each star joins its nearest neighbour already in the figure. */
function links(spots: Spot[]): [Spot, Spot][] {
  const out: [Spot, Spot][] = [];
  const done = spots.slice(0, 1);
  const rest = spots.slice(1);
  while (rest.length) {
    let best = { d: Infinity, a: 0, b: 0 };
    rest.forEach((b, bi) =>
      done.forEach((a, ai) => {
        const d = (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
        if (d < best.d) best = { d, a: ai, b: bi };
      }),
    );
    const [b] = rest.splice(best.b, 1);
    out.push([done[best.a], b]);
    done.push(b);
  }
  return out;
}

let memo: { key: string; data: Wall; laid: Laid } | null = null;

/** Where each plan's constellation sits, and where each star in it goes (the same every frame). */
function layout(
  wall: Wall,
  W: number,
  H: number,
  u: number,
  tall: boolean,
): Laid {
  const present = GROUPS.filter((g) =>
    wall.stars.some((s) => s.group === g.id),
  );
  const n = Math.max(1, present.length);
  const top = H * (tall ? 0.2 : 0.24);
  const bottom = H - 250 * u;
  const cols = tall ? (n > 2 ? 2 : 1) : Math.min(n, 3);
  const rows = Math.ceil(n / cols);
  const cw = W / cols;
  const ch = (bottom - top) / rows;
  const cells: Cell[] = present.map((g, k) => {
    const row = Math.floor(k / cols);
    const inRow = Math.min(cols, n - row * cols);
    const col = k % cols;
    // A short last row is centred rather than left aligned.
    const x0 = (W - inRow * cw) / 2 + col * cw;
    return {
      id: g.id,
      label: g.label,
      cx: x0 + cw / 2,
      cy: top + row * ch + ch / 2 + 14 * u,
      r: Math.min(cw, ch) * 0.4,
    };
  });
  const spots: Spot[] = [];
  const order = new Map<GroupId, number>();
  // Interleave the groups in the light up order so the whole sky fills together.
  wall.stars.forEach((s, i) => {
    const cell = cells.find((c) => c.id === s.group);
    if (!cell) return;
    const k = order.get(s.group) ?? 0;
    order.set(s.group, k + 1);
    const inGroup = wall.stars.filter((x) => x.group === s.group).length;
    const rad = cell.r * Math.sqrt((k + 0.6) / (inGroup + 0.6));
    const ang = k * GOLDEN + rnd(i) * 0.5;
    spots.push({
      s,
      x: cell.cx + Math.cos(ang) * rad * (tall ? 1 : 1.25),
      y: cell.cy + Math.sin(ang) * rad * 0.85,
      at: 0.8 + (i / Math.max(1, wall.stars.length)) * 8.6,
      i,
    });
  });
  const edges = cells.flatMap((c) =>
    links(spots.filter((p) => p.s.group === c.id)),
  );
  return { cells, spots, edges };
}

function laidOut(wall: Wall, W: number, H: number, u: number, tall: boolean) {
  const key = `${W}x${H}${tall}`;
  if (memo?.key === key && memo.data === wall) return memo.laid;
  const laid = layout(wall, W, H, u, tall);
  memo = { key, data: wall, laid };
  return laid;
}

function star(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  col: string,
  a: number,
) {
  const glow = g.createRadialGradient(x, y, 0, x, y, r * 4.2);
  glow.addColorStop(0, alpha(col, 0.55 * a));
  glow.addColorStop(1, alpha(col, 0));
  g.fillStyle = glow;
  g.fillRect(x - r * 4.2, y - r * 4.2, r * 8.4, r * 8.4);
  g.fillStyle = alpha("#ffffff", a);
  g.beginPath();
  for (let p = 0; p < 8; p++) {
    const rr2 = p % 2 ? r * 0.42 : r;
    const ang = (p * Math.PI) / 4 - Math.PI / 2;
    g.lineTo(x + Math.cos(ang) * rr2, y + Math.sin(ang) * rr2);
  }
  g.closePath();
  g.fill();
  g.fillStyle = alpha(col, 0.9 * a);
  g.beginPath();
  g.arc(x, y, r * 0.38, 0, Math.PI * 2);
  g.fill();
}

export default function SupporterWall() {
  const ctx = useScene();
  const colors = useColors();
  const { data, failed } = useFeed<Wall>("/api/tv/wall", 600_000);
  useDone(!!data || failed);
  useEffect(() => {
    if (!data) return;
    ctx.title({
      kick: "Supporter Wall",
      title: "Supporter|Wall",
      sub: `${data.total} members and counting`,
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);
  if (!data)
    return failed ? (
      <Empty
        title="The wall is not available right now"
        text="The member list did not answer just now. Try again in a minute."
      />
    ) : null;
  if (!data.stars.length)
    return (
      <Empty
        title="No stars yet"
        text="The wall lights up as soon as the first member joins."
      />
    );

  const hue = (id: GroupId) => tvc(colors, `tv:wall:${id}`);
  const ground = tvc(colors, "tv:vid:dim");
  const panel = tvc(colors, "tv:vid:panel");
  const edge = tvc(colors, "tv:vid:edge");

  const draw = (h: HudCtx) => {
    const { g, w: W, h: H, u, sec } = h;
    const tall = h.portrait;
    g.fillStyle = ground;
    g.fillRect(0, 0, W, H);
    // A soft night sky: a low glow behind the constellations and a field of faraway dust.
    const sky = g.createRadialGradient(
      W / 2,
      H * 0.55,
      0,
      W / 2,
      H * 0.55,
      Math.max(W, H) * 0.7,
    );
    sky.addColorStop(0, alpha("#1b2a5c", 0.55 * ease(seg(sec, 0, 1.2))));
    sky.addColorStop(1, alpha("#1b2a5c", 0));
    g.fillStyle = sky;
    g.fillRect(0, 0, W, H);
    for (let d = 0; d < 110; d++) {
      const tw = 0.5 + 0.5 * Math.sin(sec * (0.6 + rnd(d + 9) * 1.4) + d);
      g.fillStyle = alpha(
        "#ffffff",
        (0.1 + rnd(d + 50) * 0.25) * (0.4 + tw * 0.6),
      );
      g.beginPath();
      g.arc(
        rnd(d) * W,
        rnd(d + 30) * H,
        (0.8 + rnd(d + 70) * 1.4) * u,
        0,
        Math.PI * 2,
      );
      g.fill();
    }

    const { cells, spots, edges } = laidOut(data, W, H, u, tall);
    g.textBaseline = "alphabetic";
    // Constellation lines first, then the stars on top.
    for (const [a, b] of edges) {
      const t0 = Math.max(a.at, b.at);
      const lit = ease(seg(sec, t0 + 0.2, t0 + 0.9));
      if (lit <= 0) continue;
      g.strokeStyle = alpha(hue(a.s.group), 0.3 * lit);
      g.lineWidth = 1.6 * u;
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      g.stroke();
    }
    g.globalCompositeOperation = "lighter";
    for (const sp of spots) {
      const k = seg(sec, sp.at, sp.at + 0.7);
      if (k <= 0) continue;
      const pop = k < 1 ? 1 + Math.sin(k * Math.PI) * 0.7 : 1;
      const twk = 0.82 + 0.18 * Math.sin(sec * 2.2 + sp.i * 1.7);
      const r = (sp.s.named ? 11 : 8) * u * ease(k) * pop;
      star(g, sp.x, sp.y, r, hue(sp.s.group), ease(k) * twk);
      if (sp.s.fresh) {
        const ring = (sec * 0.7 + sp.i * 0.13) % 1;
        g.strokeStyle = alpha(hue(sp.s.group), 0.5 * (1 - ring) * ease(k));
        g.lineWidth = 2 * u;
        g.beginPath();
        g.arc(sp.x, sp.y, r * (1.6 + ring * 3.2), 0, Math.PI * 2);
        g.stroke();
      }
    }
    g.globalCompositeOperation = "source-over";
    // Names and initials fade in a beat after their star.
    for (const sp of spots) {
      const k = ease(seg(sec, sp.at + 0.5, sp.at + 1.2));
      if (k <= 0) continue;
      g.save();
      g.globalAlpha = k * (sp.s.named ? 1 : 0.62);
      haloText(h, sp.s.label, sp.x, sp.y + 34 * u, {
        size: sp.s.named ? 24 : 17,
        color: sp.s.named ? "#ffffff" : "#c9d2ea",
        align: "center",
        weight: sp.s.named ? 800 : 600,
        family: sp.s.named ? h.font.display : h.font.body,
      });
      g.restore();
    }
    // Plan names with their counts, under each constellation's heading.
    for (const c of cells) {
      const k = ease(seg(sec, 0.3, 1.1));
      g.save();
      g.globalAlpha = k;
      g.textAlign = "center";
      g.font = `700 ${22 * u}px ${h.font.mono}`;
      g.letterSpacing = `${4 * u}px`;
      g.fillStyle = hue(c.id);
      g.fillText(
        `${c.label.toUpperCase()} · ${data.byGroup[c.id]}`,
        c.cx,
        c.cy - c.r - 26 * u,
      );
      g.letterSpacing = "0px";
      g.restore();
    }

    // The footer: the total counts up, and the QR code invites the next star.
    const foot = ease(seg(sec, 1, 2));
    const qrSize = (tall ? 150 : 140) * u;
    const qy = H - qrSize - 84 * u;
    const qx = W - qrSize - 60 * u;
    const fx = 60 * u;
    const total = Math.round(data.total * ease(seg(sec, 1, 4)));
    g.save();
    g.globalAlpha = foot;
    haloText(h, `${total}`, fx, qy + qrSize * 0.5, {
      size: tall ? 120 : 110,
      color: "#ffffff",
    });
    g.textAlign = "left";
    g.font = `700 ${22 * u}px ${h.font.mono}`;
    g.letterSpacing = `${3 * u}px`;
    g.fillStyle = edge;
    g.fillText(
      data.week > 0 ? `MEMBERS · ${data.week} NEW THIS WEEK` : "MEMBERS",
      fx,
      qy + qrSize * 0.5 + 38 * u,
    );
    g.letterSpacing = "0px";
    if (data.more > 0) {
      g.font = `600 ${20 * u}px ${h.font.body}`;
      g.fillStyle = alpha("#ffffff", 0.7);
      g.fillText(
        `and ${data.more} more stars on the wall`,
        fx,
        qy + qrSize * 0.5 + 72 * u,
      );
    }
    // QR code on a white plate: modules are drawn from the stored matrix.
    g.fillStyle = alpha(panel, 0.9);
    rr(g, qx - 14 * u, qy - 14 * u, qrSize + 28 * u, qrSize + 28 * u, 16 * u);
    g.fill();
    g.fillStyle = "#ffffff";
    rr(g, qx - 8 * u, qy - 8 * u, qrSize + 16 * u, qrSize + 16 * u, 10 * u);
    g.fill();
    const cell = qrSize / JOIN_QR.length;
    g.fillStyle = "#05080f";
    JOIN_QR.forEach((row, y) => {
      for (let x = 0; x < JOIN_QR.length; x++)
        if ((row >> (JOIN_QR.length - 1 - x)) & 1)
          g.fillRect(qx + x * cell, qy + y * cell, cell + 0.4, cell + 0.4);
    });
    g.textAlign = "right";
    g.font = `700 ${19 * u}px ${h.font.mono}`;
    g.letterSpacing = `${2 * u}px`;
    g.fillStyle = "#ffffff";
    g.fillText(
      "JOIN FREE · WEATHER.SSWX.SPACE",
      W - 60 * u,
      qy + qrSize + 48 * u,
    );
    g.letterSpacing = "0px";
    g.restore();
  };
  return <Hud draw={draw} />;
}
