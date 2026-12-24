"use client";

import { Wait } from "@/components/ui/Wait";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import type { Analysis } from "@/lib/soundings/thermo";
import { SND_BANDS } from "@/lib/soundings/style";
import { HODO_TEXT, hodoShape } from "@/lib/soundings/hodoShape";
import { stormType } from "@/lib/soundings/stormType";
import { ExpectCard } from "./ExpectCard";
import s from "./Soundings.module.css";

/**
 * The sounding's four views (3D, Skew-T, hodograph, parameters), split from the page so each
 * loads with its tab and the page stays under its JavaScript budget.
 */
const chart = () => <Wait as="chart" h={420} />;
const SkewT = dynamic(
  () => import("@/features/soundings/SkewT").then((m) => m.SkewT),
  { loading: chart },
);
const Hodograph = dynamic(
  () => import("@/features/soundings/Hodograph").then((m) => m.Hodograph),
  { loading: chart },
);
const Hodo3D = dynamic(
  () => import("@/features/soundings/Hodo3D").then((m) => m.Hodo3D),
  { loading: chart, ssr: false },
);
const Sounding3D = dynamic(
  () => import("@/features/soundings/Sounding3D").then((m) => m.Sounding3D),
  { loading: chart },
);

function Legend({
  items,
}: {
  items: { label: string; color: string; dash?: boolean }[];
}) {
  return (
    <div className={s.legend}>
      {items.map((i) => (
        <span key={i.label}>
          <i
            style={{
              background: i.dash
                ? `repeating-linear-gradient(90deg, ${i.color} 0 4px, transparent 4px 7px)`
                : i.color,
            }}
          />
          {i.label}
        </span>
      ))}
    </div>
  );
}

export function View3D({
  a,
  parcel,
  c,
  viewRef,
}: {
  a: Analysis;
  parcel: Analysis["ml"];
  c: (k: string) => string;
  viewRef: React.RefObject<{ yaw: number; tilt: number } | null>;
}) {
  // Immersive 3D (fix list 10): on, the 3D wind spiral; off, the 3D hodograph with the CAPE
  // and cap on its height axis. On unless the member turned it off.
  const [immersive, setImmersive] = useState(true);
  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(IMMERSIVE_KEY);
    } catch {
      /* no storage */
    }
    // Read once after mount: storage is not there during the server render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (saved === "off") setImmersive(false);
  }, []);
  return (
    <div className={s.card}>
      <div className={s.switch3d}>
        <span>
          <b>Immersive 3D</b>
          <small>
            {immersive
              ? "The wind spiral: height rises up the middle; drag to turn it"
              : "The 3D hodograph with the fuel and the cap on its height axis"}
          </small>
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={immersive}
          onClick={() => {
            const on = !immersive;
            setImmersive(on);
            try {
              localStorage.setItem(IMMERSIVE_KEY, on ? "on" : "off");
            } catch {
              /* private mode: the choice lasts this visit */
            }
          }}
        >
          {immersive ? "On" : "Off"}
        </button>
      </div>
      {immersive ? (
        <Hodo3D a={a} c={c} />
      ) : (
        <Sounding3D a={a} parcel={parcel} c={c} viewRef={viewRef} />
      )}
      <Legend
        items={[
          ...SND_BANDS.map((b) => ({ label: b.label, color: c(b.key) })),
          ...(immersive
            ? []
            : [
                { label: "CAPE layer", color: c("cape") },
                { label: "Cap (CIN)", color: c("cin") },
              ]),
        ]}
      />
      <p className={s.muted}>
        {immersive
          ? "The wind at every height as a glowing tube rising from the ground: where it bends, the wind turns with height. Its shadow on the floor is the hodograph. It draws itself the first time you scroll to it; drag to turn it."
          : "Each arrow is the wind at that height; the colored line through their tips is the hodograph, its shadow on the floor. Drag to turn and tilt; pinch, scroll, double-tap or use + and − to zoom in. A curved, long trace means the shear that spins storms. On the height axis, red is the CAPE layer and blue the cap a storm has to break through."}
      </p>
    </div>
  );
}

const IMMERSIVE_KEY = "sswx-immersive-3d";

export function SkewPanel({
  a,
  parcel,
  c,
}: {
  a: Analysis;
  parcel: Analysis["ml"];
  c: (k: string) => string;
}) {
  return (
    <div className={s.card}>
      <SkewT a={a} parcel={parcel} c={c} />
      <Legend
        items={[
          { label: "Temperature", color: c("temp") },
          { label: "Dew point", color: c("dew") },
          { label: "Parcel", color: c("parcel"), dash: true },
          { label: "CAPE", color: c("cape") },
          { label: "CIN (cap)", color: c("cin") },
        ]}
      />
    </div>
  );
}

