"use client";
/* eslint-disable @next/next/no-img-element -- the album's photos are our own WebP files in /public; next/image would spend Vercel's free optimizations */

import { useEffect, useState } from "react";
import { Helix, type HelixItem } from "@/components/fx/Helix";
import { SLIDES } from "./slides";
import s from "./PhotoDay.module.css";

/** Two decks from the album: the storm seen from the ground, and the big sky seen from above. */
export const DECKS = [
  {
    id: "ground",
    name: "On the ground",
    note: "Supercells, funnels and lightning up close",
    from: 0,
    to: 7,
  },
  {
    id: "sky",
    name: "Big sky",
    note: "Towers, hurricanes and storms from space",
    from: 7,
    to: SLIDES.length,
  },
] as const;

/** One photo a day, the same for everyone: the day of the year (UTC) picks from the album. */
export function photoIndexFor(now: Date, count = SLIDES.length) {
  const day = Math.floor(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) /
      86_400_000,
  );
  return ((day % count) + count) % count;
}

const itemOf = (i: number): HelixItem => ({
  key: SLIDES[i].src,
  src: SLIDES[i].src,
  label: SLIDES[i].name,
});

export function PhotoOfTheDay() {
  const [today] = useState(() => photoIndexFor(new Date()));
  const [deck, setDeck] = useState<(typeof DECKS)[number] | null>(null);
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const photo = SLIDES[today];
  const items = deck
    ? SLIDES.slice(deck.from, deck.to).map((_, k) => itemOf(deck.from + k))
    : [];
  const shown = deck ? SLIDES[deck.from + at] : photo;

  // The deck unfolds one frame after it mounts, so the stack visibly opens into the helix.
  useEffect(() => {
    if (!deck) return;
    const f = requestAnimationFrame(() =>
      requestAnimationFrame(() => setOpen(true)),
    );
    return () => cancelAnimationFrame(f);
  }, [deck]);

  const pick = (d: (typeof DECKS)[number]) => {
    setAt(d.from <= today && today < d.to ? today - d.from : 0);
    setDeck(d);
  };
  const close = () => {
    setOpen(false);
    window.setTimeout(() => setDeck(null), 750);
  };

  return (
    <section className={s.root} aria-label="Photo of the day">
      <header className={s.head}>
        <small>{deck ? deck.name : "Photo of the day"}</small>
        <h3>{shown.name}</h3>
        <p>{shown.line}</p>
      </header>
      {!deck && (
        <figure className={s.hero}>
          <img
            src={photo.src}
            alt={`${photo.name}: ${photo.line}`}
            width={900}
            height={600}
            loading="lazy"
            decoding="async"
          />
        </figure>
      )}
      {deck && (
        <Helix
          key={deck.id}
          items={items}
          start={at}
          open={open}
          label={`${deck.name}: ${items.length} photos`}
          onSelect={setAt}
        />
      )}
      <p className={s.about}>{shown.about}</p>
      {!deck ? (
        <div className={s.decks}>
          <p className={s.lead}>Open the album</p>
          {DECKS.map((d) => (
            <button
              key={d.id}
              type="button"
              className={s.deck}
              onClick={() => pick(d)}
            >
              <span className={s.pile} aria-hidden="true">
                {[2, 1, 0].map((k) => (
                  <i
                    key={k}
                    style={{
                      backgroundImage: `url(${SLIDES[Math.min(d.from + k, d.to - 1)].src})`,
                    }}
                  />
                ))}
              </span>
              <b>{d.name}</b>
              <small>
                {d.to - d.from} photos · {d.note}
              </small>
            </button>
          ))}
        </div>
      ) : (
        <button type="button" className={s.back} onClick={close}>
          Back to the decks
        </button>
      )}
      <p className={s.credit}>
        Photo: {shown.credit}.{" "}
        <a href={shown.page} target="_blank" rel="noreferrer">
          Source
        </a>
      </p>
    </section>
  );
}
