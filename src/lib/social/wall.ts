/**
 * Supporter Wall (Jay's Social Corner, list W3): new members and donors as stars in plan
 * constellations. Privacy first: only people who turned on "Show on the Supporter Wall" (members)
 * or who asked to be on the donation wall (donors) appear by name; every other member is initials.
 * No ids, emails or last names ever leave the server. Pure, so it is tested.
 */
export const GROUPS = [
  { id: "vip", label: "VIP" },
  { id: "advanced", label: "Advanced" },
  { id: "chasers", label: "Storm Chasers" },
  { id: "basic", label: "Basic" },
  { id: "free", label: "Free" },
  { id: "donors", label: "Donors" },
] as const;
export type GroupId = (typeof GROUPS)[number]["id"];

export type MemberRow = {
  first: string;
  last: string;
  nickname: string | null;
  useNickname: boolean;
  show: boolean;
  /** The plan of an active (or comped) subscription, else "free". */
  plan: string;
  at: string;
};
export type DonorRow = { name: string; at: string };

export type Star = {
  /** A first name or nickname the person chose to show, or their initials. */
  label: string;
  named: boolean;
  group: GroupId;
  /** Joined or gave in the last seven days. */
  fresh: boolean;
};
export type Wall = {
  stars: Star[];
  /** Every member, shown or not. */
  total: number;
  week: number;
  byGroup: Record<GroupId, number>;
  /** Members and donors beyond the stars drawn. */
  more: number;
};

const WEEK = 7 * 86_400_000;
const first1 = (s: string) => (s.trim()[0] ?? "").toUpperCase();

/** "J.D." for Jane Doe: never more than a letter of each name. */
export function initials(first: string, last: string) {
  const a = first1(first);
  const b = first1(last);
  return a ? (b ? `${a}.${b}.` : `${a}.`) : "·";
}

const known = new Set<string>(GROUPS.map((g) => g.id));
export const groupOf = (plan: string): GroupId =>
  known.has(plan) && plan !== "donors" ? (plan as GroupId) : "free";

export function starOf(m: MemberRow, now: number): Star {
  const name =
    m.useNickname && m.nickname?.trim() ? m.nickname.trim() : m.first.trim();
  const named = m.show && name.length > 0;
  return {
    label: named ? name.slice(0, 20) : initials(m.first, m.last),
    named,
    group: groupOf(m.plan),
    fresh: now - Date.parse(m.at) < WEEK,
  };
}

/** The wall: this week's stars first, then named ones, then the newest, capped at `cap`. */
export function buildWall(
  members: MemberRow[],
  donors: DonorRow[],
  now = Date.now(),
  cap = 90,
): Wall {
  const all: { s: Star; at: number }[] = [
    ...members.map((m) => ({ s: starOf(m, now), at: Date.parse(m.at) })),
    ...donors
      .filter((d) => d.name.trim())
      .map((d) => ({
        s: {
          label: d.name.trim().slice(0, 20),
          named: true,
          group: "donors" as const,
          fresh: now - Date.parse(d.at) < WEEK,
        },
        at: Date.parse(d.at),
      })),
  ];
  all.sort(
    (a, b) =>
      Number(b.s.fresh) - Number(a.s.fresh) ||
      Number(b.s.named) - Number(a.s.named) ||
      b.at - a.at,
  );
  const stars = all.slice(0, cap).map((x) => x.s);
  const byGroup = Object.fromEntries(GROUPS.map((g) => [g.id, 0])) as Record<
    GroupId,
    number
  >;
  for (const x of all) byGroup[x.s.group]++;
  return {
    stars,
    total: members.length,
    week: members.filter((m) => now - Date.parse(m.at) < WEEK).length,
    byGroup,
    more: Math.max(0, all.length - stars.length),
  };
}
