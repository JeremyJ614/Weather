"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Award, MessageSquare, ScanEye } from "lucide-react";
import { startLens } from "../../actions";
import { initials } from "@/features/admin/member/initials";
import s from "@/features/admin/member/Member.module.css";

const NoticeSheet = dynamic(() =>
  import("../Sheets").then((m) => m.NoticeSheet),
);
const BadgeSheet = dynamic(() => import("../Sheets").then((m) => m.BadgeSheet));

/** Who they are at a glance, and the three things done most often. */
export function MemberHead({
  id,
  name,
  place,
  facts,
  canView,
}: {
  id: string;
  name: string;
  place: string;
  facts: { text: string; lit?: boolean }[];
  canView: boolean;
}) {
  const router = useRouter();
  const [sheet, setSheet] = useState<"notice" | "badge" | null>(null);
  const to = [{ id, name }];
  return (
    <>
      <div className={s.top}>
        <i aria-hidden>{initials(name)}</i>
        <h1>{name}</h1>
        <p>{place}</p>
      </div>
      <div className={s.facts}>
        {facts.map((f) => (
          <span key={f.text} data-lit={f.lit || undefined}>
            {f.text}
          </span>
        ))}
      </div>
      <div className={s.quick}>
        <button type="button" onClick={() => setSheet("notice")}>
          <MessageSquare aria-hidden /> Message
        </button>
        <button type="button" onClick={() => setSheet("badge")}>
          <Award aria-hidden /> Give a badge
        </button>
        {canView && (
          <form action={startLens}>
            <input type="hidden" name="userId" value={id} />
            <button title="See the app exactly as they do">
              <ScanEye aria-hidden /> View as
            </button>
          </form>
        )}
      </div>
      {sheet === "notice" && (
        <NoticeSheet
          to={to}
          onClose={() => setSheet(null)}
          onDone={() => router.refresh()}
        />
      )}
      {sheet === "badge" && (
        <BadgeSheet
          to={to}
          onClose={() => setSheet(null)}
          onDone={() => router.refresh()}
        />
      )}
    </>
  );
}
