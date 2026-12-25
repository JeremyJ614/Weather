"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Award, CreditCard, MessageSquare } from "lucide-react";
import { ManyBar, SelectButton, Tick, useMany } from "@/features/admin/Many";
import { initials } from "@/features/admin/member/initials";
import { Swipe } from "@/features/admin/Swipe";
import type { Who } from "./Sheets";
import s from "./Members.module.css";

const NoticeSheet = dynamic(() =>
  import("./Sheets").then((m) => m.NoticeSheet),
);
const BadgeSheet = dynamic(() => import("./Sheets").then((m) => m.BadgeSheet));
const PlanSheet = dynamic(() => import("./Sheets").then((m) => m.PlanSheet));

export type MemberRow = Who & {
  place: string;
  joined: string;
  /** The last day they opened the app, and how many of the last 30. */
  seen: string | null;
  days: number;
  roles: string[];
  plan: string;
  comped: boolean;
  pages: string;
  referred: number;
};

const SORTS = [
  ["new", "Newest"],
  ["seen", "Here lately"],
  ["quiet", "Gone quiet"],
] as const;
type Sort = (typeof SORTS)[number][0];

const DAY = 864e5;
const ago = (day: string | null, today: string) => {
  if (!day) return "Never opened the app";
  const n = Math.round((Date.parse(today) - Date.parse(day)) / DAY);
  return n <= 0
    ? "Here today"
    : n === 1
      ? "Here yesterday"
      : n < 14
        ? `Here ${n} days ago`
        : n < 60
          ? `Quiet for ${Math.round(n / 7)} weeks`
          : `Quiet for ${Math.round(n / 30)} months`;
};

/** Admin → Members: slide a row for its actions, hold one to change several at once. */
export function MemberList({
  rows,
  tiers,
  today,
}: {
  rows: MemberRow[];
  tiers: { id: string; name: string }[];
  today: string;
}) {
  const router = useRouter();
  const [sort, setSort] = useState<Sort>("new");
  const [sheet, setSheet] = useState<{
    kind: "notice" | "badge" | "plan";
    to: Who[];
  } | null>(null);
  const list =
    sort === "new"
      ? rows
      : [...rows].sort((x, y) => {
          const [p, q] = [x.seen ?? "", y.seen ?? ""];
          return sort === "seen" ? q.localeCompare(p) : p.localeCompare(q);
        });
  const many = useMany(list.map((r) => r.id));
  const picked = () => rows.filter((r) => many.has(r.id));
  const one = (kind: "notice" | "badge", r: MemberRow) => () =>
    setSheet({ kind, to: [r] });
  const done = () => {
    many.stop();
    router.refresh();
  };
  return (
    <>
      <div className={s.head}>
        <div className={s.sorts} role="radiogroup" aria-label="Order">
          {SORTS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={sort === id}
              onClick={() => setSort(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <SelectButton many={many} />
      </div>
      <ul className={s.list}>
        {list.map((r) => {
          const inside = (
            <>
              {many.on ? (
                <Tick on={many.has(r.id)} />
              ) : (
                <span className={s.face} aria-hidden>
                  {initials(r.name)}
                </span>
              )}
              <span className={s.who}>
                <b>{r.name}</b>
                <small>{r.place}</small>
                <small data-seen={r.seen === today || undefined}>
                  {sort === "new"
                    ? `Joined ${r.joined}`
                    : ago(r.seen, today) +
                      (r.days > 1 ? ` · ${r.days} of 30 days` : "")}
                </small>
              </span>
              <span className={s.side}>
                {r.roles.map((x) => (
                  <em key={x}>{x}</em>
                ))}
                <span>
                  {r.plan}
                  {r.comped && ", comped"}
                </span>
                <span>{r.pages} pages</span>
                {r.referred > 0 && <span>{r.referred} referred</span>}
              </span>
            </>
          );
          return (
            <li key={r.id}>
              <Swipe
                picking={many.on}
                onHold={() => many.start(r.id)}
                acts={[
                  {
                    id: "note",
                    label: "Message",
                    icon: <MessageSquare aria-hidden />,
                    run: one("notice", r),
                  },
                  {
                    id: "badge",
                    label: "Badge",
                    icon: <Award aria-hidden />,
                    run: one("badge", r),
                  },
                ]}
              >
                {many.on ? (
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={many.has(r.id)}
                    className={s.row}
                    onClick={() => many.toggle(r.id)}
                  >
                    {inside}
                  </button>
                ) : (
                  <Link
                    href={`/admin/members/${r.id}`}
                    className={s.row}
                    draggable={false}
                  >
                    {inside}
                  </Link>
                )}
              </Swipe>
            </li>
          );
        })}
      </ul>
      <ManyBar many={many} one="member">
        {(
          [
            ["notice", "Message", MessageSquare],
            ["badge", "Badge", Award],
            ["plan", "Plan", CreditCard],
          ] as const
        ).map(([kind, label, Icon]) => (
          <button
            key={kind}
            type="button"
            onClick={() => setSheet({ kind, to: picked() })}
          >
            <Icon aria-hidden />
            {label}
          </button>
        ))}
      </ManyBar>
      {sheet?.kind === "notice" && (
        <NoticeSheet
          to={sheet.to}
          onClose={() => setSheet(null)}
          onDone={done}
        />
      )}
      {sheet?.kind === "badge" && (
        <BadgeSheet
          to={sheet.to}
          onClose={() => setSheet(null)}
          onDone={done}
        />
      )}
      {sheet?.kind === "plan" && (
        <PlanSheet
          to={sheet.to}
          tiers={tiers}
          onClose={() => setSheet(null)}
          onDone={done}
        />
      )}
    </>
  );
}
