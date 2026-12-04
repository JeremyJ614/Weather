"use client";

import { useEffect, useId, useRef, useState } from "react";
import { MapPin, Search, Waves } from "lucide-react";
import type { Gauge } from "@/lib/flood/gauges";
import type { PlaceHit } from "@/lib/geo/search";
import s from "@/features/location/PlaceSearch.module.css";

type Hit = { kind: "gauge"; g: Gauge } | { kind: "place"; p: PlaceHit };

/**
 * River Outlook search: a river ("ohio river", "arkansas river ok") or any US place (its
 * nearest river gauge). Suggestions come from our own NWS gauge and Census place indexes.
 */
export function RiverSearch({
  onPick,
}: {
  onPick: (g: Gauge, near?: string) => void;
}) {
  const id = useId();
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const ctl = useRef<AbortController | null>(null);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) return;
    const t = setTimeout(async () => {
      ctl.current?.abort();
      ctl.current = new AbortController();
      try {
        const r = await fetch(
          `/api/flood/rivers?q=${encodeURIComponent(term)}`,
          { signal: ctl.current.signal },
        );
        const b = (await r.json()) as { gauges: Gauge[]; places: PlaceHit[] };
        setHits([
          ...b.gauges.map((g) => ({ kind: "gauge" as const, g })),
          ...b.places.map((p) => ({ kind: "place" as const, p })),
        ]);
        setAt(0);
      } catch {
        /* superseded or offline: keep the last list */
      }
    }, 140);
    return () => clearTimeout(t);
  }, [q]);

  const shown = q.trim().length < 2 ? [] : hits;
  const choose = async (k: number) => {
    const h = shown[k];
    if (!h) return;
    setErr(null);
    if (h.kind === "gauge") onPick(h.g);
    else {
      try {
        const r = await fetch(
          `/api/flood/rivers?lat=${h.p.lat}&lon=${h.p.lon}`,
        );
        const b = (await r.json()) as { gauges: Gauge[] };
        if (!b.gauges[0]) throw new Error();
        onPick(b.gauges[0], `${h.p.name}, ${h.p.st}`);
      } catch {
        setErr("No river gauge was found near there.");
        return;
      }
    }
    setQ("");
    setHits([]);
    setOpen(false);
  };

  return (
    <div className={s.wrap}>
      <div className={s.field}>
        <Search className={s.icon} aria-hidden />
        <input
          role="combobox"
          aria-expanded={open && shown.length > 0}
          aria-controls={`${id}-list`}
          aria-activedescendant={
            open && shown.length ? `${id}-opt-${at}` : undefined
          }
          aria-autocomplete="list"
          aria-label="Search a river or a place"
          placeholder="A river or a place"
          value={q}
          autoComplete="off"
          enterKeyHint="search"
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
            setErr(null);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setAt((a) => Math.min(shown.length - 1, a + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setAt((a) => Math.max(0, a - 1));
            } else if (e.key === "Enter" && shown.length) {
              e.preventDefault();
              choose(at);
            } else if (e.key === "Escape") setOpen(false);
          }}
        />
      </div>
      {open && shown.length > 0 && (
        <ul id={`${id}-list`} role="listbox" className={s.list}>
          {shown.map((h, k) => (
            <li
              key={h.kind === "gauge" ? h.g.lid : `${h.p.name}-${h.p.st}`}
              id={`${id}-opt-${k}`}
              role="option"
              aria-selected={k === at}
              className={s.opt}
              style={{ ["--i" as string]: k }}
              onPointerDown={(e) => e.preventDefault()}
              onPointerEnter={() => setAt(k)}
              onClick={() => choose(k)}
            >
              {h.kind === "gauge" ? (
                <>
                  <Waves aria-hidden />
                  <span>
                    <b>{h.g.name}</b>
                    <small>River gauge · {h.g.st}</small>
                  </span>
                </>
              ) : (
                <>
                  <MapPin aria-hidden />
                  <span>
                    <i>
                      <b>{h.p.name}</b>, {h.p.st}
                    </i>
                    <small>Place · its nearest river</small>
                  </span>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {err && (
        <p className={s.err} role="status">
          {err}
        </p>
      )}
    </div>
  );
}
