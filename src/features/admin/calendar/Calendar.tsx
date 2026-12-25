"use client";

import Link from "next/link";
import { useCallback, useRef, useState, useTransition } from "react";
import {
  BellRing,
  ChevronLeft,
  ChevronRight,
  ListChecks,
  Newspaper,
  X,
  type LucideIcon,
} from "lucide-react";
import { NoticeForm } from "@/app/admin/notify/NoticeForm";
import { PollForm } from "@/app/admin/polls/PollForm";
import { move, takeOff, type Kind } from "@/app/admin/schedule/actions";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/features/admin/Sheet";
import { useUndo } from "@/features/admin/Undo";
import {
  dayOf,
  firstTime,
  mondayOf,
  moment,
  monthDays,
  plus,
  plusMonth,
  say,
  timeOf,
} from "./days";
import s from "./Calendar.module.css";

export type Item = {
  id: string;
  kind: Kind;
  title: string;
  /** When it goes out; null for a draft. A poll's is its Monday, as a day. */
  at: string | null;
  /** A member's name, for a notice only they get. */
  to?: string;
  votes?: number;
};
type Open =
  | { what: "notice" | "poll"; day: string }
  | { what: "move"; item: Item; day: string }
  | null;

const KIND: Record<Kind, [name: string, icon: LucideIcon]> = {
  post: ["News post", Newspaper],
  notice: ["Notice", BellRing],
  poll: ["Poll", ListChecks],
};
const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });

/**
 * The post calendar (upgrade 11.2, zzw7b:1): news posts, notices and polls by the day they go
 * out. Swipe the month, tap a day for its plan, and move a thing by tapping its new day. Posts
 * and notices need no timer of their own; the site already checks every ten minutes.
 */
