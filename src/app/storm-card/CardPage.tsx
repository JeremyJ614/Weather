"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "@/components/IntentLink";
import type { Colors } from "@/lib/colors/pick";
import { pick } from "@/lib/colors/pick";
import { RARITY, type Card } from "@/lib/stormcard/core";
import { cardDef } from "@/lib/stormcard/style";
import { StormCard } from "@/features/stormcard/Card";
import {
  collectCard,
  myCards,
  type Collected,
} from "@/features/stormcard/actions";
import p from "./CardPage.module.css";

export function CardPage({
  card,
  colors,
}: {
  card: Card | null;
  colors: Colors;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [mine, setMine] = useState<Collected[] | null | undefined>(undefined);
  const [msg, setMsg] = useState("");
  const [busy, start] = useTransition();
  useEffect(() => {
    myCards().then(setMine, () => setMine(null));
  }, []);

  // Tilt toward the pointer (or a phone's touch), transform only.
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const b = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - b.left) / b.width - 0.5;
    const y = (e.clientY - b.top) / b.height - 0.5;
    el.style.transform = `rotateY(${x * 24}deg) rotateX(${-y * 20}deg)`;
    el.style.setProperty("--fx", String(x * 2));
  };
  const leave = () => {
    if (ref.current) ref.current.style.transform = "";
  };

  if (!card)
    return (
      <p className={p.empty}>
        No storm reports in the last two weeks, so there is no card to collect
        yet.
      </p>
    );
  const have = mine?.some((m) => m.day === card.day);
  return (
    <div className={p.wrap}>
      <div className={p.tilt} onPointerMove={move} onPointerLeave={leave}>
        <StormCard
          card={card}
          colors={colors}
          cardRef={ref}
          style={{ ["--cw" as string]: "min(420px, 86vw)" }}
        />
      </div>
      <div className={p.actions}>
        {mine === null ? (
          <Link href="/login?next=/storm-card" className={p.btn}>
            Sign in to collect
          </Link>
        ) : (
          <button
            className={p.btn}
            disabled={busy || have || mine === undefined}
            onClick={() =>
              start(async () => {
                const r = await collectCard(card.day);
                if ("error" in r) setMsg(r.error);
                else {
                  setMsg("Added to your collection.");
                  setMine(await myCards());
                }
              })
            }
          >
            {have
              ? "In your collection"
              : busy
                ? "Collecting…"
                : "Collect this card"}
          </button>
        )}
        {msg && <span className={p.msg}>{msg}</span>}
      </div>
      {!!mine?.length && (
        <section className={p.coll}>
          <h2>Your collection · {mine.length}</h2>
          <ul>
            {mine.map((m) => {
              const r = Math.max(
                0,
                RARITY.indexOf(m.rarity as (typeof RARITY)[number]),
              );
              return (
                <li
                  key={m.day}
                  style={{
                    ["--frame" as string]: pick(
                      colors,
                      `card:${r}`,
                      cardDef(`card:${r}`),
                    ),
                  }}
                >
                  <Link href={`/storm-card?day=${m.day}`}>
                    <b>{m.name}</b>
                    <span>
                      {m.day} · {m.rarity}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <p className={p.how}>
        How a card is made: the day&apos;s SPC storm reports are chained into
        storms by time and place, the storm with the most tornadoes, biggest
        hail, strongest wind and longest track wins, and its rarity comes from
        those same numbers. The portrait is the national radar mosaic at the
        storm&apos;s peak report.
      </p>
    </div>
  );
}
