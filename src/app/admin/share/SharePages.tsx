"use client";

import { useMemo, useState, useTransition } from "react";
import { SCENE_BY_ID } from "@/features/tv/scenes";
import { FITS, type FitId } from "@/lib/tv/settings";
import { STATE_CODES } from "@/lib/map/stateBounds";
import {
  DEFAULT_LOOK,
  LOOKS,
  SHARE_GROUPS,
  shareUrl,
} from "@/lib/tv/share-pages";
import { saveLook } from "./actions";
import s from "./Share.module.css";

const SITE = "https://weather.sswx.space";
const DAYS = [1, 3, 7, 14, 30, 60, 90, 180, 365, 730];

/**
 * Admin → Share pages (Fix list #44 B1): any of the owner's chosen screens alone, drawn as on
 * Weather Center TV but clean (title and legend only), with a link, embed code and capture.
 */
export function SharePages({
  looks: saved,
}: {
  looks: Record<string, string>;
}) {
  const [id, setId] = useState("globe-jet");
  const [fit, setFit] = useState<FitId | "any">("facebook");
  const [looks, setLooks] = useState(saved);
  const [days, setDays] = useState(30);
  const [state, setState] = useState("US");
  const [zoom, setZoom] = useState(0);
  const [warn, setWarn] = useState(true);
  const [copied, setCopied] = useState("");
  const [note, setNote] = useState("");
  const [saving, start] = useTransition();
  const [find, setFind] = useState("");

  const def = SCENE_BY_ID.get(id);
  const opt = useMemo(() => {
    const o: Record<string, string | number> = {};
    if (LOOKS[id]) o.look = looks[id] ?? DEFAULT_LOOK[id] ?? LOOKS[id][0].id;
    if (id === "tracks-warn")
      Object.assign(o, { days, state, zoom, warn: warn ? 1 : 0 });
    return o;
  }, [id, looks, days, state, zoom, warn]);
  const f = fit === "any" ? undefined : fit;
  const url = shareUrl(SITE, id, { fit: f, opt });
  const preview = shareUrl("", id, { fit: f, opt });
  const shape = FITS.find((x) => x.id === fit);
  const ar = shape ? `${shape.w} / ${shape.h}` : "16 / 9";
  const embed = `<iframe src="${shareUrl(SITE, id, { fit: f, opt, embed: true })}" title="${def?.title ?? "SSWX Weather"}" style="width:100%;max-width:${!shape || shape.ar >= 1 ? "100%" : "560px"};aspect-ratio:${ar};border:0;border-radius:16px;background:#04060c" allow="fullscreen" loading="lazy"></iframe>`;

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(""), 1800);
    } catch {
      setCopied("");
    }
  };
  const pickLook = (look: string) => {
    setLooks((l) => ({ ...l, [id]: look }));
    start(async () => {
      const r = await saveLook(id, look);
      setNote(r.error ?? "Saved: share links and the TV use this design.");
    });
  };

  const groups = SHARE_GROUPS.map((g) => ({
    ...g,
    ids: g.ids.filter(
      (x) =>
        SCENE_BY_ID.has(x) &&
        (!find ||
          `${g.label} ${SCENE_BY_ID.get(x)!.name}`
            .toLowerCase()
            .includes(find.toLowerCase())),
    ),
  })).filter((g) => g.ids.length);

  return (
    <div className={s.wrap}>
      <aside className={`panel ${s.side}`}>
        <input
          className={s.input}
          placeholder="Find a page"
          value={find}
          onChange={(e) => setFind(e.target.value)}
          aria-label="Find a page"
        />
        <nav className={s.groups} aria-label="Share pages">
          {groups.map((g) => (
            <section key={g.label}>
              <h3>{g.label}</h3>
              {g.ids.map((x) => (
                <button
                  key={x}
                  type="button"
                  aria-pressed={x === id}
                  onClick={() => setId(x)}
                >
                  {SCENE_BY_ID.get(x)!.name}
                  {LOOKS[x] && <small>2 designs</small>}
                </button>
              ))}
            </section>
          ))}
        </nav>
      </aside>

      <section className={`panel ${s.main}`}>
        <header className={s.head}>
          <div>
            <small>{def?.kick}</small>
            <h2>{def?.name}</h2>
          </div>
          <div className={s.actions}>
            <button type="button" onClick={() => copy(url, "link")}>
              {copied === "link" ? "Copied" : "Copy link"}
            </button>
            <button type="button" onClick={() => copy(embed, "embed")}>
              {copied === "embed" ? "Copied" : "Copy embed"}
            </button>
            <a href={preview} target="_blank" rel="noopener">
              Open
            </a>
            <a href={`/admin/capture?path=${encodeURIComponent(preview)}`}>
              Picture / video
            </a>
          </div>
        </header>

        <div className={s.controls}>
          <div className={s.pills} role="group" aria-label="Where is it going?">
            <button
              type="button"
              aria-pressed={fit === "any"}
              onClick={() => setFit("any")}
            >
              Any screen
            </button>
            {FITS.map((x) => (
              <button
                key={x.id}
                type="button"
                aria-pressed={fit === x.id}
                onClick={() => setFit(x.id)}
                title={x.hint}
              >
                {x.label}
              </button>
            ))}
          </div>

          {LOOKS[id] && (
            <div className={s.looks} role="radiogroup" aria-label="Design">
              {LOOKS[id].map((l) => (
                <button
                  key={l.id}
                  type="button"
                  role="radio"
                  aria-checked={opt.look === l.id}
                  disabled={saving}
                  onClick={() => pickLook(l.id)}
                >
                  <b>{l.label}</b>
                  <small>{l.hint}</small>
                </button>
              ))}
            </div>
          )}

          {id === "tracks-warn" && (
            <div className={s.row}>
              <label>
                <span>Time frame</span>
                <select
                  value={days}
                  onChange={(e) => setDays(Number(e.target.value))}
                >
                  {DAYS.map((d) => (
                    <option key={d} value={d}>
                      {d === 1 ? "Last 24 hours" : `Last ${d} days`}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span>State</span>
                <select
                  value={state}
                  onChange={(e) => setState(e.target.value)}
                >
                  <option value="US">Whole country</option>
                  {STATE_CODES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span>Zoom {zoom > 0 ? `+${zoom}` : zoom}</span>
                <input
                  type="range"
                  min={-2}
                  max={4}
                  step={0.5}
                  value={zoom}
                  onChange={(e) => setZoom(Number(e.target.value))}
                />
              </label>
              <label className={s.check}>
                <input
                  type="checkbox"
                  checked={warn}
                  onChange={(e) => setWarn(e.target.checked)}
                />
                <span>Tornado warnings</span>
              </label>
            </div>
          )}
          {note && (
            <p className={s.note} role="status">
              {note}
            </p>
          )}
        </div>

        <div className={s.stage}>
          <iframe
            key={preview}
            src={preview}
            title={`Preview: ${def?.name ?? id}`}
            className={s.frame}
            style={{ aspectRatio: ar }}
            loading="lazy"
          />
        </div>
      </section>
    </div>
  );
}