export function Calendar({
  items,
  members,
}: {
  items: Item[];
  /** Null when this admin can't send notices; the same for polls. */
  members: { id: string; name: string }[] | null;
}) {
  const [now] = useState(() => new Date());
  const today = dayOf(now);
  const [day, setDay] = useState(today);
  const [ym, setYm] = useState(today.slice(0, 7));
  const [dir, setDir] = useState(0);
  const [moving, setMoving] = useState<Item | null>(null);
  const [open, setOpen] = useState<Open>(null);
  const [hidden, setHidden] = useState<string[]>([]);
  const [wrong, setWrong] = useState("");
  const [busy, start] = useTransition();
  const undo = useUndo();
  const grid = useRef<HTMLDivElement>(null);
  const from = useRef<[number, number] | null>(null);
  const swiped = useRef(false);

  const live = items.filter((i) => !hidden.includes(i.id));
  const drafts = live.filter((i) => !i.at);
  const byDay = new Map<string, Item[]>();
  for (const i of live)
    if (i.at && i.kind !== "poll") {
      const k = dayOf(new Date(i.at));
      byDay.set(k, [...(byDay.get(k) ?? []), i]);
    }
  for (const l of byDay.values()) l.sort((a, b) => (a.at! < b.at! ? -1 : 1));
  const pollOn = (d: string) =>
    live.find((i) => i.kind === "poll" && i.at! <= d && d <= plus(i.at!, 6));
  const out = (i: Item) =>
    i.kind === "poll"
      ? plus(i.at!, 6) < today || Boolean(i.votes)
      : i.at !== null && Date.parse(i.at) <= now.getTime();
  const next = live
    .filter((i) => i.at && !out(i) && i.at.slice(0, 10) >= today)
    .sort((a, b) => (a.at! < b.at! ? -1 : 1))
    .slice(0, 6);

  const turn = (n: number) => {
    setDir(n);
    setYm((m) => plusMonth(m, n));
  };
  const show = (d: string) => {
    const m = d.slice(0, 7);
    if (m !== ym) {
      setDir(m > ym ? 1 : -1);
      setYm(m);
    }
    setDay(d);
  };
  const tap = (d: string) => {
    if (swiped.current) return;
    if (!moving) return show(d);
    const last = moving.kind === "poll" ? plus(mondayOf(d), 6) : d;
    if (last < today) return setWrong("That day has passed. Pick one ahead.");
    show(d);
    setWrong("");
    setOpen({ what: "move", item: moving, day: d });
  };
  const pick = (i: Item) => {
    setMoving(i);
    setWrong("");
    grid.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  };
  const close = useCallback(() => setOpen(null), []);
  const off = (i: Item) => {
    setHidden((h) => [...h, i.id]);
    undo.later(
      i.kind === "post" ? "Back to a draft" : `${KIND[i.kind][0]} deleted`,
      () =>
        start(async () => {
          const bad = await takeOff(i.kind, i.id);
          if (bad) setWrong(bad);
          setHidden((h) => h.filter((x) => x !== i.id));
        }),
      () => setHidden((h) => h.filter((x) => x !== i.id)),
    );
  };

  const row = (i: Item, withDay = false) => {
    const [name, Icon] = KIND[i.kind];
    const done = out(i);
    const poll = i.kind === "poll";
    return (
      <li key={i.id} className={s.item} data-kind={i.kind}>
        <i aria-hidden>
          <Icon />
        </i>
        <div>
          <b>{i.title}</b>
          <small>
            {withDay && i.at && (
              <>
                {say(poll ? i.at : dayOf(new Date(i.at)), {
                  weekday: "short",
                  month: "short",
                  day: "numeric",
                })}
                {" · "}
              </>
            )}
            {!i.at
              ? "Draft"
              : poll
                ? `Open ${say(i.at, { month: "short", day: "numeric" })} to ${say(plus(i.at, 6), { month: "short", day: "numeric" })}`
                : clock(i.at)}
            {i.to && ` · to ${i.to}`}
            {poll && i.votes ? ` · ${i.votes} votes` : ""}
            {done && !poll && " · out"}
          </small>
        </div>
        <p>
          {!done && (
            <button type="button" disabled={busy} onClick={() => pick(i)}>
              {i.at ? "Move" : "Pick a day"}
            </button>
          )}
          {i.kind === "post" && (
            <Link href={`/admin/news/${i.id}`}>{done ? "Open" : "Edit"}</Link>
          )}
          {poll && <Link href="/admin/polls">Open</Link>}
          {!done && i.at && (
            <button type="button" disabled={busy} onClick={() => off(i)}>
              {i.kind === "post" ? "Unplan" : "Delete"}
            </button>
          )}
        </p>
        <span className="sr-only">{name}</span>
      </li>
    );
  };

  const poll = pollOn(day);
  const plan = [...(byDay.get(day) ?? []), ...(poll ? [poll] : [])];
  const ahead = day >= today;
  return (
    <div className={s.room}>
      <section className={s.cal} data-moving={moving ? "" : undefined}>
        <header>
          <button
            type="button"
            aria-label="Month before"
            onClick={() => turn(-1)}
          >
            <ChevronLeft aria-hidden />
          </button>
          <h2 aria-live="polite">
            {say(`${ym}-15`, { month: "long", year: "numeric" })}
          </h2>
          <button
            type="button"
            aria-label="Month after"
            onClick={() => turn(1)}
          >
            <ChevronRight aria-hidden />
          </button>
        </header>
        {moving && (
          <p className={s.where} role="status">
            <span>
              Tap the new {moving.kind === "poll" ? "week" : "day"} for{" "}
              <b>{moving.title}</b>
            </span>
            <button
              type="button"
              aria-label="Leave it where it is"
              onClick={() => setMoving(null)}
            >
              <X aria-hidden />
            </button>
          </p>
        )}
        <div className={s.names} aria-hidden>
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
            <span key={d}>{d}</span>
          ))}
        </div>
        <div
          key={ym}
          ref={grid}
          className={s.grid}
          data-dir={dir}
          onPointerDown={(e) => {
            swiped.current = false;
            from.current = [e.clientX, e.clientY];
          }}
          onPointerUp={(e) => {
            const f = from.current;
            from.current = null;
            if (!f) return;
            const x = e.clientX - f[0];
            if (
              Math.abs(x) < 56 ||
              Math.abs(x) < 1.6 * Math.abs(e.clientY - f[1])
            )
              return;
            swiped.current = true;
            turn(x < 0 ? 1 : -1);
          }}
          onPointerCancel={() => (from.current = null)}
          onKeyDown={(e) => {
            const by = {
              ArrowLeft: -1,
              ArrowRight: 1,
              ArrowUp: -7,
              ArrowDown: 7,
            }[e.key];
            if (!by) return;
            e.preventDefault();
            const to = plus(day, by);
            show(to);
            requestAnimationFrame(() =>
              document
                .querySelector<HTMLElement>(`[data-day="${to}"]`)
                ?.focus(),
            );
          }}
        >
          {monthDays(ym).map((d) => {
            const list = byDay.get(d) ?? [];
            const p = pollOn(d);
            const n = list.length + (p ? 1 : 0);
            return (
              <button
                key={d}
                type="button"
                data-day={d}
                data-out={d.slice(0, 7) !== ym || undefined}
                data-past={d < today || undefined}
                data-today={d === today || undefined}
                aria-pressed={d === day}
                tabIndex={d === day ? 0 : -1}
                aria-label={`${say(d, { weekday: "long", month: "long", day: "numeric" })}${n ? `, ${n} planned` : ""}`}
                onClick={() => tap(d)}
              >
                <span>{+d.slice(8)}</span>
                <span className={s.marks}>
                  {list.slice(0, 3).map((i) => (
                    <i key={i.id} data-kind={i.kind} />
                  ))}
                  {list.length > 3 && <small>+{list.length - 3}</small>}
                </span>
                {p && (
                  <u
                    data-first={d === p.at || undefined}
                    data-last={d === plus(p.at!, 6) || undefined}
                  />
                )}
              </button>
            );
          })}
        </div>
        <ul className={s.keys} aria-hidden>
          {(["post", "notice", "poll"] as const).map((k) => (
            <li key={k} data-kind={k}>
              <i />
              {KIND[k][0]}
            </li>
          ))}
          {(day !== today || ym !== today.slice(0, 7)) && (
            <li>
              <button type="button" onClick={() => show(today)}>
                Today
              </button>
            </li>
          )}
        </ul>
      </section>

      <section className={s.day}>
        <h2>
          {say(day, { weekday: "long", month: "long", day: "numeric" })}
          {day === today && <small>today</small>}
        </h2>
        {wrong && (
          <p role="alert" className={s.wrong}>
            {wrong}
          </p>
        )}
        {plan.length ? (
          <ul key={day}>{plan.map((i) => row(i))}</ul>
        ) : (
          <p className={s.none}>
            {ahead ? "Nothing planned yet." : "Nothing went out."}
          </p>
        )}
        {ahead && (
          <div className={s.add}>
            <Link
              prefetch={false}
              href={`/admin/news/new?at=${day}T${firstTime(day, now)}`}
              data-kind="post"
            >
              <Newspaper aria-hidden />
              News post
            </Link>
            {members && (
              <button
                type="button"
                data-kind="notice"
                onClick={() => setOpen({ what: "notice", day })}
              >
                <BellRing aria-hidden />
                Notice
              </button>
            )}
            <button
              type="button"
              data-kind="poll"
              disabled={Boolean(poll)}
              onClick={() => setOpen({ what: "poll", day })}
            >
              <ListChecks aria-hidden />
              Poll
            </button>
          </div>
        )}
      </section>

      {drafts.length > 0 && (
        <section className={s.day}>
          <h2>Drafts without a day</h2>
          <ul>{drafts.map((i) => row(i))}</ul>
        </section>
      )}
      <section className={s.day}>
        <h2>Coming up</h2>
        {next.length ? (
          <ul>{next.map((i) => row(i, true))}</ul>
        ) : (
          <p className={s.none}>
            Pick a day above and add the first thing to it.
          </p>
        )}
        <p className={s.none}>
          Posts and notices go out within ten minutes of their time, day or
          night. A poll opens on its Monday and closes that Sunday night.
        </p>
      </section>
      {undo.bar}

      {open?.what === "notice" && members && (
        <Sheet
          title={`Notice for ${say(open.day, { weekday: "short", month: "short", day: "numeric" })}`}
          onClose={close}
        >
          <NoticeForm
            members={members}
            at={`${open.day}T${firstTime(open.day, now)}`}
            onDone={close}
          />
        </Sheet>
      )}
      {open?.what === "poll" && (
        <Sheet
          title={`Poll for the week of ${say(mondayOf(open.day), { month: "short", day: "numeric" })}`}
          onClose={close}
        >
          <PollForm
            week={mondayOf(open.day)}
            first={mondayOf(today)}
            onDone={close}
          />
        </Sheet>
      )}
      {open?.what === "move" && (
        <MoveTo
          key={open.item.id + open.day}
          item={open.item}
          day={open.day}
          now={now}
          busy={busy}
          onClose={close}
          onMove={(to) =>
            start(async () => {
              const bad = await move(open.item.kind, open.item.id, to);
              setWrong(bad ?? "");
              setMoving(null);
              setOpen(null);
            })
          }
        />
      )}
    </div>
  );
}

