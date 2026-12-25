"use client";

import dynamic from "next/dynamic";
import { useState, useTransition } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { DESIGNS, type Design } from "@/lib/designs";
import { designIn, type Designs } from "@/lib/designStarts";
import { setDesign } from "./actions";
import s from "./Designs.module.css";

const IconGallery = dynamic(() =>
  import("./IconGallery").then((m) => m.IconGallery),
);

/** Admin → Designs: every design with its choices; a tap puts one on for everyone. */
export function DesignSwitches({ initial }: { initial: Designs }) {
  const [picks, setPicks] = useState(initial);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");
  const [, start] = useTransition();
  const put = (id: string, choice: string) => {
    const was = picks;
    setPicks({ ...picks, [id]: choice });
    setBusy(id);
    setErr("");
    start(async () => {
      const r = await setDesign(id, choice).catch(() => ({
        error: "That design couldn't be saved. Check your connection.",
      }));
      if (r.error) {
        setErr(r.error);
        setPicks(was);
      }
      setBusy("");
    });
  };
  return (
    <div className="grid gap-4">
      {err && (
        <p role="alert" className="text-sm font-bold text-accent">
          {err}
        </p>
      )}
      {(DESIGNS as readonly Design[]).map((d) => {
        const on = designIn(picks, d.id);
        return (
          <section key={d.id} className={s.card} aria-busy={busy === d.id}>
            <h2>{d.name}</h2>
            <p className={s.where}>
              {d.where}
              {d.href && (
                <>
                  {" · "}
                  <Link href={d.href}>Open it</Link>
                </>
              )}
            </p>
            <div className={s.choices} role="group" aria-label={d.name}>
              {d.choices.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={on === c.id}
                  disabled={busy === d.id}
                  onClick={() => on !== c.id && put(d.id, c.id)}
                >
                  <i aria-hidden>
                    <Check />
                  </i>
                  <span>
                    <b>{c.name}</b>
                    <small>{c.note}</small>
                  </span>
                </button>
              ))}
            </div>
            {d.id === "weather-icons" && <IconGallery />}
          </section>
        );
      })}
    </div>
  );
}
