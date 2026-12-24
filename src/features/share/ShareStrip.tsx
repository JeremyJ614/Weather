"use client";

import { Sparkles } from "lucide-react";
import { CardButtons } from "./LazyCardButtons";
import type { Only } from "./only";
import s from "./ShareStrip.module.css";

/**
 * The share panel for a page (A3, 2026-12-08): a lit strip with the page's share card and its
 * plain map or data (W18). `make` loads the card code only when someone taps, so a page carries
 * none of it. `ready` false (the map or data isn't there yet) holds the buttons back, with
 * `why` saying so.
 */
export function ShareStrip({
  make,
  only = "map",
  file,
  title,
  hint = "A 2160-pixel picture of this page, made for Facebook, Instagram, X and texts.",
  ready = true,
  why = "Loading, then you can share it.",
}: {
  make: (plain: boolean) => Promise<Blob>;
  /** What the plain download is (W18). */
  only?: Only;
  file: string;
  title: string;
  hint?: string;
  ready?: boolean;
  why?: string;
}) {
  return (
    <section className={s.strip} aria-label={`Share ${title}`}>
      <span className={s.sheen} aria-hidden />
      <span className={s.badge} aria-hidden>
        <Sparkles />
      </span>
      <div className={s.copy}>
        <b>Share {title}</b>
        <span>{ready ? hint : why}</span>
      </div>
      <div className={s.actions} data-off={!ready || undefined}>
        <CardButtons make={make} only={only} file={file} title={title} />
      </div>
    </section>
  );
}
