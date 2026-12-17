"use client";

import { useEffect, useState } from "react";

export type Found = { lat: number; lon: number; label: string };
type Hit = { name: string; st: string; lat: number; lon: number };

/**
 * Type a city and state ("Norman, OK") or a street address and pick a match: fills a place's
 * latitude, longitude and name. City search runs on the built in place list (cached a month);
 * a query that starts with a house number asks the Census address finder.
 */
export function PlaceFind({
  pick,
  className,
  inputClass,
}: {
  pick: (p: Found) => void;
  className?: string;
  inputClass?: string;
}) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Found[]>([]);
  const [note, setNote] = useState("");
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) return;
    const addr = /^\d+\s+\S/.test(term);
    const ac = new AbortController();
    const t = setTimeout(
      () => {
        setNote(addr ? "Looking up the address…" : "");
        fetch(
          addr
            ? `/api/geo/address?q=${encodeURIComponent(term)}`
            : `/api/geo/search?q=${encodeURIComponent(term)}`,
          { signal: ac.signal },
        )
          .then((r) => r.json())
          .then((j: { places?: Hit[]; hit?: Found | null; error?: string }) => {
            const list: Found[] = addr
              ? j.hit
                ? [j.hit]
                : []
              : (j.places ?? []).map((p) => ({
                  lat: p.lat,
                  lon: p.lon,
                  label: `${p.name}, ${p.st}`,
                }));
            setHits(list);
            setNote(
              list.length
                ? ""
                : (j.error ??
                    (addr
                      ? "No match for that address."
                      : "No US place by that name.")),
            );
          })
          .catch(() => {});
      },
      addr ? 700 : 250,
    );
    return () => {
      clearTimeout(t);
      ac.abort();
    };
  }, [q]);
  return (
    <div className={className} style={{ position: "relative" }}>
      <span>Find a place</span>
      <input
        className={inputClass}
        type="search"
        value={q}
        placeholder="City and state, or a street address"
        aria-label="Find a place by city and state or street address"
        onChange={(e) => {
          setQ(e.target.value);
          if (e.target.value.trim().length < 2) {
            setHits([]);
            setNote("");
          }
        }}
      />
      {(hits.length > 0 || note) && q.trim().length >= 2 && (
        <ul
          role="listbox"
          style={{
            position: "absolute",
            zIndex: 20,
            left: 0,
            right: 0,
            top: "100%",
            margin: 0,
            padding: 4,
            listStyle: "none",
            background: "var(--surface)",
            border: "1px solid var(--line)",
            borderRadius: 8,
            maxHeight: 240,
            overflowY: "auto",
          }}
        >
          {note && (
            <li style={{ padding: "6px 8px", opacity: 0.75 }}>{note}</li>
          )}
          {hits.map((h) => (
            <li key={`${h.lat},${h.lon},${h.label}`}>
              <button
                type="button"
                role="option"
                aria-selected={false}
                style={{ width: "100%", textAlign: "left", padding: "6px 8px" }}
                onClick={() => {
                  pick(h);
                  setQ(h.label);
                  setHits([]);
                  setNote("");
                }}
              >
                {h.label}
                <small style={{ opacity: 0.6, marginLeft: 8 }}>
                  {h.lat.toFixed(2)}, {h.lon.toFixed(2)}
                </small>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
