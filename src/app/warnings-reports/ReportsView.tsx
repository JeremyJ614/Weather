"use client";

import { Rows } from "@/components/ui/Rows";
import { useEffect, useRef, useState } from "react";
import { MapPin } from "lucide-react";
import { Chip } from "@/components/ui/Chip";
import { CountUp } from "@/features/dashboard/widgets/CountUp";
import { usePlaces } from "@/features/location/usePlaces";
import { UsMap } from "@/features/maps/UsMap";
import { project } from "@/lib/map/usAlbers";
import { HailBadge, HailScale } from "@/components/fx/HailBadge";
import { useLive } from "@/features/maps/warnfxStore";
import { dropDelay, markerRadius, reportKey } from "@/lib/warnings/reportDrop";
import {
  KIND,
  magnitude,
  milesBetween,
  type Report,
  type ReportKind,
} from "@/lib/warnings/reports";
import s from "./Warn.module.css";

const SEVERE: ReportKind[] = ["tornado", "funnel", "hail", "wind", "flood"];
const NEAR = 75;

const ago = (iso: string, now: number) => {
  const m = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  return m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`;
};

/** Storm Reports: what people on the ground saw (IEM Local Storm Reports). */
export function ReportsView({
  colors,
}: {
  colors: Record<ReportKind, string>;
}) {
  const [hours, setHours] = useState(24);
  const [res, setRes] = useState<
    { hours: number; at: number; reports: Report[] } | "err" | null
  >(null);
  const [all, setAll] = useState(false);
  const [near, setNear] = useState(false);
  const [kind, setKind] = useState<ReportKind | "">("");
  const { active } = usePlaces();
  const hailFx = useLive("hail");
  const dropFx = useLive("reportDrop");

  // Keys already on the map, so a refresh only animates what is new.
  const seen = useRef<{ hours: number; keys: Set<string> } | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(new Set());

  useEffect(() => {
    let live = true;
    const load = (first: boolean) =>
      fetch(`/api/reports?hours=${hours}`)
        .then((r) => (r.ok ? r.json() : "err"))
        .then((d) => {
          if (!live) return;
          if (d === "err") {
            if (first) setRes("err");
            return;
          }
          const keys = new Set<string>((d.reports as Report[]).map(reportKey));
          const prev = seen.current?.hours === hours ? seen.current.keys : null;
          setFresh(
            prev ? new Set([...keys].filter((k) => !prev.has(k))) : new Set(),
          );
          seen.current = { hours, keys };
          setRes({ ...d, at: Date.now() });
        })
        .catch(() => live && first && setRes("err"));
    load(true);
    // New reports land on the map as they arrive; the feed itself is cached for ten minutes.
    const t = setInterval(() => {
      if (document.visibilityState === "visible") load(false);
    }, 180_000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [hours]);

  const loading = !res || (res !== "err" && res.hours !== hours);
  const list =
    res && res !== "err"
      ? res.reports
          .map((r) => ({
            r,
            mi: active
              ? milesBetween(active.lat, active.lon, r.lat, r.lon)
              : null,
          }))
          .filter(({ r }) => all || SEVERE.includes(r.kind))
          .filter(({ mi }) => !near || (mi !== null && mi <= NEAR))
      : [];
  const counts = SEVERE.map(
    (k) => [k, list.filter((x) => x.r.kind === k).length] as const,
  );
  const shown = kind ? list.filter((x) => x.r.kind === kind) : list;
  const now = res && res !== "err" ? res.at : 0;

  return (
    <div className={s.wrap}>
      <div className={s.chips}>
        {[6, 12, 24, 48].map((h) => (
          <Chip key={h} pressed={hours === h} onClick={() => setHours(h)}>
            Last {h} h
          </Chip>
        ))}
      </div>
      <div className={s.chips}>
        <Chip pressed={!all} onClick={() => setAll(false)}>
          Severe only
        </Chip>
        <Chip pressed={all} onClick={() => setAll(true)}>
          All reports
        </Chip>
        {active && (
          <Chip pressed={near} onClick={() => setNear(!near)}>
            <MapPin className="mr-1 inline size-3.5" aria-hidden /> Within{" "}
            {NEAR} mi
          </Chip>
        )}
      </div>

      <section className={s.kinds}>
        {counts.map(([k, n], i) => (
          <button
            key={k}
            className={`${s.kind} ${n > 0 ? s.kindOn : ""}`}
            aria-pressed={kind === k}
            onClick={() => setKind(kind === k ? "" : k)}
            style={{ ["--c" as string]: colors[k], ["--i" as string]: i }}
          >
            <b>{loading ? "–" : <CountUp value={n} />}</b>
            <span>{KIND[k].label}</span>
          </button>
        ))}
      </section>

      <UsMap
        title={`Storm reports · last ${hours} hours`}
        sub={null}
        legend={SEVERE.map((k) => ({
          label: KIND[k].label,
          color: colors[k],
        }))}
        status={
          res === "err"
            ? "error"
            : loading
              ? "loading"
              : shown.length
                ? "ready"
                : "empty"
        }
        file={`sswx-reports-${hours}h`}
        zoomable
        overlay={
          <g className={dropFx ? undefined : s.still}>
            {[...shown]
              .sort((x, y) => Date.parse(x.r.valid) - Date.parse(y.r.valid))
              .map(({ r }, i, all) => {
                const { x, y } = project(r.lon, r.lat);
                const k = reportKey(r);
                const rad = markerRadius(r);
                const isNew = fresh.has(k);
                const delay = isNew ? 0 : dropDelay(i, all.length);
                return (
                  <g
                    key={k + i}
                    className={isNew ? s.pinNew : s.pin}
                    style={{ ["--d" as string]: `${delay}ms` }}
                  >
                    <circle
                      cx={x}
                      cy={y}
                      r={rad}
                      fill="none"
                      stroke={colors[r.kind]}
                      strokeWidth={1.6}
                      className={s.ripple}
                    />
                    <circle
                      cx={x}
                      cy={y}
                      r={rad}
                      fill={colors[r.kind]}
                      className={
                        r.kind === "tornado" || rad >= 6.4 ? s.dotBig : s.dot
                      }
                    />
                  </g>
                );
              })}
          </g>
        }
      />

      {res === "err" ? (
        <p className={s.empty}>
          The storm report feed isn&apos;t answering right now.
        </p>
      ) : loading ? null : shown.length === 0 ? (
        <p className={s.empty}>
          No {all ? "" : "severe "}reports {near ? `within ${NEAR} miles ` : ""}
          in the last {hours} hours.
        </p>
      ) : (
        <div className={s.reportList}>
          <Rows
            items={shown}
            className={s.reports}
            guess={78}
            row={({ r, mi }, i) => (
              <li
                key={i}
                style={{
                  ["--c" as string]: colors[r.kind],
                  ["--i" as string]: Math.min(i, 12),
                }}
              >
                <span className={s.rKind}>{KIND[r.kind].label}</span>
                <span className={s.rMain}>
                  <b>
                    {[r.city, r.st].filter(Boolean).join(", ")}
                    {magnitude(r) && <em>{magnitude(r)}</em>}
                    {hailFx &&
                      r.kind === "hail" &&
                      r.mag !== null &&
                      r.mag > 0 && <HailBadge inches={r.mag} compact />}
                  </b>
                  {r.remark && <span>{r.remark}</span>}
                  <small>
                    {ago(r.valid, now)} · {r.source || "Report"}
                    {mi !== null && ` · ${Math.round(mi)} mi away`}
                  </small>
                </span>
              </li>
            )}
          />
        </div>
      )}
      {hailFx && <HailScale />}
      <p className={s.muted}>
        Reports via the Iowa Environmental Mesonet, from NWS Local Storm
        Reports.
      </p>
    </div>
  );
}
