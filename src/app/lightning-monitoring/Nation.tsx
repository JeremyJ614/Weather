"use client";

import { Down } from "@/features/down/Down";
import { Wait } from "@/components/ui/Wait";
import { STATE_NAMES } from "@/lib/geo/stateNames";
import type { LiveBoard } from "@/lib/lightning/boardLive";
import { LT_CLASSES, ltBand } from "@/lib/lightning/style";
import { awayFrom, compass } from "@/lib/lightning/around";
import type { Hotspot, National } from "./LightningView";
import s from "./Lightning.module.css";

const tm = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });

/** The whole country: how much lightning, where it's worst now, and the states and counties leading. */
export function Nation({
  nat,
  board,
  at,
  c,
}: {
  nat: National | "error" | null;
  board: LiveBoard | "error" | null;
  at: [number, number] | null;
  c: (k: string) => string;
}) {
  if (!nat && !board)
    return <Wait as="tiles" h={184} say="Scanning the country…" />;
  const b = board && board !== "error" ? board : null;
  const n = nat && nat !== "error" ? nat.national : null;
  if (!b && !n) return <Down who="The national lightning picture" />;
  const top = b ? Math.max(1, ...b.series.map((x) => x.strikes)) : 1;
  const last = b?.series.at(-1);
  const hours = b
    ? Math.max(1, Math.round((Date.parse(b.to) - Date.parse(b.from)) / 3.6e6))
    : 0;
  return (
    <div className="grid gap-3">
      {b && (
        <section className={s.card}>
          <p className={s.eyebrow}>Lower 48 · last {hours} hours</p>
          <p className={s.big}>
            <b>{b.total.toLocaleString()}</b> strikes, about
          </p>
          <div
            className={s.bars}
            role="img"
            aria-label={`Estimated strikes every 15 minutes, up to ${top.toLocaleString()}`}
          >
            {b.series.map((x) => (
              <i
                key={x.t}
                style={{
                  transform: `scaleY(${Math.max(0.02, x.strikes / top)})`,
                }}
              />
            ))}
          </div>
          <p className={s.ends}>
            <span>{tm(b.from)}</span>
            <span>
              {last!.strikes.toLocaleString()} in the latest 15 minutes
            </span>
            <span>{tm(b.to)}</span>
          </p>
          {b.wildPlace && b.wild && (
            <p className={s.read}>
              Most intense: <b>{b.wildPlace}</b>,{" "}
              {ltBand(b.wild.cls).label.toLowerCase()} lightning.
            </p>
          )}
        </section>
      )}
      {n && (
        <section className={s.card}>
          <h3>The busiest storms right now</h3>
          {n.hotspots.length ? (
            <ol className="grid gap-2">
              {n.hotspots.map((h: Hotspot, i: number) => {
                const band = ltBand(h.peak);
                const d = at ? awayFrom(at, h.lat, h.lon) : null;
                return (
                  <li
                    key={`${h.lat}${h.lon}`}
                    className={s.spot}
                    style={{ ["--c" as string]: c(band.key) }}
                  >
                    <span className={s.rank}>{i + 1}</span>
                    <span className="grid flex-1">
                      <b>{h.place}</b>
                      <small>
                        {band.label} · peak density{" "}
                        {LT_CLASSES[h.peak]?.v ?? "–"}
                      </small>
                    </span>
                    {d && (
                      <span className={s.away}>
                        {d.miles.toLocaleString()} mi
                        <small>{compass(d.bearing)} of you</small>
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className={s.read}>
              No lightning across the Lower 48 right now.
            </p>
          )}
        </section>
      )}
      {b && b.states.length > 0 && (
        <section className={s.card}>
          <h3>Most lightning, last {hours} hours</h3>
          <Rank
            rows={b.states.slice(0, 6).map((x) => ({
              name: STATE_NAMES[x.st] ?? x.st,
              sub: `${x.counties} ${x.counties === 1 ? "county" : "counties"}`,
              n: x.strikes,
            }))}
          />
          {b.counties.length > 0 && (
            <>
              <h3 className="mt-2">Top counties</h3>
              <Rank
                rows={b.counties
                  .slice(0, 6)
                  .map((x) => ({ name: x.name, sub: x.st, n: x.strikes }))}
              />
            </>
          )}
          <p className={s.muted}>
            Strikes are our estimate from NOAA&apos;s density bands, not a count
            of each flash.
          </p>
        </section>
      )}
    </div>
  );
}

function Rank({ rows }: { rows: { name: string; sub: string; n: number }[] }) {
  const top = Math.max(1, ...rows.map((r) => r.n));
  return (
    <ol className={s.ranks}>
      {rows.map((r) => (
        <li key={r.name + r.sub}>
          <b>
            {r.name} <small>{r.sub}</small>
          </b>
          <span>{r.n.toLocaleString()}</span>
          <i>
            <u style={{ transform: `scaleX(${r.n / top})` }} />
          </i>
        </li>
      ))}
    </ol>
  );
}
