import "server-only";
import Link from "next/link";
import { saveGoal } from "@/app/admin/revenue/actions";
import { Button } from "@/components/ui/Button";
import { DownCard } from "@/features/down/DownCard";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { books, type Sub } from "@/lib/billing/books";
import { readBooks, stripeOn } from "@/lib/billing/stripe";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { Income, Supporters } from "./MoneyCharts";
import { monthName, usd } from "./words";
import s from "./Money.module.css";

const DAY = 864e5;
const clock = () => Date.now();
const people = (n: number) => `${n} ${n === 1 ? "supporter" : "supporters"}`;

/** What Stripe and the gift list say, read each time the page is opened and never stored. */
export async function Room() {
  await requireAdmin("billing");
  if (!stripeOn())
    return (
      <section className={s.off}>
        <h2>Card payments are off</h2>
        <p>
          The Money room fills in once a Stripe key is added.{" "}
          <Link href="/admin/pricing">Open Pricing</Link>
        </p>
      </section>
    );
  const now = clock();
  const since = now - 372 * DAY;
  const db = supabaseAdmin();
  const [raw, { data: gifts }, { data: kept }] = await Promise.all([
    readBooks(since).catch(() => null),
    db
      .from("donations")
      .select("amount_cents, created_at")
      .eq("monthly", false)
      .gte("created_at", new Date(since).toISOString())
      .limit(5000),
    db.from("app_config").select("value").eq("key", "money_goal").maybeSingle(),
  ]);
  if (!raw)
    return (
      <DownCard
        who="Stripe"
        note="The plans below come from the app's own list and are up to date."
      />
    );
  const b = books(
    {
      ...raw,
      gifts: (gifts ?? []).map((g) => ({
        at: Date.parse(g.created_at),
        cents: g.amount_cents,
      })),
    },
    now,
  );
  const goal = Number((kept?.value as { cents?: number } | null)?.cents) || 0;
  const here = b.months.at(-1)!;
  const far = b.ahead.at(-1)!;
  const soon = raw.subs
    .filter((x) => x.live && !x.to && x.renews && x.renews - now < 30 * DAY)
    .sort((x, y) => x.renews! - y.renews!);
  const got = here.plans + here.gifts + here.other;
  return (
    <div className={s.room}>
      <section className={s.hero}>
        <h2>Coming in every month</h2>
        <p>
          {usd(b.monthly)} <small>from {people(b.supporters)}</small>
        </p>
        <p>
          {got > 0
            ? `${usd(got)} so far in ${monthName(here.key)}, ${usd(here.net)} after refunds and fees. `
            : `Nothing has come in yet in ${monthName(here.key)}. `}
          {b.trend === null
            ? "A growth forecast starts after two full months with supporters."
            : `At the pace of the last three months, ${monthName(far.key, true)} brings about ${usd(Math.round(far.likely / 100) * 100)}.`}
        </p>
        {goal > 0 && (
          <>
            <div className={s.goalBar}>
              <i
                style={{
                  transform: `scaleX(${Math.min(1, b.monthly / goal)})`,
                }}
              />
            </div>
            <p>
              {b.monthly >= goal
                ? `Past your goal of ${usd(goal)} a month.`
                : `${Math.round((b.monthly / goal) * 100)}% of your goal, ${usd(goal - b.monthly)} a month to go.`}
            </p>
          </>
        )}
        <form action={saveGoal} className={s.goalForm}>
          <label htmlFor="goal">Monthly goal, in dollars</label>
          <input
            id="goal"
            name="goal"
            inputMode="decimal"
            autoComplete="off"
            defaultValue={goal ? goal / 100 : ""}
            placeholder="None"
          />
          <Button type="submit">Set</Button>
        </form>
      </section>
      {b.empty ? (
        <section className={s.off}>
          <h2>The charts start with your first payment</h2>
          <p>
            Every plan, gift and day pass shows up here as soon as it is paid,
            with Stripe&apos;s fee taken off. Your{" "}
            <Link href="/join">plans page</Link> and{" "}
            <Link href="/donate">gift page</Link> are open now.
          </p>
        </section>
      ) : (
        <>
          <section>
            <h2>Money in, month by month</h2>
            <Income months={b.months} ahead={b.ahead} goal={goal} />
          </section>
          <section>
            <h2>Supporters gained and lost</h2>
            <Supporters months={b.months} />
          </section>
        </>
      )}
      {soon.length > 0 && <Renewals subs={soon} />}
    </div>
  );
}

async function Renewals({ subs }: { subs: Sub[] }) {
  const ids = subs.flatMap((x) => (x.user ? [x.user] : []));
  const { data } = ids.length
    ? await supabaseAdmin()
        .from("profiles")
        .select("id, first_name, last_name")
        .in("id", ids)
    : { data: [] };
  const names = new Map(
    (data ?? []).map((p) => [
      p.id,
      [p.first_name, p.last_name].filter(Boolean).join(" "),
    ]),
  );
  return (
    <section>
      <h2>Renewing in the next 30 days</h2>
      <ul className={s.soon}>
        {subs.slice(0, 40).map((x, i) => {
          const who =
            (x.user && names.get(x.user)) ||
            (x.gift ? "A monthly gift" : "A member");
          return (
            <li key={i}>
              {x.user && names.get(x.user) ? (
                <Link href={`/admin/members/${x.user}`}>{who}</Link>
              ) : (
                <span>{who}</span>
              )}
              <b>{usd(x.cents)}</b>
              <small>
                {new Date(x.renews!).toLocaleDateString("en-US", {
                  timeZone: "America/Chicago",
                  weekday: "short",
                  month: "short",
                  day: "numeric",
                })}{" "}
                · {x.every === "year" ? "yearly" : "monthly"}
              </small>
            </li>
          );
        })}
      </ul>
      <p className={s.said}>
        {usd(subs.reduce((a, x) => a + x.cents, 0))} if every one goes through.
      </p>
    </section>
  );
}
