"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CloudFog,
  CloudHail,
  CloudLightning,
  Droplets,
  Navigation,
  Snowflake,
  Sparkles,
  Tornado,
  Wind,
} from "lucide-react";
import type { Analysis } from "@/lib/soundings/thermo";
import { heading, whatToExpect, type Hazard } from "@/lib/soundings/explain";
import s from "./Soundings.module.css";

const ICON: Record<Hazard, typeof Wind> = {
  storms: CloudLightning,
  tornado: Tornado,
  hail: CloudHail,
  wind: Wind,
  flood: Droplets,
  winter: Snowflake,
  fog: CloudFog,
};
const RISK = ["Unlikely", "Low", "Possible", "High"];

/** Rounded so nearby hours and points share one forecaster's read (and its cache). */
function readQuery(a: Analysis, where: string, when: string) {
  const r = (v: number | null | undefined, step: number) =>
    v == null ? "" : String(Math.round(v / step) * step);
  const above = a.levels.slice(1).filter((l) => l[0] >= 500);
  const warm = above.length ? Math.max(...above.map((l) => l[2])) : null;
  const q = new URLSearchParams({
    sbcape: r(a.sb.cape, 100),
    mlcape: r(a.ml.cape, 100),
    mucape: r(a.mu.cape, 100),
    mlcin: r(a.ml.cin, 25),
    lcl: r(a.ml.lclM, 100),
    s1: r(a.shear1, 5),
    s6: r(a.shear6, 5),
    srh1: r(a.srh1, 25),
    srh3: r(a.srh3, 25),
    stp: a.stp == null ? "" : String(Math.round(a.stp * 2) / 2),
    scp: a.scp == null ? "" : String(Math.round(a.scp)),
    pw: String(Math.round(a.pwatIn * 10) / 10),
    lr03: a.lapse03 == null ? "" : String(Math.round(a.lapse03 * 2) / 2),
    lr75: a.lapse75 == null ? "" : String(Math.round(a.lapse75 * 2) / 2),
    frz: r(a.frzFt, 500),
    t: String(Math.round(a.levels[0][2])),
    td: a.levels[0][3] == null ? "" : String(Math.round(a.levels[0][3])),
    warm: warm == null ? "" : String(Math.round(warm)),
    mv: (heading(a.rm) ?? "").replace(/[^a-z0-9 ]/gi, ""),
    where,
    when,
  });
  for (const [k, v] of [...q.entries()]) if (v === "") q.delete(k);
  return `/api/soundings/read?${q}`;
}

/**
 * What to expect (Fix list #44 B2): the weather a sounding points to, hazard by hazard, with a
 * forecaster's written read (Gemini) under it. The hazards are worked out here instantly; the
 * written read loads when the hour stops changing.
 */
export function ExpectCard({
  a,
  where,
  when,
  paused,
}: {
  a: Analysis;
  where: string;
  when: string;
  paused: boolean;
}) {
  const e = useMemo(() => whatToExpect(a), [a]);
  const url = readQuery(a, where, when);
  const [want, setWant] = useState<string | null>(null);
  const [res, setRes] = useState<{
    url: string;
    body?: string;
    by?: string;
    error?: string;
  } | null>(null);

  // Ask once the hour has sat still for a moment (no requests while a loop plays).
  useEffect(() => {
    if (!paused) return;
    const t = setTimeout(() => setWant(url), 900);
    return () => clearTimeout(t);
  }, [url, paused]);
  useEffect(() => {
    if (!want) return;
    let live = true;
    fetch(want)
      .then((r) => r.json().then((j) => ({ ok: r.ok, j })))
      .then(
        ({ ok, j }) =>
          live &&
          setRes(
            ok
              ? { url: want, body: j.body, by: j.by }
              : { url: want, error: j.error ?? "Not available right now." },
          ),
      )
      .catch(
        () => live && setRes({ url: want, error: "Not available right now." }),
      );
    return () => {
      live = false;
    };
  }, [want]);
  const read = res?.url === url ? res : null;

  return (
    <section className={`${s.card} ${s.expect}`} aria-labelledby="expect-h">
      <h3 id="expect-h">What to expect</h3>
      <p className={s.lead}>{e.headline}</p>
      {e.items.length > 0 && (
        <ul className={s.hazards}>
          {e.items.map((h) => {
            const I = ICON[h.hazard];
            return (
              <li key={h.hazard} data-risk={h.risk}>
                <I aria-hidden />
                <div>
                  <p>
                    <b>{h.label}</b>
                    <span className={s.risk}>{RISK[h.risk]}</span>
                  </p>
                  <p>{h.text}</p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {e.motion && (
        <p className={s.motion}>
          <Navigation aria-hidden />
          Storms would move {e.motion}.
        </p>
      )}
      <div className={s.ai} aria-live="polite">
        <p className={s.aiHead}>
          <Sparkles aria-hidden />
          Forecaster&apos;s read
        </p>
        {read?.body ? (
          <>
            <p className={s.read}>{read.body}</p>
            <p className={s.muted}>
              Written by {read.by} from this sounding&apos;s numbers. Ours, not
              the NWS&apos;s.
            </p>
          </>
        ) : read?.error ? (
          <p className={s.muted}>{read.error}</p>
        ) : (
          <div className={s.skel} aria-label="Writing the read">
            <i />
            <i />
            <i />
          </div>
        )}
      </div>
    </section>
  );
}
