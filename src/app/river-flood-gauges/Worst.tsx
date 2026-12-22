"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import type { Flow } from "@/lib/rivers/data";
import { byRiver, floods, ft, heading, type River } from "@/lib/rivers/read";
import { Detail } from "./Detail";
import { Head } from "./Head";
import { stateName, type Paint } from "./words";
import s from "./Rivers.module.css";

/** The country's worst rivers, one row each, with every gauge in trouble along them. */
export function Worst({
  gauges,
  c,
  narrowed,
}: {
  gauges: Flow[];
  c: Paint;
  /** A level or state is picked: list everything left, not only the five worst. */
  narrowed: boolean;
}) {
  const high = gauges.filter((g) => g.level !== "normal");
  const rivers = byRiver(high).slice(0, narrowed ? 30 : 5);
  const [open, setOpen] = useState<string | null | undefined>(undefined);
  if (!rivers.length)
    return (
      <p className={s.card}>
        {narrowed
          ? "No gauge matches what you picked."
          : "No river in the country is at action stage or higher right now."}
      </p>
    );
  return (
    <ol className={s.rivers}>
      {rivers.map((r, i) => {
        const key = `${r.key}-${r.gauges[0].id}`;
        return (
          <li key={key}>
            <Row
              r={r}
              rank={i + 1}
              c={c}
              // The worst one opens with the page; after that, one at a time.
              open={open === undefined ? i === 0 : open === key}
              onOpen={(on) => setOpen(on ? key : null)}
            />
          </li>
        );
      })}
    </ol>
  );
}

function Row({
  r,
  rank,
  c,
  open,
  onOpen,
}: {
  r: River<Flow>;
  rank: number;
  c: Paint;
  open: boolean;
  onOpen: (on: boolean) => void;
}) {
  const [id, setId] = useState(r.gauges[0].id);
  const g = r.gauges.find((x) => x.id === id) ?? r.gauges[0];
  const w = r.gauges[0];
  const flooding = r.gauges.filter((x) => floods(x.level)).length;
  const over =
    w.stage != null && w.flood != null
      ? Math.round((w.stage - w.flood) * 10) / 10
      : null;
  const way = heading(w);
  return (
    <section className={s.river} style={{ ["--c" as string]: c(w.level) }}>
      <button
        type="button"
        className={s.rowBtn}
        aria-expanded={open}
        onClick={() => onOpen(!open)}
      >
        <Head
          g={w}
          c={c}
          rank={rank}
          sub={`${r.states.map(stateName).join(" and ")}${r.gauges.length > 1 ? ` · ${r.gauges.length} gauges` : ""}`}
        />
        <span className={s.line}>
          <b>
            {w.stage == null ? "–" : ft(w.stage)} <small>{w.units}</small>
          </b>
          <span>
            {over == null
              ? ""
              : over >= 0
                ? `${ft(over)} ${w.units} over flood stage`
                : `${ft(-over)} ${w.units} below flood stage`}
            {w.name !== r.name ? ` at ${w.name}` : ""}
            {way === "rising" && w.crest
              ? `. Still rising, to ${ft(w.crest.stage)} ${w.units}`
              : ""}
          </span>
          <ChevronDown aria-hidden />
        </span>
      </button>
      {open && (
        <>
          {r.gauges.length > 1 && (
            <div
              className={s.along}
              role="group"
              aria-label={`Gauges on the ${r.name}`}
            >
              <small>
                {flooding
                  ? `${flooding} of ${r.gauges.length} in flood along it`
                  : "Along it"}
              </small>
              {r.gauges.slice(0, 14).map((x) => (
                <button
                  key={x.id}
                  type="button"
                  aria-pressed={x.id === g.id}
                  style={{ ["--c" as string]: c(x.level) }}
                  onClick={() => setId(x.id)}
                >
                  <i /> {x.name}
                </button>
              ))}
            </div>
          )}
          <Detail key={g.id} g={g} c={c} />
        </>
      )}
    </section>
  );
}
