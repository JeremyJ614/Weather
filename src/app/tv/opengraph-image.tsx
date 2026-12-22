import { ImageResponse } from "next/og";
import { nationalScore } from "@/lib/sswxcon/live";
import { warningsList } from "@/lib/warnings/feed";
import { isMarine } from "@/lib/warnings/style";
import { OG_SIZE, OG_TYPE } from "@/lib/seo/og";
import { ogCopy } from "@/lib/seo/ogCopy";

export const alt =
  "SSWX Weather Center TV: live radar, outlooks, warnings and the SSWXCon score";
export const size = OG_SIZE;
export const contentType = OG_TYPE;
// Refreshed every hour, so a new share of the link carries what's happening today.
export const revalidate = 3600;

/** The score, the three most common warnings, and when they were read. */
async function onAir() {
  const [n, w] = await Promise.all([
    nationalScore().catch(() => null),
    warningsList().catch(() => null),
  ]);
  if (!n && !w) throw new Error("nothing to show yet");
  const counts = new Map<string, { n: number; c: string }>();
  for (const a of (w as { items?: { event: string; color?: string }[] } | null)
    ?.items ?? []) {
    if (isMarine(a.event) || !/Warning|Emergency/.test(a.event)) continue;
    const x = counts.get(a.event) ?? { n: 0, c: a.color ?? "#d9b76f" };
    x.n++;
    counts.set(a.event, x);
  }
  return {
    n,
    top: [...counts.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 3),
    when: new Date().toLocaleString("en-US", {
      timeZone: "America/Chicago",
      weekday: "short",
      hour: "numeric",
      minute: "2-digit",
    }),
  };
}

/** The TV link's share picture: an "on air" card with the score and what was in effect at the time it prints. */
export default async function Image() {
  const { n, top, when } = await ogCopy("tv", 1, onAir).catch(() => ({
    n: null,
    top: [],
    when: null,
  }));
  const band = n?.band.color ?? "#d9b76f";
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: 56,
        color: "#f4efe2",
        background: "radial-gradient(circle at 20% 30%, #1a1d33, #04060c 65%)",
        fontFamily: "Geist",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "8px 18px",
            borderRadius: 999,
            border: "2px solid #ff3b30",
            color: "#ff6b60",
            fontSize: 26,
            fontWeight: 800,
            letterSpacing: 4,
          }}
        >
          <div
            style={{
              width: 14,
              height: 14,
              borderRadius: 7,
              background: "#ff3b30",
            }}
          />
          LIVE
        </div>
        <span
          style={{
            fontSize: 30,
            fontWeight: 800,
            letterSpacing: 3,
            color: "#f5c86b",
          }}
        >
          SSWX WEATHER CENTER TV
        </span>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 48 }}>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            width: 300,
            height: 300,
            borderRadius: 150,
            border: `8px solid ${band}`,
            boxShadow: `0 0 60px ${band}`,
          }}
        >
          <span style={{ fontSize: 26, letterSpacing: 6, color: "#c9c3b4" }}>
            SSWXCON
          </span>
          <span
            style={{
              fontSize: 130,
              fontWeight: 800,
              color: band,
              lineHeight: 1,
            }}
          >
            {n ? Math.round(n.total) : "–"}
          </span>
          <span style={{ fontSize: 28, fontWeight: 800, color: band }}>
            {n?.band.label ?? ""}
          </span>
        </div>
        <div
          style={{ display: "flex", flexDirection: "column", gap: 16, flex: 1 }}
        >
          <span style={{ fontSize: 56, fontWeight: 800, lineHeight: 1.05 }}>
            Live radar, outlooks, warnings and globes, around the clock
          </span>
          {top.length ? (
            top.map(([ev, x]) => (
              <span key={ev} style={{ display: "flex", gap: 14, fontSize: 30 }}>
                <span style={{ color: x.c, fontWeight: 800 }}>{x.n}</span>
                <span>
                  {ev}
                  {x.n === 1 ? "" : "s"}
                </span>
              </span>
            ))
          ) : (
            <span style={{ fontSize: 30, color: "#4ade80" }}>
              No land warnings in effect
            </span>
          )}
        </div>
      </div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          fontSize: 26,
          color: "#c9c3b4",
        }}
      >
        <span>weather.sswx.space/tv</span>
        <span>{when ? `${when} CT` : ""}</span>
      </div>
    </div>,
    size,
  );
}
