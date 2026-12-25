"use client";

import { useState, useTransition, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Eye, EyeOff, Pin, PinOff } from "lucide-react";
import { ManyBar, SelectButton, Tick, useMany } from "@/features/admin/Many";
import { Swipe, type Act } from "@/features/admin/Swipe";
import { curateStories, type Op } from "./actions";
import s from "./Stories.module.css";

export type StoryRow = {
  url: string;
  title: string;
  source: string;
  severity: number;
  state: "pin" | "hide" | null;
  home: boolean;
};

const ACT: Record<Op, [label: string, icon: ReactNode]> = {
  pin: ["Pin", <Pin key="i" aria-hidden />],
  unpin: ["Unpin", <PinOff key="i" aria-hidden />],
  hide: ["Hide", <EyeOff key="i" aria-hidden />],
  unhide: ["Show", <Eye key="i" aria-hidden />],
  up: ["Up", <ArrowUp key="i" aria-hidden />],
  down: ["Down", <ArrowDown key="i" aria-hidden />],
};

/** The homepage's stories: slide one to pin or hide it, hold one to change several. */
export function StoryList({ rows }: { rows: StoryRow[] }) {
  const [busy, start] = useTransition();
  const [on, setOn] = useState<ReadonlySet<string>>(new Set());
  const many = useMany(rows.map((r) => r.url));
  const run = (urls: string[], op: Op) => {
    setOn(new Set(urls));
    start(async () => {
      await curateStories(urls, op);
      many.stop();
    });
  };
  const act = (r: StoryRow, op: Op): Act => ({
    id: op,
    label: ACT[op][0],
    icon: ACT[op][1],
    run: () => run([r.url], op),
  });
  const picked = rows.filter((r) => many.has(r.url));
  return (
    <>
      <div className={s.head}>
        <p>Slide a story for its buttons.</p>
        <SelectButton many={many} />
      </div>
      <ol className={s.list}>
        {rows.map((r) => {
          const inside = (
            <>
              <small>
                <b>{r.source}</b> · severity {r.severity}
                {r.state === "pin" && " · pinned"}
                {r.home
                  ? " · on the homepage"
                  : r.state === "hide"
                    ? " · hidden"
                    : " · below the top 15"}
              </small>
              <span>{r.title}</span>
            </>
          );
          return (
            <li
              key={r.url}
              data-state={r.state ?? undefined}
              data-busy={(busy && on.has(r.url)) || undefined}
            >
              <Swipe
                picking={many.on}
                onHold={() => many.start(r.url)}
                acts={
                  r.state === "pin"
                    ? [act(r, "up"), act(r, "down"), act(r, "unpin")]
                    : r.state === "hide"
                      ? [act(r, "unhide")]
                      : [act(r, "pin"), act(r, "hide")]
                }
              >
                {many.on ? (
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={many.has(r.url)}
                    className={s.row}
                    onClick={() => many.toggle(r.url)}
                  >
                    <Tick on={many.has(r.url)} />
                    <span className={s.text}>{inside}</span>
                  </button>
                ) : (
                  <a
                    href={r.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    draggable={false}
                    className={s.row}
                  >
                    <span className={s.text}>{inside}</span>
                  </a>
                )}
              </Swipe>
            </li>
          );
        })}
      </ol>
      <ManyBar many={many} one="story" more="stories" busy={busy}>
        {(
          [
            ["pin", picked.some((r) => r.state !== "pin")],
            ["unpin", picked.some((r) => r.state === "pin")],
            ["hide", picked.some((r) => r.state !== "hide")],
            ["unhide", picked.some((r) => r.state === "hide")],
          ] as [Op, boolean][]
        ).map(
          ([op, can]) =>
            (can || !picked.length) && (
              <button
                key={op}
                type="button"
                onClick={() =>
                  run(
                    picked
                      .filter((r) =>
                        op === "pin"
                          ? r.state !== "pin"
                          : op === "unpin"
                            ? r.state === "pin"
                            : op === "hide"
                              ? r.state !== "hide"
                              : r.state === "hide",
                      )
                      .map((r) => r.url),
                    op,
                  )
                }
              >
                {ACT[op][1]}
                {ACT[op][0]}
              </button>
            ),
        )}
      </ManyBar>
    </>
  );
}
