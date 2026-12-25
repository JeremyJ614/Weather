"use client";

import { useState } from "react";
import {
  Clapperboard,
  Image as Picture,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Star,
  X,
} from "lucide-react";
import { FITS } from "@/lib/tv/fits";
import type { Saved } from "@/lib/social/recipe";
import s from "./Panels.module.css";

const KIND = { image: "Picture", gif: "GIF", video: "Video" } as const;

/** Favorites and what was made lately: one tap makes it again with today's data. */
export default function Shelf({
  list,
  thumbs,
  nameOf,
  busy,
  note,
  onCancel,
  onMake,
  onOpen,
  onStar,
  onName,
  onDrop,
}: {
  list: Saved[];
  thumbs: Map<string, string>;
  nameOf: (scene: string) => string;
  /** What is being made right now, when it was started from here. */
  busy: { p: number; note: string; label: string; more: number } | null;
  note: string;
  onCancel: () => void;
  onMake: (r: Saved[]) => void;
  onOpen: (r: Saved) => void;
  onStar: (r: Saved) => void;
  onName: (r: Saved, name: string) => void;
  onDrop: (r: Saved) => void;
}) {
  const stars = list.filter((r) => r.star);
  const rest = list.filter((r) => !r.star);
  const [tab, setTab] = useState<"star" | "recent" | null>(null);
  const on = tab ?? (stars.length ? "star" : "recent");
  const shown = on === "star" ? stars : rest;
  return (
    <section className={`panel ${s.shelf}`} aria-label="Make again">
      <header>
        <div className={s.tabs} role="tablist" aria-label="Your posts">
          {(
            [
              ["star", "Favorites", stars.length],
              ["recent", "Recent", rest.length],
            ] as const
          ).map(([id, label, n]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={on === id}
              onClick={() => setTab(id)}
            >
              {label}
              <small>{n}</small>
            </button>
          ))}
        </div>
        {on === "star" && stars.length > 1 && (
          <button
            type="button"
            className={s.all}
            onClick={() => onMake(stars)}
            title="Makes every favorite, one after another, with today's data"
          >
            <Play size={15} aria-hidden />
            Make all {stars.length}
          </button>
        )}
      </header>
      {busy && (
        <div className={s.run} role="status">
          <i style={{ transform: `scaleX(${busy.p})` }} />
          <span>
            <b>{busy.label}</b>
            <small>
              {busy.note}
              {busy.more ? ` · ${busy.more} more in line` : ""}
            </small>
          </span>
          <button type="button" onClick={onCancel}>
            Stop
          </button>
        </div>
      )}
      {note && (
        <p className={s.note} role="status">
          {note}
        </p>
      )}
      {shown.length ? (
        <ul className={s.strip} key={on}>
          {shown.map((r) => {
            const f = FITS.find((x) => x.id === r.spec.fit)!;
            const name = r.name || nameOf(r.spec.scene);
            const t = thumbs.get(r.hash);
            return (
              <li key={r.id}>
                <div className={s.thumb}>
                  <span
                    style={{ aspectRatio: `${f.w} / ${f.h}` }}
                    data-tall={f.h > f.w ? "" : undefined}
                  >
                    {t ? (
                      // eslint-disable-next-line @next/next/no-img-element -- a picture kept on this device
                      <img src={t} alt="" />
                    ) : r.spec.kind === "image" ? (
                      <Picture size={26} aria-hidden />
                    ) : (
                      <Clapperboard size={26} aria-hidden />
                    )}
                  </span>
                  <button
                    type="button"
                    className={s.star}
                    aria-pressed={r.star}
                    aria-label={
                      r.star
                        ? `Take ${name} out of favorites`
                        : `Add ${name} to favorites`
                    }
                    onClick={() => onStar(r)}
                  >
                    <Star size={17} aria-hidden />
                  </button>
                </div>
                <input
                  key={r.name}
                  className={s.name}
                  defaultValue={name}
                  maxLength={80}
                  aria-label={`Name of ${name}`}
                  onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                  onBlur={(e) => {
                    const v = e.target.value.trim();
                    if (v && v !== name) onName(r, v);
                    else e.target.value = name;
                  }}
                />
                <small>
                  {r.spec.pack.length
                    ? `Pack of ${r.spec.pack.length + (r.spec.cover ? 1 : 0)}`
                    : f.label}{" "}
                  · {KIND[r.spec.kind]}
                  {r.uses > 1 ? ` · ${r.uses} times` : ""}
                </small>
                <div className={s.acts}>
                  <button
                    type="button"
                    className={s.again}
                    onClick={() => onMake([r])}
                    aria-label={`Make ${name} again`}
                  >
                    <RotateCcw size={15} aria-hidden />
                    {busy ? "Add to line" : "Make again"}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpen(r)}
                    aria-label={`Open ${name} to change it`}
                    title="Open it to change something first"
                  >
                    <SlidersHorizontal size={16} aria-hidden />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDrop(r)}
                    aria-label={`Remove ${name} from this list`}
                    title="Remove from this list"
                  >
                    <X size={16} aria-hidden />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className={s.empty}>
          {on === "star"
            ? "Tap the star on anything under Recent and it stays here, on every device."
            : "What you make shows up here, ready to make again in one tap."}
        </p>
      )}
    </section>
  );
}
