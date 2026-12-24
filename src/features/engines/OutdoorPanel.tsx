"use client";

import { Down } from "@/features/down/Down";
import { Wait } from "@/components/ui/Wait";
import { useUnits } from "@/features/units/store";
import { degree, delta, fmtTempU } from "@/lib/units";
import { pollWhileVisible } from "@/lib/client/poll";
import { useEffect, useState } from "react";
import { Camera, Check, MapPin, Star } from "lucide-react";
import { read as readPlaces } from "@/features/location/store";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { SPECIES, type SpeciesId } from "@/lib/engines/outdoor";
import { nextSunEvent } from "@/lib/sky/astro";
import { sendReport, type ReportKind } from "./report-actions";
import s from "./Engines.module.css";

export type Summary = {
  days: number;
  total: number;
  by: { from: number; n: number; avg: number | null }[];
} | null;

export type PlaceData = {
  at: string;
  hours: { t: number; v: number }[];
  best: { day: string; from: string; v: number }[];
  now: number;
  season?: string[];
  next?: { name: string; start: string } | null;
  state?: string;
  rut?: number;
  /** Firearms season's opening days: gun pressure moves deer to the night. */
  hunted?: boolean;
  legal?: { from: string; to: string } | null;
  stand?: string;
  colder?: number;
  trend?: string;
  front?: string | null;
  frontDay?: string | null;
  water?: { f: number; from: string };
  flow?: {
    name: string;
    miles: number;
    cfs: number;
    median: number;
    p95: number | null;
    rise: number;
    factor: number;
  } | null;
  majors?: string[];
  minors?: string[];
  species?: string;
};

const RUT = (b: number) =>
  b >= 1.5 ? "peak rut" : b >= 1.25 ? "pre-rut" : b > 1 ? "post-rut" : "";
const date = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

