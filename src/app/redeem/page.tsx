import type { Metadata } from "next";
import Link from "@/components/IntentLink";
import { Gift } from "lucide-react";
import { seoMeta } from "@/lib/seo/copy";
import { getRealViewer } from "@/lib/auth/viewer";
import { cleanGiftCode } from "@/lib/billing/gifts";
import { RedeemForm } from "./RedeemForm";
import s from "../gift/Gift.module.css";

export const generateMetadata = (): Promise<Metadata> =>
  seoMeta(
    "/redeem",
    "Open your gift",
    "Redeem a StormSync Weather gift code.",
    {
      noindex: true,
    },
  );

/** Opens a gifted plan (W9-11). A guest makes the free account first and comes back here. */
export default async function Redeem({
  searchParams,
}: {
  searchParams: Promise<{ code?: string }>;
}) {
  const [{ code: raw }, viewer] = await Promise.all([
    searchParams,
    getRealViewer(),
  ]);
  const code = cleanGiftCode(raw) ?? "";
  const back = encodeURIComponent(`/redeem${code ? `?code=${code}` : ""}`);
  return (
    <main className={s.main}>
      <div className={s.card}>
        <div className={s.bow} aria-hidden>
          <Gift />
        </div>
        <p className={s.eyebrow}>StormSync Weather</p>
        <h1 className={`display ${s.h}`}>Open your gift</h1>
        {viewer.signedIn ? (
          <>
            <p className={s.sub}>
              Your plan starts free for the gifted time. No card needed to
              start.
            </p>
            <RedeemForm code={code} />
          </>
        ) : (
          <>
            <p className={s.sub}>
              Make your free account first (an email and a few quick questions);
              you come straight back here to open it.
            </p>
            <Link href={`/signup?next=${back}`} className={s.cta}>
              Create my account
            </Link>
            <Link href={`/login?next=${back}`} className={s.fine}>
              I already have an account
            </Link>
          </>
        )}
      </div>
    </main>
  );
}
