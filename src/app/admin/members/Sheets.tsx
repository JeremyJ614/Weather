"use client";

import { useEffect, useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { Wait } from "@/components/ui/Wait";
import { Sheet } from "@/features/admin/Sheet";
import { Globe, tierColor } from "@/features/badges/Globe";
import { RARITIES } from "@/lib/badges";
import {
  badgeShelf,
  giveBadge,
  noticeToMany,
  planForMany,
  type Many,
} from "./bulk";
import a from "@/features/admin/Admin.module.css";
import s from "./Members.module.css";

export type Who = { id: string; name: string };
type Props = { to: Who[]; onClose: () => void; onDone?: () => void };

const names = (to: Who[]) =>
  to.length === 1
    ? to[0].name
    : to.length <= 3
      ? to.map((x) => x.name.split(" ")[0]).join(", ")
      : `${to.length} members`;

/** Runs a change and keeps its one-line answer. */
function useRun(onDone?: () => void) {
  const [said, setSaid] = useState<Many | null>(null);
  const [busy, start] = useTransition();
  const run = (fn: () => Promise<Many>) =>
    start(async () => {
      const r = await fn().catch(() => ({
        error: "It couldn't be saved. Check your connection and try again.",
      }));
      setSaid(r);
      if (!("error" in r) || !r.error) onDone?.();
    });
  return { said, busy, run };
}

const Said = ({ said }: { said: Many | null }) =>
  said && (
    <p role={said.error ? "alert" : "status"} className={s.said}>
      {said.error ?? said.ok}
    </p>
  );

const LEVELS = [
  ["info", "Info"],
  ["warning", "Heads up"],
  ["alert", "Alert"],
] as const;

/** A notice for one member or the picked ones. */
export function NoticeSheet({ to, onClose, onDone }: Props) {
  const [level, setLevel] = useState("info");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const { said, busy, run } = useRun(onDone);
  return (
    <Sheet title={`Message ${names(to)}`} onClose={onClose}>
      <div className={a.body}>
        {said?.ok ? (
          <>
            <Said said={said} />
            <Button type="button" variant="primary" onClick={onClose}>
              Done
            </Button>
          </>
        ) : (
          <>
            <div className={s.levels} role="radiogroup" aria-label="Level">
              {LEVELS.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={level === id}
                  onClick={() => setLevel(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            <input
              value={title}
              maxLength={80}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Title"
              aria-label="Title"
              className={s.field}
            />
            <textarea
              value={body}
              maxLength={400}
              rows={4}
              onChange={(e) => setBody(e.target.value)}
              placeholder="What do you want to tell them?"
              aria-label="Message"
              className={s.field}
            />
            <Said said={said} />
            <Button
              type="button"
              variant="primary"
              disabled={busy || !title.trim()}
              onClick={() =>
                run(() =>
                  noticeToMany(
                    to.map((x) => x.id),
                    { level, title, body },
                  ),
                )
              }
            >
              {busy ? "Sending…" : "Send"}
            </Button>
          </>
        )}
      </div>
    </Sheet>
  );
}

/** One badge for one member or the picked ones. Tapping a badge gives it. */
export function BadgeSheet({ to, onClose, onDone }: Props) {
  const [shelf, setShelf] = useState<Awaited<
    ReturnType<typeof badgeShelf>
  > | null>(null);
  const [fail, setFail] = useState(false);
  const { said, busy, run } = useRun(onDone);
  useEffect(() => {
    let on = true;
    badgeShelf()
      .then((x) => on && setShelf(x))
      .catch(() => on && setFail(true));
    return () => {
      on = false;
    };
  }, []);
  return (
    <Sheet title={`A badge for ${names(to)}`} onClose={onClose}>
      <div className={a.body}>
        <Said said={said} />
        {fail && <p className={s.said}>The badges didn’t load. Try again.</p>}
        {!shelf && !fail && <Wait as="tiles" h={320} label="badges" />}
        {shelf &&
          [...RARITIES].reverse().map((r) => {
            const of = shelf.badges.filter((b) => b.rarity === r);
            return (
              of.length > 0 && (
                <section
                  key={r}
                  style={
                    {
                      "--tier": tierColor(r, shelf.colors),
                    } as React.CSSProperties
                  }
                >
                  <h3 className={s.tier}>
                    <i aria-hidden /> {r[0].toUpperCase() + r.slice(1)}
                  </h3>
                  <ul className={s.shelf}>
                    {of.map((b) => (
                      <li key={b.id}>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            run(() =>
                              giveBadge(
                                to.map((x) => x.id),
                                b.id,
                              ),
                            )
                          }
                        >
                          <Globe badge={b} colors={shelf.colors} small />
                          <b>{b.name}</b>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )
            );
          })}
      </div>
    </Sheet>
  );
}

/** One plan for the picked members, with nothing to bill. */
export function PlanSheet({
  to,
  tiers,
  onClose,
  onDone,
}: Props & { tiers: { id: string; name: string }[] }) {
  const [tier, setTier] = useState("");
  const [cycle, setCycle] = useState<"month" | "year">("month");
  const { said, busy, run } = useRun(onDone);
  return (
    <Sheet title={`A plan for ${names(to)}`} onClose={onClose}>
      <div className={a.body}>
        {said?.ok ? (
          <>
            <Said said={said} />
            <Button type="button" variant="primary" onClick={onClose}>
              Done
            </Button>
          </>
        ) : (
          <>
            <p className={s.say}>
              Comped: their pages open right away and nothing is billed.
            </p>
            <div className={s.plans} role="radiogroup" aria-label="Plan">
              {tiers.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="radio"
                  aria-checked={tier === t.id}
                  onClick={() => setTier(t.id)}
                >
                  {t.name}
                </button>
              ))}
            </div>
            <div className={s.levels} role="radiogroup" aria-label="Billing">
              {(["month", "year"] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={cycle === c}
                  onClick={() => setCycle(c)}
                >
                  {c === "month" ? "Monthly" : "Yearly"}
                </button>
              ))}
            </div>
            <Said said={said} />
            <Button
              type="button"
              variant="primary"
              disabled={busy || !tier}
              onClick={() =>
                run(() =>
                  planForMany(
                    to.map((x) => x.id),
                    tier,
                    cycle,
                  ),
                )
              }
            >
              {busy
                ? "Saving…"
                : tier
                  ? `Set ${tiers.find((t) => t.id === tier)?.name}`
                  : "Pick a plan"}
            </Button>
          </>
        )}
      </div>
    </Sheet>
  );
}
