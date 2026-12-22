"use client";

import { EmptyState } from "@/components/ui/EmptyState";
import { nextWatch } from "@/lib/ui/nextWatch";
import { useEffect, useMemo, useState } from "react";
import {
  ChevronDown,
  CloudHail,
  ExternalLink,
  MapPin,
  Tornado,
  Wind,
} from "lucide-react";
import { usePlaces } from "@/features/location/usePlaces";
import { UsMap } from "@/features/maps/UsMap";
import { pollWhileVisible } from "@/lib/client/poll";
import { inside } from "@/lib/nws/area";
import type { Md as Discussion } from "@/lib/spc/md";
import { PlaceTimeRange } from "@/components/ui/PlaceTime";
import s from "./Md.module.css";

/** `here`: it covers the reader's place. */
type Md = Discussion & { here: boolean };

const HZ = {
  tornado: { label: "Tornado", icon: <Tornado aria-hidden /> },
  hail: { label: "Hail", icon: <CloudHail aria-hidden /> },
  wind: { label: "Wind", icon: <Wind aria-hidden /> },
};
/** The watch-probability ring: a stroke drawn once, number counted in. */
function Ring({ prob }: { prob: number | null }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  const v = prob ?? 0;
  const col =
    v >= 80 ? "#ff4d4d" : v >= 60 ? "#ff922b" : v >= 40 ? "#ffd43b" : "#69db7c";
  return (
    <div className={s.ring} style={{ ["--c" as string]: col }}>
      <svg viewBox="0 0 64 64" aria-hidden>
        <circle cx="32" cy="32" r={r} className={s.ringTrack} />
        {prob !== null && (
          <circle
            cx="32"
            cy="32"
            r={r}
            className={s.ringArc}
            strokeDasharray={`${(c * v) / 100} ${c}`}
          />
        )}
      </svg>
      <b>{prob === null ? "—" : `${prob}%`}</b>
    </div>
  );
}

function Card({ md, active, i }: { md: Md; active: boolean; i: number }) {
  const [open, setOpen] = useState(false);
  return (
    <article
      className={`${s.card} ${active ? s.live : s.old} ${md.here ? s.here : ""}`}
      style={{ ["--i" as string]: i }}
    >
      <header className={s.head}>
        <div className={s.title}>
          <span className={s.num}>MD {md.num}</span>
          <b>{md.concerning || "Severe weather potential"}</b>
          <span className={s.when}>
            <PlaceTimeRange from={md.issue} to={md.expire} zone={md.zone} />
            {!active && " · expired"}
          </span>
        </div>
        <Ring prob={md.prob} />
      </header>
      {md.here && (
        <p className={s.mine}>
          <MapPin aria-hidden /> Covers your place
        </p>
      )}
      {md.hazards.length > 0 && (
        <div className={s.hz}>
          {md.hazards.map((h) => (
            <span key={h}>
              {HZ[h].icon}
              {HZ[h].label}
            </span>
          ))}
        </div>
      )}
      <p className={s.read}>{md.read}</p>
      {md.areas && (
        <p className={s.areas}>
          <MapPin aria-hidden />
          {md.areas}
        </p>
      )}
      <button
        className={s.more}
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        {open ? "Hide" : "Read"} the discussion
        <ChevronDown className={open ? s.chevOpen : undefined} aria-hidden />
      </button>
      {open && (
        <div className={s.body}>
          {md.summary && (
            <p>
              <b>Summary.</b> {md.summary}
            </p>
          )}
          {md.discussion && <p>{md.discussion}</p>}
          {md.text && !md.summary && <pre>{md.text}</pre>}
          <a
            href={`https://www.spc.noaa.gov/products/md/${md.year}/md${String(md.num).padStart(4, "0")}.html`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <ExternalLink aria-hidden /> Official MD on SPC
          </a>
        </div>
      )}
    </article>
  );
}

/** Live SPC mesoscale discussions on the national map, with cards. */
export function MdView() {
  const [data, setData] = useState<
    { active: boolean; mds: Discussion[] } | "error" | null
  >(null);
  const { active: place } = usePlaces();
  useEffect(
    () =>
      pollWhileVisible(() => {
        fetch("/api/spc/md")
          .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
          .then(setData)
          // Keep what is on screen through a hiccup.
          .catch(() => setData((d) => d ?? "error"));
      }, 120_000),
    [],
  );
  const got = data === "error" ? null : data;
  const active = got?.active ?? false;
  const mds = useMemo(
    (): Md[] =>
      (got?.mds ?? []).map((m) => ({
        ...m,
        here: place && m.area ? inside(m.area, place.lon, place.lat) : false,
      })),
    [got, place],
  );
  if (!got)
    return (
      <div className="grid gap-4">
        <section className={s.status}>
          <i aria-hidden />
          <p role="status">
            {data === "error"
              ? "The SPC mesoscale feed isn't answering right now. Trying again every two minutes."
              : "Asking SPC what is active right now…"}
          </p>
        </section>
        <UsMap
          title="Mesoscale discussions"
          sub={null}
          legend={[]}
          status={data === "error" ? "error" : "loading"}
          file="sswx-mesoscale"
        />
      </div>
    );
  return (
    <div className="grid gap-4">
      <section className={active ? s.statusLive : s.status}>
        <i aria-hidden />
        <p>
          {active
            ? `${mds.length} active mesoscale discussion${mds.length === 1 ? "" : "s"}`
            : "No active mesoscale discussions. Showing the last three days."}
        </p>
      </section>
      {!active && <EmptyState next={nextWatch("mds", new Date().getMonth())} />}
      <UsMap
        title={
          active
            ? "Active mesoscale discussions"
            : "Mesoscale discussions · last 3 days"
        }
        sub={null}
        legend={[
          active
            ? { label: "Active", color: "#ff922b" }
            : { label: "Expired", color: "#7c8098" },
        ]}
        status={mds.length ? "ready" : "empty"}
        file="sswx-mesoscale"
        zoomable
        overlay={
          <g>
            {mds.map((m) => (
              <g key={m.id} className={active ? s.mdLive : s.mdOld}>
                <path d={m.d} />
                {m.at && (
                  <text x={m.at.x} y={m.at.y}>
                    {m.num}
                  </text>
                )}
              </g>
            ))}
          </g>
        }
      />
      {mds.map((m, i) => (
        <Card key={m.id} md={m} active={active} i={i} />
      ))}
      <p className={s.muted}>
        SPC Mesoscale Discussions are short-fuse bulletins issued when severe
        convective weather is rapidly developing or imminent — typically 1–6
        hours before a tornado or severe thunderstorm watch. Each one shows the
        affected area, the probability a watch gets issued, the hazards in play,
        and a plain-language read of what it means for you.
      </p>
    </div>
  );
}
