"use client";

import { useState } from "react";
import { Shuffle } from "lucide-react";
import { Sheet } from "@/features/admin/Sheet";
import { FITS, type FitId } from "@/lib/tv/fits";
import type { Caption } from "@/lib/social/caption";
import s from "./Panels.module.css";

export type PackAsk = { fits: FitId[]; cover: boolean; caption: string };

/** One tap for a whole post: every shape, a cover, and words made from what the page really says. */
export default function Pack({
  words,
  kind,
  server,
  seconds,
  onGo,
  onClose,
}: {
  words: Caption;
  kind: "image" | "gif" | "video";
  server: boolean;
  /** Story and end card, in seconds. */
  seconds: number;
  onGo: (p: PackAsk) => void;
  onClose: () => void;
}) {
  const [fits, setFits] = useState<FitId[]>([
    "facebook",
    "story",
    "square",
    "wide",
  ]);
  const [cover, setCover] = useState(true);
  const [at, setAt] = useState(0);
  const [text, setText] = useState(words.texts[0]);
  const [off, setOff] = useState<string[]>(words.tags.slice(8));
  const tags = words.tags.filter((t) => !off.includes(t));
  const n = fits.length + (cover ? 1 : 0);
  const what = kind === "image" ? "picture" : kind === "gif" ? "GIF" : "video";
  return (
    <Sheet title="Posting pack" onClose={onClose}>
      <div className={s.body}>
        <fieldset>
          <legend>Shapes</legend>
          <div className={s.shapes}>
            {FITS.map((f) => {
              const on = fits.includes(f.id);
              return (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() =>
                    setFits((l) =>
                      on ? l.filter((x) => x !== f.id) : [...l, f.id],
                    )
                  }
                >
                  <i>
                    <span
                      style={{ aspectRatio: `${f.w} / ${f.h}` }}
                      data-tall={f.h > f.w ? "" : undefined}
                    />
                  </i>
                  {f.label}
                </button>
              );
            })}
          </div>
          <label className={s.tick}>
            <input
              type="checkbox"
              checked={cover}
              onChange={(e) => setCover(e.target.checked)}
            />
            A cover with one big headline
          </label>
        </fieldset>
        <fieldset>
          <legend>Caption</legend>
          <textarea
            className={s.words}
            rows={7}
            maxLength={1800}
            value={text}
            aria-label="Caption"
            onChange={(e) => setText(e.target.value)}
          />
          <button
            type="button"
            className={s.quiet}
            onClick={() => {
              const x = (at + 1) % words.texts.length;
              setAt(x);
              setText(words.texts[x]);
            }}
          >
            <Shuffle size={15} aria-hidden />
            Another wording
          </button>
        </fieldset>
        <fieldset>
          <legend>Hashtags</legend>
          <div className={s.pick}>
            {words.tags.map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={!off.includes(t)}
                onClick={() =>
                  setOff((l) =>
                    l.includes(t) ? l.filter((x) => x !== t) : [...l, t],
                  )
                }
              >
                #{t}
              </button>
            ))}
          </div>
        </fieldset>
        <p className={s.empty}>
          {kind === "image"
            ? "Made on this device in under a minute, then saved or shared together."
            : server
              ? `Each ${what} is ${seconds} seconds. The server makes them, so you can close the app; the cover is made here first.`
              : `Each ${what} is ${seconds} seconds and is made here one after another. Keep this page open.`}
        </p>
      </div>
      <footer className={s.foot}>
        <button
          type="button"
          className={s.lit}
          disabled={!fits.length}
          onClick={() =>
            onGo({
              fits: FITS.filter((f) => fits.includes(f.id)).map((f) => f.id),
              cover,
              caption: [text.trim(), tags.map((t) => `#${t}`).join(" ")]
                .filter(Boolean)
                .join("\n\n"),
            })
          }
        >
          Make {n === 1 ? "it" : `all ${n}`}
        </button>
      </footer>
    </Sheet>
  );
}