/** One place's next three days for Deer Activity or Fishing Bite. */
export function PlacePanel({
  kind,
  label,
  data,
  color,
}: {
  kind: "deer" | "fish";
  label: string;
  data: PlaceData | "error" | null;
  color: (v: number) => string;
}) {
  const u = useUnits();
  if (data === null)
    return <Wait as="tiles" h={184} say="Reading the forecast…" />;
  if (data === "error")
    return (
      <Down
        who="The forecast"
        note="Your place gets its score back when it does."
      />
    );
  const W = 288;
  const H = 70;
  const bw = W / data.hours.length;
  return (
    <div className="grid gap-3">
      <p className={s.readout}>
        <b style={{ color: color(data.now) }}>{data.now}</b>
        <span>
          {kind === "deer" ? "deer activity" : `${data.species} bite`} now near{" "}
          {label}
        </span>
      </p>
      <svg
        viewBox={`0 0 ${W} ${H + 14}`}
        className={s.chart}
        role="img"
        aria-label="The next three days, hour by hour"
      >
        {data.hours.map((h, i) => (
          <rect
            key={h.t}
            x={i * bw}
            y={H - (h.v / 100) * H}
            width={Math.max(1, bw - 0.6)}
            height={(h.v / 100) * H}
            fill={color(h.v)}
          >
            <title>{`${new Date(h.t).toLocaleString("en-US", { weekday: "short", hour: "numeric" })}: ${h.v}`}</title>
          </rect>
        ))}
        {[0, 24, 48].map((k) =>
          data.hours[k] ? (
            <text key={k} x={k * bw + 1} y={H + 12} className={s.axis}>
              {new Date(data.hours[k].t).toLocaleDateString("en-US", {
                weekday: "short",
              })}
            </text>
          ) : null,
        )}
      </svg>
      {data.best.length > 0 && (
        <p className={s.small}>
          <b>Best times:</b>{" "}
          {data.best.map((b) => `${b.day} ${b.from} (${b.v})`).join(" · ")}
        </p>
      )}
      {kind === "deer" && (
        <ul className={s.facts}>
          <li>
            <b>Season today:</b>{" "}
            {data.season?.length
              ? data.season.join(", ")
              : data.next
                ? `none; ${data.next.name} opens ${date(data.next.start)}`
                : "none listed"}{" "}
            ({data.state})
          </li>
          {data.legal && (
            <li>
              <b>Legal shooting hours today:</b> {data.legal.from} to{" "}
              {data.legal.to}
            </li>
          )}
          {data.stand && <li>{data.stand}</li>}
          {data.hunted && (
            <li>
              Gun season just opened here: hunting pressure pushes deer to move
              after dark for the first days, so daylight sightings drop.
            </li>
          )}
          {data.colder != null && (
            <li>
              {data.colder > 2
                ? `${delta(data.colder, u)}${degree(u)} colder than the past week: deer tend to move more.`
                : data.colder < -2
                  ? `${delta(-data.colder, u)}${degree(u)} warmer than the past week: expect less daytime movement.`
                  : "About as warm as the past week."}
              {data.rut && RUT(data.rut) ? ` It's the ${RUT(data.rut)}.` : ""}
            </li>
          )}
          <li className={s.fine}>
            Always check the state&apos;s hunting regulations; the season dates
            here are kept by StormSync.
          </li>
        </ul>
      )}
      {kind === "fish" && (
        <ul className={s.facts}>
          <li>
            <b>Pressure:</b> {data.trend}
            {data.front
              ? `; a front looks to pass about ${data.front} ${data.frontDay}`
              : ""}
          </li>
          {!!data.majors?.length && (
            <li>
              <b>Major periods:</b> {data.majors.join(", ")}
            </li>
          )}
          {!!data.minors?.length && (
            <li>
              <b>Minor periods:</b> {data.minors.join(", ")}
            </li>
          )}
          {data.water && (
            <li>
              <b>Water:</b> {fmtTempU(data.water.f, u)}, {data.water.from}
            </li>
          )}
          {data.flow && (
            <li>
              <b>River:</b> {data.flow.cfs.toLocaleString()} cubic feet a second
              at {data.flow.name} ({data.flow.miles} mi), {flowWords(data.flow)}
              {data.flow.factor < 1
                ? `; scores here are cut ${Math.round((1 - data.flow.factor) * 100)}% for high water`
                : ""}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

/** River flow against the gauge's normal for today, in words. */
function flowWords(f: NonNullable<PlaceData["flow"]>) {
  const r = f.cfs / f.median;
  const level =
    f.p95 && f.cfs > f.p95
      ? "running very high (top 5% for the date)"
      : r >= 2
        ? `about ${Math.round(r * 10) / 10}× normal for the date`
        : r >= 1.3
          ? "a bit above normal"
          : r >= 0.7
            ? "near normal"
            : "below normal";
  const trend =
    f.rise > 0.15 ? " and rising" : f.rise < -0.15 ? " and falling" : "";
  return level + trend;
}

export function SpeciesPicker({
  value,
  onChange,
}: {
  value: SpeciesId;
  onChange: (v: SpeciesId) => void;
}) {
  return (
    <div className={s.windows} role="group" aria-label="Species">
      {SPECIES.map((x) => (
        <button
          key={x.id}
          type="button"
          aria-pressed={value === x.id}
          onClick={() => onChange(x.id)}
        >
          {x.name.replace(/^(Largemouth|Channel) (.)/, (_, _w, c: string) =>
            c.toUpperCase(),
          )}
        </button>
      ))}
    </div>
  );
}

/** How members' reports line up with what the engine said there. */
export function ReportSummary({
  kind,
  sum,
}: {
  kind: ReportKind;
  sum: Summary;
}) {
  if (!sum) return null;
  if (sum.total < 5)
    return (
      <p className={s.small}>
        Members&apos; reports tune this engine. {sum.total} so far in the last{" "}
        {sum.days} days; the comparison shows once there are 5.
      </p>
    );
  if (kind === "rainbow") {
    const scored = sum.by.reduce((a, b) => a + b.n, 0);
    const caught = sum.by
      .filter((b) => b.from >= 20)
      .reduce((a, b) => a + b.n, 0);
    return (
      <p className={s.small}>
        Members reported {sum.total} rainbows in the last {sum.days} days;{" "}
        {scored ? Math.round((100 * caught) / scored) : 0}% were where we showed
        a chance.
      </p>
    );
  }
  const unit =
    kind === "sunset" ? "stars" : kind === "fish" ? "fish caught" : "deer seen";
  return (
    <p className={s.small}>
      Members&apos; reports, last {sum.days} days ({sum.total}):{" "}
      {sum.by
        .filter((b) => b.n)
        .map((b) => `scored ${b.from}+: ${b.avg} ${unit} on average`)
        .join(" · ")}
      .
    </p>
  );
}

/** Shrinks a photo in the browser to at most 1280 px, as JPEG. */
async function shrink(file: File) {
  const img = await createImageBitmap(file);
  const k = Math.min(1, 1280 / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * k);
  c.height = Math.round(img.height * k);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return new Promise<Blob>((ok, no) =>
    c.toBlob((b) => (b ? ok(b) : no(new Error("photo"))), "image/jpeg", 0.8),
  );
}

const ASK: Record<ReportKind, string> = {
  rainbow: "Seeing a rainbow? Tell us",
  sunset: "Rate tonight's sunset",
  fish: "Log a catch",
  deer: "Log deer you saw",
};

/** A member's report for an outdoor engine, from where they are now, with an optional photo. */
/** The place reports and prompts are for: the active saved place, read after mount. */
function homePlace() {
  const p = readPlaces();
  return p.list.find((x) => x.id === p.active) ?? p.list[0] ?? null;
}

/**
 * Post-launch A6 "rating prompt": true from sunset until 90 minutes after it at your saved
 * place, checked every minute, so the Sunset engine can ask for stars while the sky is fresh.
 */
export function useJustSet() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const tick = () => {
      const h = homePlace();
      if (!h) return setOn(false);
      const t = nextSunEvent(
        "sunset",
        h.lat,
        h.lon,
        new Date(Date.now() - 3 * 3600_000),
      );
      const ago = t ? Date.now() - t.getTime() : -1;
      setOn(ago >= 0 && ago <= 90 * 60_000);
    };
    const first = setTimeout(tick, 0);
    const stop = pollWhileVisible(tick, 60_000, { immediate: false });
    return () => {
      clearTimeout(first);
      stop();
    };
  }, []);
  return on;
}

/** Rainbow's sighting prompt: a listed spot of 30%+ within about 15 miles of your saved place. */
export function useRainbowHere(
  spots: { lat: number; lon: number; value: number }[],
) {
  const [here, setHere] = useState<{ lat: number; lon: number } | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setHere(homePlace()), 0);
    return () => clearTimeout(t);
  }, []);
  if (!here) return false;
  const k = Math.cos((here.lat * Math.PI) / 180);
  return spots.some(
    (x) =>
      x.value >= 30 &&
      Math.hypot((x.lat - here.lat) * 111, (x.lon - here.lon) * 111 * k) <= 25,
  );
}