export function HodoPanel({ a, c }: { a: Analysis; c: (k: string) => string }) {
  const dir = (p: { u: number; v: number }) =>
    Math.round(((Math.atan2(-p.u, -p.v) * 180) / Math.PI + 360) % 360);
  return (
    <div className={s.card}>
      <Hodograph a={a} c={c} />
      <Legend
        items={SND_BANDS.map((b) => ({ label: b.label, color: c(b.key) }))}
      />
      <div className={s.keys}>
        {[
          {
            v: a.srh1 === null ? "–" : String(Math.round(a.srh1)),
            k: "0 to 1 km SRH",
          },
          {
            v: a.shear6 === null ? "–" : `${Math.round(a.shear6)} kt`,
            k: "0 to 6 km shear",
          },
          {
            v: a.stp === null ? "–" : a.stp.toFixed(1),
            k: "Sig tornado (STP)",
          },
        ].map((x) => (
          <p key={x.k}>
            <b>{x.v}</b>
            {x.k}
          </p>
        ))}
      </div>
      <ShapeRead a={a} />
      {a.rm && (
        <p className={s.muted}>
          Right-moving supercells would travel from {dir(a.rm)}° at{" "}
          {Math.round(Math.hypot(a.rm.u, a.rm.v))} kt. The shaded wedge is the
          0–1 km storm-relative helicity ({a.srh1} m²/s²). Rings every{" "}
          {Math.max(40, ...a.wind.map((p) => Math.hypot(p.u, p.v))) > 80
            ? 20
            : 10}{" "}
          kt.
        </p>
      )}
    </div>
  );
}

/** The hodograph's shape and what it favors (Upgrade A8). */
function ShapeRead({ a }: { a: Analysis }) {
  const h = hodoShape(a.wind, { srh1: a.srh1, mean: a.mean });
  if (!h) return null;
  const t = HODO_TEXT[h.kind];
  const turn = Math.round(Math.abs(h.turn6) / 5) * 5;
  const st = stormType(a, h);
  return (
    <div className={s.shape}>
      <p className={s.shapeK}>Storm type from this sounding</p>
      <p className={s.storm} data-family={st.family}>
        <b>{st.title}</b>
      </p>
      <p className={s.read}>{st.favors}</p>
      {st.why.length > 0 && (
        <ul className={s.why}>
          {st.why.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
      <p className={s.shapeK}>Hodograph shape</p>
      <p className={s.shapeT}>
        <b>{t.title}</b>
        <span>
          {Math.round(h.shear6)} kt of shear
          {h.kind !== "short" && turn >= 15
            ? ` · turns ${turn}° ${h.turn6 >= 0 ? "clockwise" : "counterclockwise"}`
            : ""}
        </span>
      </p>
      <p className={s.read}>
        {st.family === "none" ? `If storms could form: ${t.favors}` : t.favors}
      </p>
    </div>
  );
}

export function Numbers({ a }: { a: Analysis }) {
  const m = (v: number | null) =>
    v == null ? "–" : `${v.toLocaleString("en-US")} m`;
  const rows: [string, [string, string | number][]][] = [
    [
      "Instability",
      [
        ["SBCAPE / CIN", `${a.sb.cape} / ${a.sb.cin}`],
        ["MLCAPE / CIN", `${a.ml.cape} / ${a.ml.cin}`],
        [
          "MUCAPE",
          `${a.mu.cape}${a.mu.fromM > 50 ? ` (from ${a.mu.fromM} m)` : ""}`,
        ],
        ["0–3 km MLCAPE", a.ml.cape3],
        ["ML LCL", m(a.ml.lclM)],
        ["ML LFC", m(a.ml.lfcM)],
        ["ML EL", m(a.ml.elM)],
        ["Lifted index", a.sb.li ?? "–"],
      ],
    ],
    [
      "Wind",
      [
        ["0–1 km shear", a.shear1 == null ? "–" : `${a.shear1} kt`],
        ["0–3 km shear", a.shear3 == null ? "–" : `${a.shear3} kt`],
        ["0–6 km shear", a.shear6 == null ? "–" : `${a.shear6} kt`],
        ["0–1 km SRH", a.srh1 ?? "–"],
        ["0–3 km SRH", a.srh3 ?? "–"],
        [
          "Bunkers right",
          a.rm ? `${Math.round(Math.hypot(a.rm.u, a.rm.v))} kt` : "–",
        ],
      ],
    ],
    [
      "Moisture & lapse rates",
      [
        ["Precipitable water", `${a.pwatIn} in`],
        ["0–3 km lapse rate", a.lapse03 == null ? "–" : `${a.lapse03} °C/km`],
        [
          "700–500 mb lapse rate",
          a.lapse75 == null ? "–" : `${a.lapse75} °C/km`,
        ],
        [
          "Freezing level",
          a.frzFt == null ? "–" : `${a.frzFt.toLocaleString("en-US")} ft`,
        ],
      ],
    ],
    [
      "Composites",
      [
        ["Significant tornado (STP)", a.stp ?? "–"],
        ["Supercell (SCP)", a.scp ?? "–"],
      ],
    ],
  ];
  return (
    <div className="grid gap-3">
      {rows.map(([h, r]) => (
        <section key={h} className={s.card}>
          <h3>{h}</h3>
          <dl className={s.nums}>
            {r.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      <p className={s.muted}>
        CAPE and CIN in J/kg, SRH in m²/s², heights above ground.
      </p>
    </div>
  );
}

/** The Parameters tab: what the sounding means first, then the numbers. */
export function ParamsPanel({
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
  return (
    <div className="grid gap-3">
      <ExpectCard a={a} where={where} when={when} paused={paused} />
      <Numbers a={a} />
    </div>
  );
}