function MoveTo({
  item,
  day,
  now,
  busy,
  onMove,
  onClose,
}: {
  item: Item;
  day: string;
  now: Date;
  busy: boolean;
  onMove: (to: string) => void;
  onClose: () => void;
}) {
  const poll = item.kind === "poll";
  const [time, setTime] = useState(() => {
    const kept = !poll && item.at ? timeOf(item.at) : firstTime(day, now);
    // The old time may already have passed on a day this near.
    return Date.parse(moment(day, kept)) > now.getTime()
      ? kept
      : firstTime(day, now);
  });
  return (
    <Sheet
      title={
        poll
          ? `Week of ${say(mondayOf(day), { month: "long", day: "numeric" })}`
          : say(day, { weekday: "long", month: "long", day: "numeric" })
      }
      onClose={onClose}
    >
      <form
        className={s.move}
        onSubmit={(e) => {
          e.preventDefault();
          onMove(poll ? day : moment(day, time));
        }}
      >
        <p>{item.title}</p>
        {!poll && (
          <label>
            Goes out at
            <input
              type="time"
              value={time}
              required
              onChange={(e) => setTime(e.target.value)}
            />
          </label>
        )}
        <Button type="submit" variant="primary" disabled={busy}>
          {busy ? "Moving…" : item.at ? "Move it here" : "Plan it"}
        </Button>
      </form>
    </Sheet>
  );
}