export function ReportBox({
  kind,
  species,
  prompt,
}: {
  kind: ReportKind;
  species?: string;
  /** Shown open with this heading (the sunset and rainbow prompts) until it is closed. */
  prompt?: string;
}) {
  const [opened, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const open = opened || (!!prompt && !dismissed);
  const [n, setN] = useState(kind === "sunset" ? 0 : 1);
  const [detail, setDetail] = useState(kind === "deer" ? "both" : "");
  const [photo, setPhoto] = useState<File | null>(null);
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState("");

  // The one saved place, the same everywhere on the site; no separate location prompt here.
  const where = () =>
    new Promise<{ lat: number; lon: number }>((ok, no) => {
      const p = readPlaces();
      const a = p.list.find((x) => x.id === p.active) ?? p.list[0];
      if (a) ok({ lat: a.lat, lon: a.lon });
      else no(new Error("place"));
    });

  const send = async () => {
    if (kind === "sunset" && !n) return setError("Pick 1 to 5 stars.");
    setState("busy");
    setError("");
    try {
      const at = await where().catch(() => null);
      if (!at) {
        setState("idle");
        return setError(
          "Set your location with the place button at the top of the page, then send the report.",
        );
      }
      let path: string | null = null;
      if (photo) {
        const sb = supabaseBrowser();
        const {
          data: { user },
        } = await sb.auth.getUser();
        if (!user) {
          setState("idle");
          return setError("Sign in to send a photo.");
        }
        path = `${user.id}/${Date.now()}.jpg`;
        const { error: up } = await sb.storage
          .from("outdoor")
          .upload(path, await shrink(photo), { contentType: "image/jpeg" });
        if (up) path = null;
      }
      const r = await sendReport({
        kind,
        ...at,
        rating: kind === "rainbow" ? null : n,
        detail: kind === "fish" ? (species ?? "") : detail,
        photo: path,
      });
      if ("error" in r) {
        setState("idle");
        return setError(r.error);
      }
      setState("done");
    } catch {
      setState("idle");
      setError("That didn't go through. Try again.");
    }
  };

  if (state === "done")
    return (
      <p className={s.small}>
        <Check aria-hidden className="inline w-4" /> Thanks! Your report helps
        tune this engine.
      </p>
    );
  if (!open)
    return (
      <button type="button" className={s.ask} onClick={() => setOpen(true)}>
        <MapPin aria-hidden /> {ASK[kind]}
      </button>
    );
  return (
    <section
      className={s.card}
      data-prompt={prompt && !opened ? "" : undefined}
    >
      <header>
        <h3>{prompt && !opened ? prompt : ASK[kind]}</h3>
        {prompt && !opened ? (
          <button
            type="button"
            className={s.ask}
            onClick={() => setDismissed(true)}
          >
            Not now
          </button>
        ) : (
          <small>From where you are now</small>
        )}
      </header>
      {kind === "sunset" && (
        <div className={s.stars} role="group" aria-label="Stars">
          {[1, 2, 3, 4, 5].map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={n >= k}
              aria-label={`${k} star${k > 1 ? "s" : ""}`}
              onClick={() => setN(k)}
            >
              <Star aria-hidden />
            </button>
          ))}
        </div>
      )}
      {(kind === "fish" || kind === "deer") && (
        <label className={s.field}>
          <span>{kind === "fish" ? "How many caught" : "How many deer"}</span>
          <input
            type="number"
            min={0}
            max={99}
            value={n}
            onChange={(e) => setN(Number(e.target.value))}
          />
        </label>
      )}
      {kind === "deer" && (
        <div className={s.windows} role="group" aria-label="Which">
          {["bucks", "does", "both"].map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={detail === d}
              onClick={() => setDetail(d)}
            >
              {d}
            </button>
          ))}
        </div>
      )}
      <label className={s.photo}>
        <Camera aria-hidden />
        <span>{photo ? photo.name : "Add a photo (optional)"}</span>
        <input
          type="file"
          accept="image/*"
          onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
        />
      </label>
      {error && <p className={s.small}>{error}</p>}
      <button
        type="button"
        className={s.ask}
        disabled={state === "busy"}
        onClick={send}
      >
        {state === "busy" ? "Sending…" : "Send"}
      </button>
    </section>
  );
}
