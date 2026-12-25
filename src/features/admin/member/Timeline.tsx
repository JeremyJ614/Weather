"use client";

import { useRef, useState } from "react";
import { ChevronDown, ExternalLink } from "lucide-react";
import { NavIcon } from "@/components/NavIcon";
import { Button } from "@/components/ui/Button";
import { rpcDirect } from "@/lib/supabase/direct";
import { stripePayments } from "@/app/admin/members/bulk";
import {
  clock,
  days,
  FILTERS,
  FOLD,
  folded,
  say,
  type Group,
  type Kind,
  type Row,
} from "./story";
import { Strip, type DayViews } from "./Strip";
import s from "./Member.module.css";

const PAGE = 60;
/** Past every row there is: the newest page. */
const soon = () => new Date(Date.now() + 864e5).toISOString();

/**
 * Everything one member did or received, newest first (upgrade 11.1, zzw7a:7). More of it comes
 * straight from the database, so reading a long story costs the site nothing.
 */
export function Timeline({
  id,
  first,
  views,
  today,
  now,
  tiers,
  tint,
}: {
  id: string;
  first: Row[];
  views: DayViews[];
  today: string;
  now: number;
  tiers: Record<string, string>;
  /** Each badge tier's color. */
  tint: Record<string, string>;
}) {
  const [kind, setKind] = useState<Kind | null>(null);
  const [rows, setRows] = useState(first);
  const [more, setMore] = useState(first.length >= PAGE);
  const [state, setState] = useState<"" | "busy" | "fail">("");
  const [from, setFrom] = useState<string | null>(null);
  const ask = useRef(0);
  const top = useRef<HTMLDivElement>(null);

  const load = async (k: Kind | null, before: string, add: boolean) => {
    const me = ++ask.current;
    setState("busy");
    const r = await rpcDirect<Row[]>("admin_member_timeline", {
      p_user: id,
      p_before: before,
      p_kind: k,
      p_limit: PAGE,
    });
    if (me !== ask.current) return;
    if (!r) return setState("fail");
    const got = r.data ?? [];
    setRows((was) => (add ? [...was, ...got] : got));
    setMore(got.length >= PAGE);
    setState("");
  };
  const pick = (k: Kind | null) => {
    setKind(k);
    setFrom(null);
    if (!k && first.length) {
      ask.current++;
      setRows(first);
      setMore(first.length >= PAGE);
      setState("");
    } else void load(k, soon(), false);
  };
  const jump = (day: string) => {
    setFrom(day === today ? null : day);
    // The end of that day in Central time; an hour of slack covers daylight time.
    const end = new Date(Date.parse(day) + 864e5 + 6 * 36e5).toISOString();
    void load(kind, day === today ? soon() : end, false);
    top.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  };
  const list = days(rows, kind === null, now);
  return (
    <div className={s.story}>
      <Strip views={views} today={today} onDay={jump} />
      <div ref={top} className={s.filters} role="radiogroup" aria-label="Show">
        {FILTERS.map(([k, label]) => (
          <button
            key={label}
            type="button"
            role="radio"
            aria-checked={kind === k}
            onClick={() => pick(k)}
          >
            {label}
          </button>
        ))}
      </div>
      {from && (
        <button type="button" className={s.back} onClick={() => pick(kind)}>
          Back to the newest
        </button>
      )}
      {kind === "money" && <Stripe id={id} />}
      <div
        className={s.days}
        data-busy={(state === "busy" && !rows.length) || undefined}
        aria-busy={state === "busy"}
      >
        {list.map((d) => (
          <section key={d.key}>
            <h3>{d.label}</h3>
            <ol>
              {d.groups.map((g) =>
                g.rows.length >= FOLD ? (
                  <Fold key={g.id} g={g} tiers={tiers} tint={tint} />
                ) : (
                  g.rows.map((r, i) => (
                    <Item
                      key={`${g.id}-${i}`}
                      r={r}
                      tiers={tiers}
                      tint={tint}
                    />
                  ))
                ),
              )}
            </ol>
          </section>
        ))}
        {!rows.length && state === "" && (
          <p className={s.nothing}>
            Nothing here{from ? " before that day" : " yet"}.
          </p>
        )}
        {state === "fail" && (
          <p role="alert" className={s.nothing}>
            That didn’t load. Check your connection and try again.
          </p>
        )}
      </div>
      {(more || state === "fail") && rows.length > 0 && (
        <Button
          type="button"
          disabled={state === "busy"}
          onClick={() => void load(kind, rows[rows.length - 1].at, true)}
        >
          {state === "busy" ? "Loading…" : "Show older"}
        </Button>
      )}
    </div>
  );
}

