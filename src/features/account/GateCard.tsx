"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/Button";
import { ALL_PAGES } from "@/lib/nav/registry";
import s from "./GuestGate.module.css";

/** The welcome itself: Sign Up or Log In, or skip to the Homepage. */
export function GateCard({
  want,
  close,
}: {
  /** The members' page they asked for, when that is what opened it. */
  want: string | null;
  close: (to?: string) => void;
}) {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);
  const page =
    want && ALL_PAGES.find((p) => `/${p.slug}` === want.replace(/\/$/, ""));
  const next = want ? `?next=${encodeURIComponent(want)}` : "";

  return (
    <div
      className={s.back}
      role="dialog"
      aria-modal="true"
      aria-labelledby="gate-title"
    >
      <div className={s.card}>
        <div className={s.rings} aria-hidden>
          <i />
          <i />
          <i />
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element -- tiny static logo */}
        <img
          src="/brand/sswx-logo-288.webp"
          alt="StormSync Media"
          width={121}
          height={128}
          className={s.logo}
        />
        <h2 id="gate-title" className={s.title}>
          Your weather, synced to you
        </h2>
        <p className={s.sub}>
          Live radar, local briefs, storm timing and more, built around where
          you live.
        </p>
        {want && (
          <p className={s.note}>
            {page ? `${page.label} is` : "That page is"} for members. Sign up or
            log in to open it.
          </p>
        )}
        <Button
          variant="primary"
          live
          className="w-full"
          onClick={() => close(`/signup${next}`)}
        >
          Sign Up
        </Button>
        <Button
          className="w-full"
          still="ring"
          onClick={() => close(`/login${next}`)}
        >
          Log In
        </Button>
        <button type="button" className={s.skip} onClick={() => close()}>
          Skip to the Homepage
        </button>
      </div>
    </div>
  );
}
