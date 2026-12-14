"use client";

import { useState } from "react";
import { STATE_NAME } from "@/lib/map/areas";
import s from "../widgets/Widgets.module.css";

const SITE = "https://weather.sswx.space";
const THIS_YEAR = new Date().getUTCFullYear();
const YEARS = Array.from({ length: 16 }, (_, i) => THIS_YEAR - i);
const STATES = Object.entries(STATE_NAME).sort((a, b) =>
  a[1].localeCompare(b[1]),
);
const RATINGS = ["", "EF1", "EF2", "EF3", "EF4", "EF5"];

/** Pick a year, an area, a minimum rating and a format; get a link that always works. */
export function DataBuilder() {
  const [year, setYear] = useState(
    new Date().getUTCMonth() >= 2 ? THIS_YEAR : THIS_YEAR - 1,
  );
  const [state, setState] = useState("");
  const [min, setMin] = useState("");
  const [format, setFormat] = useState<"csv" | "json">("csv");
  const [copied, setCopied] = useState("");
  const query = new URLSearchParams({ year: String(year) });
  if (state) query.set("state", state);
  if (min) query.set("min", min);
  query.set("format", format);
  const url = `${SITE}/api/public/tornadoes?${query}`;
  const sheet = `=IMPORTDATA("${url.replace("format=json", "format=csv")}")`;
  const copy = (text: string, what: string) =>
    navigator.clipboard?.writeText(text).then(() => {
      setCopied(what);
      setTimeout(() => setCopied(""), 1800);
    });
  return (
    <section className={s.wrap} aria-label="Build a data link">
      <div className={s.grid2}>
        <label className={s.field}>
          <span>Year</span>
          <select value={year} onChange={(e) => setYear(+e.target.value)}>
            {YEARS.map((y) => (
              <option key={y}>{y}</option>
            ))}
          </select>
        </label>
        <label className={s.field}>
          <span>Area</span>
          <select value={state} onChange={(e) => setState(e.target.value)}>
            <option value="">United States</option>
            {STATES.map(([a, n]) => (
              <option key={a} value={a}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <label className={s.field}>
          <span>Strength</span>
          <select value={min} onChange={(e) => setMin(e.target.value)}>
            {RATINGS.map((r) => (
              <option key={r} value={r}>
                {r ? `${r} or stronger` : "Every tornado"}
              </option>
            ))}
          </select>
        </label>
        <div className={s.field}>
          <span>Format</span>
          <div className={s.row} role="group" aria-label="Format">
            {(["csv", "json"] as const).map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={format === f}
                onClick={() => setFormat(f)}
              >
                {f.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
      </div>
      <label className={s.code}>
        <span>Your link</span>
        <textarea
          readOnly
          value={url}
          rows={2}
          onFocus={(e) => e.currentTarget.select()}
        />
      </label>
      <div className={s.row}>
        <a
          className={s.copy}
          href={url.replace(SITE, "")}
          target="_blank"
          rel="noopener"
        >
          Open {format.toUpperCase()}
        </a>
        <button
          type="button"
          className={s.copy}
          onClick={() => copy(url, "link")}
        >
          {copied === "link" ? "Copied" : "Copy link"}
        </button>
      </div>
      <label className={s.code}>
        <span>Google Sheets: paste into a cell and it fills itself</span>
        <textarea
          readOnly
          value={sheet}
          rows={2}
          onFocus={(e) => e.currentTarget.select()}
        />
      </label>
      <button
        type="button"
        className={s.copy}
        onClick={() => copy(sheet, "sheet")}
      >
        {copied === "sheet" ? "Copied" : "Copy formula"}
      </button>
    </section>
  );
}