type Look = { tiers: Record<string, string>; tint: Record<string, string> };

function Item({ r, tiers, tint }: { r: Row } & Look) {
  const l = say(r, tiers);
  const [all, setAll] = useState(false);
  const cut = l.long && (l.detail?.length ?? 0) > 110;
  return (
    <li
      style={
        l.tier ? ({ "--node": tint[l.tier] } as React.CSSProperties) : undefined
      }
      data-kind={r.kind}
    >
      <i aria-hidden>
        <NavIcon name={l.icon} className="size-4" />
      </i>
      <div>
        <p>
          <b>{l.title}</b>
          {!r.day_only && (
            <time dateTime={r.at}>{clock.format(new Date(r.at))}</time>
          )}
        </p>
        {l.detail && (
          <p
            className={s.more}
            data-cut={(cut && !all) || undefined}
            onClick={() => cut && setAll(!all)}
          >
            {l.detail}
          </p>
        )}
        {!!l.bits?.length && (
          <p className={s.bits}>
            {l.bits.slice(0, all ? 99 : 5).map((b) => (
              <span key={b.label}>
                {b.label}
                {b.n > 1 && <small> ×{b.n}</small>}
              </span>
            ))}
            {!all && l.bits.length > 5 && (
              <button type="button" onClick={() => setAll(true)}>
                {l.bits.length - 5} more
              </button>
            )}
          </p>
        )}
      </div>
    </li>
  );
}

function Fold({ g, tiers, tint }: { g: Group } & Look) {
  const [open, setOpen] = useState(false);
  const l = say(g.rows[0], tiers);
  return (
    <>
      <li
        data-kind={g.rows[0].kind}
        data-fold
        style={
          l.tier
            ? ({ "--node": tint[l.tier] } as React.CSSProperties)
            : undefined
        }
      >
        <i aria-hidden>
          <NavIcon name={l.icon} className="size-4" />
        </i>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <b>{folded(g)}</b>
          <ChevronDown aria-hidden />
        </button>
      </li>
      {open &&
        g.rows.map((r, i) => <Item key={i} r={r} tiers={tiers} tint={tint} />)}
    </>
  );
}

type Paid = Awaited<ReturnType<typeof stripePayments>>;
const day = new Intl.DateTimeFormat("en-US", { dateStyle: "medium" });

/** Card payments, from Stripe itself, read when asked for. */
function Stripe({ id }: { id: string }) {
  const [got, setGot] = useState<Paid | null>(null);
  const [busy, setBusy] = useState(false);
  if (!got || got.error)
    return (
      <div className={s.stripe}>
        <Button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setGot(
              await stripePayments(id).catch(() => ({
                error: "Stripe didn’t answer. Try again in a minute.",
              })),
            );
            setBusy(false);
          }}
        >
          {busy ? "Asking Stripe…" : "Show their card payments"}
        </Button>
        {got?.error && <p role="alert">{got.error}</p>}
      </div>
    );
  if (!got.list) return <p className={s.nothing}>{got.none}</p>;
  return (
    <ul className={s.paid}>
      {got.list.map((c) => (
        <li key={c.id} data-bad={!c.ok || undefined}>
          <span>
            <b>
              {(c.cents / 100).toLocaleString("en-US", {
                style: "currency",
                currency: c.currency.toUpperCase(),
              })}
            </b>
            <small>
              {day.format(new Date(c.at))}
              {c.how && ` · ${c.how}`}
            </small>
          </span>
          <span>
            {c.ok
              ? c.back
                ? c.back >= c.cents
                  ? "Refunded"
                  : "Part refunded"
                : "Paid"
              : (c.why ?? "Failed")}
            <small>{c.what}</small>
          </span>
          {c.url && (
            <a href={c.url} target="_blank" rel="noopener noreferrer">
              <ExternalLink aria-label="Receipt" />
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}
