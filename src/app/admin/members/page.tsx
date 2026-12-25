import type { Metadata } from "next";
import Link from "next/link";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getBilling, sellableNow, today } from "@/lib/billing/server";
import { getSiteDefaults } from "@/lib/settings";
import { tierPages, type TierId } from "@/lib/billing/plans";
import { Button } from "@/components/ui/Button";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { MemberList, type MemberRow } from "./MemberList";

export const metadata: Metadata = {
  title: "Members · Admin · StormSync Media",
};

const COLS =
  "id, first_name, last_name, city, state, referral_code, created_at";

const ROLE: Record<string, string> = {
  member: "SSWX Member",
  admin: "Admin",
  founder: "Founder",
};

/** "Oct 14", with the year once it is another one. */
const since = (iso: string) => {
  const day = (o: Intl.DateTimeFormatOptions) =>
    new Date(iso).toLocaleDateString("en-US", {
      timeZone: "America/New_York",
      ...o,
    });
  return (
    day({ month: "short", day: "numeric" }) +
    (day({ year: "numeric" }) === today().slice(0, 4)
      ? ""
      : `, ${day({ year: "numeric" })}`)
  );
};

export default async function Members({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { supabase } = await requireAdmin("members");
  const q = ((await searchParams).q ?? "")
    .trim()
    .slice(0, 40)
    .replace(/[%,()]/g, "");
  let query = supabase
    .from("profiles")
    .select(COLS, { count: "exact" })
    .order("created_at", { ascending: false })
    .limit(50);
  if (q)
    query = /^\d{6}$/.test(q)
      ? query.eq("referral_code", Number(q))
      : query.or(
          `first_name.ilike.%${q}%,last_name.ilike.%${q}%,city.ilike.%${q}%`,
        );
  const [
    { data: people, count },
    { data: refs },
    { data: roles },
    { data: subs },
    { data: overrides },
    { data: adjust },
    { data: lately },
    billing,
  ] = await Promise.all([
    query,
    supabase.rpc("referral_counts"),
    supabase.from("user_roles").select("user_id, role"),
    supabaseAdmin()
      .from("subscriptions")
      .select("user_id, tier, addons, comped"),
    supabase.from("member_pages").select("user_id, slug, allowed"),
    supabase.from("referral_adjust").select("user_id, bonus"),
    supabase.rpc("admin_last_seen"),
    getBilling(),
  ]);
  // Pages each member can open: their plan's pages and add-ons, then admin changes.
  const sellable = sellableNow((await getSiteDefaults()).extras).map(
    (x) => x.slug,
  );
  const sub = new Map((subs ?? []).map((x) => [x.user_id, x]));
  const access = (id: string) => {
    const x = sub.get(id);
    const tier = (x?.tier && x.tier !== "custom" ? x.tier : "free") as TierId;
    const open = tierPages(billing, tier, sellable);
    for (const a of x?.addons ?? []) open.add(a);
    for (const o of overrides ?? [])
      if (o.user_id === id) {
        if (o.allowed) open.add(o.slug);
        else open.delete(o.slug);
      }
    return {
      tier: billing.tiers.find((t) => t.id === tier)?.name ?? "Free",
      comped: Boolean(x?.comped),
      pages: [...open].filter((p) => sellable.includes(p)).length,
    };
  };
  const bonus = new Map((adjust ?? []).map((a) => [a.user_id, a.bonus]));
  const refCount = new Map<string, number>(
    ((refs ?? []) as { referrer: string; referrals: number }[]).map((r) => [
      r.referrer,
      Number(r.referrals),
    ]),
  );
  const roleOf = new Map<string, string[]>();
  (roles ?? []).forEach((r) =>
    roleOf.set(r.user_id, [...(roleOf.get(r.user_id) ?? []), r.role]),
  );
  const seen = new Map(
    (
      (lately ?? []) as { user_id: string; last_day: string; days_30: number }[]
    ).map((x) => [x.user_id, x]),
  );
  const rows: MemberRow[] = (people ?? []).map((p) => {
    const a = access(p.id);
    return {
      id: p.id,
      name: `${p.first_name} ${p.last_name}`,
      place: `${p.city}, ${p.state}`,
      joined: since(p.created_at),
      seen: seen.get(p.id)?.last_day ?? null,
      days: seen.get(p.id)?.days_30 ?? 0,
      roles: (roleOf.get(p.id) ?? []).map((r) => ROLE[r] ?? r),
      plan: a.tier,
      comped: a.comped,
      pages: `${a.pages}/${sellable.length}`,
      referred: (refCount.get(p.id) ?? 0) + (bonus.get(p.id) ?? 0),
    };
  });

  return (
    <main className="mx-auto grid max-w-2xl gap-4 px-4 pt-6 pb-24">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="display text-3xl text-accent">Members</h1>
          <p className="mt-1 text-sm text-muted">
            {count ?? 0} {q ? "matching" : "accounts"}
          </p>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Link
            href="/admin/members/new"
            className="rounded-xl border border-[var(--lit-line)] bg-[var(--lit)] px-3 py-2 text-sm font-bold text-accent"
          >
            New member
          </Link>
          <a
            download
            href="/api/admin/export?what=members"
            className="rounded-xl border border-line bg-surface px-3 py-2 text-sm font-bold text-accent"
          >
            Download CSV
          </a>
        </div>
      </div>
      <form className="flex gap-2">
        <input
          name="q"
          defaultValue={q}
          placeholder="Name, city or referral code"
          aria-label="Search members"
          className="min-h-11 flex-1 rounded-xl border border-line bg-bg px-3"
        />
        <Button type="submit">Search</Button>
      </form>
      {rows.length ? (
        <MemberList
          rows={rows}
          tiers={billing.tiers.map((t) => ({ id: t.id, name: t.name }))}
          today={today()}
        />
      ) : (
        <p className="text-muted">Nobody matches “{q}”.</p>
      )}
    </main>
  );
}
