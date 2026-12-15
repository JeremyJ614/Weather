import type { Metadata } from "next";
import { Gift } from "lucide-react";
import { seoMeta } from "@/lib/seo/copy";
import { getBilling } from "@/lib/billing/server";
import { GiftForm } from "./GiftForm";
import s from "./Gift.module.css";

export const generateMetadata = (): Promise<Metadata> =>
  seoMeta(
    "/gift",
    "Gift a plan",
    "Give a month or a year of StormSync Weather: live radar, outlooks, warnings and storm chasing tools, delivered as a gift card by email.",
  );

/** Gift a plan (W9-11): buy a month or a year of SSWX for someone else. */
export default async function GiftPage({
  searchParams,
}: {
  searchParams: Promise<{ sent?: string }>;
}) {
  const [{ sent }, billing] = await Promise.all([searchParams, getBilling()]);
  const tiers = billing.tiers
    .filter((t) => t.month > 0)
    .map(({ id, name, month, year }) => ({ id, name, month, year }));
  return (
    <main className={s.main}>
      <div className={s.card}>
        <div className={s.bow} aria-hidden>
          <Gift />
        </div>
        <p className={s.eyebrow}>StormSync Weather</p>
        <h1 className={`display ${s.h}`}>
          {sent ? "Your gift is on its way" : "Gift a plan"}
        </h1>
        {sent ? (
          <p className={s.sub}>
            We&apos;re emailing them a gift card with their code now, and a copy
            to you. Thanks for sharing the sky.
          </p>
        ) : (
          <>
            <p className={s.sub}>
              A month or a year of live radar, outlooks, warnings and storm
              tools, delivered as a gift card by email.
            </p>
            <GiftForm tiers={tiers} />
          </>
        )}
      </div>
    </main>
  );
}
