import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { age } from "@/lib/auth/signup";
import { setMember, setRecruit } from "../../actions";
import { Tools } from "./Tools";
import { Access } from "./AccessTab";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getBilling, SELLABLE, sellableNow, today } from "@/lib/billing/server";
import { getSiteDefaults } from "@/lib/settings";
import { tierPages, type TierId } from "@/lib/billing/plans";
import { getColors } from "@/lib/colors/server";
import { RARITIES, RARITY, type Badge } from "@/lib/badges";
import { pick } from "@/lib/colors/pick";
import { AdminTabs } from "@/components/admin/AdminTabs";
import type { DayViews } from "@/features/admin/member/Strip";
import { Timeline } from "@/features/admin/member/Timeline";
import type { Row } from "@/features/admin/member/story";
import { MemberHead } from "./MemberHead";

export const metadata: Metadata = { title: "Member · Admin · StormSync Media" };

const ROLE: Record<string, string> = {
  member: "SSWX Member",
  admin: "Admin",
  founder: "Founder",
};
const nowMs = () => Date.now();

/**
 * One member (upgrade 11.1): who they are, everything that happened with them, what they can open,
 * and their details. It opens on the story, the quickest answer to "what happened?".
 */
export default async function Member({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string }>;
}) {
  const { id } = await params;
  const { created } = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const { supabase, isFounder } = await requireAdmin("members");
  const [
    { data: p },
    { data: roles },
    { data: referred },
    { data: pts },
    { data: canView },
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select(
        "first_name, last_name, nickname, use_nickname, birthday, phone, city, state, found_us, referral_code, referred_by, pin_set, created_at",
      )
      .eq("id", id)
      .maybeSingle(),
    supabase.from("user_roles").select("role").eq("user_id", id),
    supabase
      .from("profiles")
      .select("first_name, last_name, created_at")
      .eq("referred_by", id)
      .order("created_at", { ascending: false }),
    supabase.from("game_points").select("points").eq("user_id", id),
    isFounder
      ? supabase.rpc("lens_target_ok", { p_user: id })
      : Promise.resolve({ data: false }),
  ]);
  const points = (pts ?? []).reduce((a, x) => a + x.points, 0);
  if (!p) notFound();
  const { data: referrer } = p.referred_by
    ? await supabase
        .from("profiles")
        .select("first_name, last_name")
        .eq("id", p.referred_by)
        .maybeSingle()
    : { data: null };
  const admin = supabaseAdmin();
  const now = nowMs();
  const [
    { data: sub },
    { data: overrides },
    { data: adj },
    { data: badges },
    { data: owned },
    billing,
    colors,
    { data: story },
    { data: here },
  ] = await Promise.all([
    admin
      .from("subscriptions")
      .select("tier, cycle, status, comped, addons")
      .eq("user_id", id)
      .maybeSingle(),
    supabase.from("member_pages").select("slug, allowed").eq("user_id", id),
    supabase
      .from("referral_adjust")
      .select("bonus")
      .eq("user_id", id)
      .maybeSingle(),
    supabase
      .from("badges")
      .select("id, name, description, icon, rarity, grp, auto_key, scene")
      .order("grp")
      .order("name"),
    supabase.from("member_badges").select("badge_id").eq("user_id", id),
    getBilling(),
    getColors(),
    supabase.rpc("admin_member_timeline", {
      p_user: id,
      p_before: new Date(now + 864e5).toISOString(),
      p_limit: 60,
    }),
    supabase.rpc("admin_member_days", { p_user: id, p_days: 119 }),
  ]);
  const tier = (
    sub?.tier === "custom" ? "free" : (sub?.tier ?? "free")
  ) as TierId;
  const inPlan = tierPages(
    billing,
    tier,
    SELLABLE.map((x) => x.slug),
  );
  for (const a of sub?.addons ?? []) inPlan.add(a);
  const r = (roles ?? []).map((x) => x.role);
  const isMember = r.includes("member");
  const isRecruit = Boolean(
    (await supabaseAdmin().auth.admin.getUserById(id)).data.user?.app_metadata
      ?.sswx_recruit,
  );
  const name = `${p.first_name} ${p.last_name}`;
  const rows: [string, string][] = [
    [
      "Display name",
      p.use_nickname && p.nickname
        ? p.nickname
        : `${p.first_name} ${p.last_name.slice(0, 1)}.`,
    ],
    ["Nickname", p.nickname ?? "–"],
    ["Location", `${p.city}, ${p.state}`],
    ["Phone", p.phone ?? "–"],
    ["Age", String(age(p.birthday))],
    ["Referral code", `#${p.referral_code}`],
    [
      "Referred by",
      referrer ? `${referrer.first_name} ${referrer.last_name}` : "–",
    ],
    ["Found us", p.found_us ?? "–"],
    ["PIN set", p.pin_set ? "Yes" : "No"],
    [
      "Joined",
      new Date(p.created_at).toLocaleString("en-US", {
        timeZone: "America/Chicago",
      }),
    ],
  ];
  const plan = billing.tiers.find((t) => t.id === tier)?.name ?? "Free";
  const facts = [
    ...r.map((x) => ({ text: ROLE[x] ?? x, lit: true })),
    ...(isRecruit ? [{ text: "SSWX Recruit", lit: true }] : []),
    { text: sub?.comped ? `${plan}, comped` : plan },
    { text: `${points.toLocaleString("en-US")} points` },
    ...(owned?.length
      ? [{ text: `${owned.length} badge${owned.length === 1 ? "" : "s"}` }]
      : []),
    ...(referred?.length ? [{ text: `Brought in ${referred.length}` }] : []),
  ];
  return (
    <main className="mx-auto grid max-w-xl grid-cols-[minmax(0,1fr)] gap-4 px-4 pt-6 pb-28">
      {created && (
        <p
          role="status"
          className="rounded-xl border border-[var(--lit-line)] bg-[var(--lit)] p-3 text-sm"
        >
          Account created.{" "}
          {created === "link"
            ? "A sign-in link is on its way to their email."
            : "They can sign in with their email and the PIN you set."}
        </p>
      )}
      <MemberHead
        id={id}
        name={name}
        place={`${p.city}, ${p.state} · joined ${new Date(
          p.created_at,
        ).toLocaleDateString("en-US", {
          timeZone: "America/Chicago",
          dateStyle: "medium",
        })}`}
        facts={facts}
        canView={Boolean(canView)}
      />
      <AdminTabs
        tabs={[
          {
            id: "timeline",
            label: "Timeline",
            panel: (
              <Timeline
                key={(story?.[0] as Row | undefined)?.at ?? "none"}
                id={id}
                first={(story ?? []) as Row[]}
                views={(here ?? []) as DayViews[]}
                today={today()}
                now={now}
                tiers={Object.fromEntries(
                  billing.tiers.map((t) => [t.id, t.name]),
                )}
                tint={Object.fromEntries(
                  RARITIES.map((x) => [
                    x,
                    pick(colors, `badge:${x}`, RARITY[x]),
                  ]),
                )}
              />
            ),
          },
          {
            id: "access",
            label: "Access",
            panel: (
              <div className="grid gap-3">
                <div className="grid gap-2 min-[420px]:grid-cols-2">
                  <form action={setMember}>
                    <input type="hidden" name="userId" value={id} />
                    <input type="hidden" name="name" value={name} />
                    <input
                      type="hidden"
                      name="on"
                      value={isMember ? "0" : "1"}
                    />
                    <Button
                      type="submit"
                      variant={isMember ? "ghost" : "primary"}
                      className="w-full"
                    >
                      {isMember ? "Remove SSWX Member" : "Make SSWX Member"}
                    </Button>
                  </form>
                  <form action={setRecruit}>
                    <input type="hidden" name="userId" value={id} />
                    <input type="hidden" name="name" value={name} />
                    <input
                      type="hidden"
                      name="on"
                      value={isRecruit ? "0" : "1"}
                    />
                    <Button
                      type="submit"
                      variant={isRecruit ? "ghost" : "primary"}
                      className="w-full"
                    >
                      {isRecruit ? "Remove SSWX Recruit" : "Make SSWX Recruit"}
                    </Button>
                  </form>
                </div>
                <Access
                  id={id}
                  first={p.first_name}
                  tier={tier}
                  cycle={sub?.cycle ?? "month"}
                  status={sub?.comped ? "comped" : (sub?.status ?? "free")}
                  tiers={billing.tiers.map((t) => ({ id: t.id, name: t.name }))}
                  pages={sellableNow((await getSiteDefaults()).extras).map(
                    (x) => ({
                      slug: x.slug,
                      label: x.label,
                      icon: x.icon,
                      inPlan: inPlan.has(x.slug),
                    }),
                  )}
                  overrides={Object.fromEntries(
                    (overrides ?? []).map((o) => [o.slug, o.allowed]),
                  )}
                  referrals={referred?.length ?? 0}
                  bonus={adj?.bonus ?? 0}
                  badges={(badges ?? []) as Badge[]}
                  owned={(owned ?? []).map((o) => o.badge_id)}
                  colors={colors}
                />
              </div>
            ),
          },
          {
            id: "details",
            label: "Details",
            panel: (
              <div className="grid gap-3">
                <Card>
                  <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
                    {rows.map(([k, v]) => (
                      <div key={k} className="contents">
                        <dt className="text-muted">{k}</dt>
                        <dd>{v}</dd>
                      </div>
                    ))}
                  </dl>
                </Card>
                {!r.includes("admin") && !r.includes("founder") && (
                  <Tools id={id} name={name} />
                )}
              </div>
            ),
          },
        ]}
      />
    </main>
  );
}
