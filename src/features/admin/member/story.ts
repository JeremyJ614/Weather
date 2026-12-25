import { EVERY_PAGE } from "@/lib/nav/extras";

/** One line of a member's story, as admin_member_timeline() gives it. */
export type Row = {
  at: string;
  day_only: boolean;
  kind: Kind;
  what: string;
  title: string | null;
  detail: string | null;
  n: number;
};
export type Kind =
  | "account"
  | "visit"
  | "badge"
  | "money"
  | "message"
  | "game"
  | "storm"
  | "admin";

/** The buttons above the timeline. */
export const FILTERS: [Kind | null, string][] = [
  [null, "Everything"],
  ["visit", "Visits"],
  ["badge", "Badges"],
  ["money", "Payments"],
  ["message", "Messages"],
  ["game", "Games"],
  ["storm", "Storms"],
  ["admin", "Admin"],
];

export type Line = {
  icon: string;
  title: string;
  detail?: string;
  /** Small pieces after the title: the pages of a visit. */
  bits?: { label: string; n: number }[];
  /** The badge's tier, for its color. */
  tier?: string;
  /** A long text that opens on a tap. */
  long?: boolean;
};

const PAGE = new Map(EVERY_PAGE.map((p) => [p.slug, p.label]));
const MORE: Record<string, string> = {
  "": "Homepage",
  login: "Sign in",
  settings: "Account Settings",
  join: "Plans",
  signup: "Sign up",
  profile: "My Profile",
};
export const pageName = (slug: string) =>
  PAGE.get(slug) ??
  MORE[slug] ??
  slug.replace(/[-/]+/g, " ").replace(/^./, (c) => c.toUpperCase());

const GAME: Record<string, string> = {
  forecast_game: "the Forecast Game",
  trivia: "Trivia",
  weatherdle: "Weatherdle",
};
const DID: Record<string, string> = {
  award_badge: "gave them a badge",
  remove_badge: "took a badge back",
  set_plan: "changed their plan",
  member_page: "changed one of their pages",
  adjust_referrals: "changed their referral count",
  adjust_points: "changed their points",
  send_notice: "sent them a notice",
  create_member: "created their account",
  reset_pin: "set a new PIN for them",
  grant_member: "made them an SSWX Member",
  remove_member: "removed them as an SSWX Member",
  grant_recruit: "made them an SSWX Recruit",
  remove_recruit: "removed them as an SSWX Recruit",
  view_as_start: "opened the app as them",
  view_as_stop: "stopped viewing as them",
  play_as_trivia: "answered trivia for them",
  play_as_forecast: "made a forecast for them",
  play_as_weatherdle: "played Weatherdle for them",
  vote_as: "voted in a poll for them",
  edit_profile_as: "edited their profile",
};
const UUID = /^[0-9a-f-]{36}$/;
const usd = (cents: number) =>
  (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
const many = (n: number, one: string, more = `${one}s`) =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : more}`;

/** Says one row in plain words. */
export function say(r: Row, tiers: Record<string, string>): Line {
  const text = r.detail?.trim() || undefined;
  switch (r.kind) {
    case "account":
      return r.what === "joined"
        ? {
            icon: "UserPlus",
            title: "Joined",
            detail: text && `Found us: ${text}`,
          }
        : { icon: "Users", title: r.title ?? "Brought in a friend" };
    case "visit":
      return {
        icon: "Eye",
        title: `Opened ${many(r.n, "page")}`,
        bits: (r.detail ?? "")
          .split(",")
          .filter(Boolean)
          .map((x) => {
            const at = x.lastIndexOf(":");
            return { label: pageName(x.slice(0, at)), n: +x.slice(at + 1) };
          }),
      };
    case "badge":
      return {
        icon: "Award",
        title: `Earned ${r.title}`,
        detail: text,
        tier: r.what,
      };
    case "money":
      if (r.what === "plan")
        return {
          icon: "Receipt",
          title: `Plan: ${tiers[r.title ?? ""] ?? r.title}`,
          detail:
            text === "comped"
              ? "Comped, nothing billed"
              : [
                  r.n ? `${usd(r.n)} regular price` : "",
                  (text ?? "").replace(/_/g, " "),
                ]
                  .filter(Boolean)
                  .join(" · "),
        };
      return {
        icon: "HeartHandshake",
        title: `Gave ${usd(r.n)}${r.what === "monthly" ? " a month" : ""}`,
        detail: text && `“${text}”`,
      };
    case "message":
      if (r.what === "in")
        return {
          icon: "Mail",
          title: `Wrote to us: ${r.title || "no subject"}`,
          detail: text,
          long: true,
        };
      return r.what === "notice"
        ? {
            icon: "Megaphone",
            title: `Got your notice: ${r.title}`,
            detail: text,
            long: true,
          }
        : {
            icon: "Bell",
            title: r.title ?? "Alert",
            detail: text,
            long: true,
          };
    case "game":
      return r.what === "poll"
        ? { icon: "Vote", title: `Voted: ${r.title}` }
        : {
            icon: "Trophy",
            title:
              r.what === "admin"
                ? `${r.n > 0 ? "+" : ""}${many(r.n, "point")} from an admin`
                : `${r.n > 0 ? "+" : ""}${many(r.n, "point")} in ${GAME[r.what] ?? r.what}`,
          };
    case "storm":
      if (r.what === "chase")
        return {
          icon: "Tornado",
          title: `Logged a chase: ${r.title}`,
          detail: r.n ? many(r.n, "mile") : undefined,
        };
      if (r.what === "card")
        return {
          icon: "Layers",
          title: `Collected a storm: ${r.title}`,
          detail: text && text[0].toUpperCase() + text.slice(1),
        };
      if (r.what === "scan")
        return {
          icon: "Box",
          title: `Asked for a 3D scan: ${r.title}`,
          detail: text && text[0].toUpperCase() + text.slice(1),
        };
      return {
        icon: "MapPin",
        title: `Sent an outdoor report: ${r.title}`,
        detail: text,
      };
    default:
      return {
        icon: "ShieldCheck",
        title: `${r.title ?? "An admin"} ${DID[r.what] ?? r.what.replace(/_/g, " ")}`,
        detail:
          text && !UUID.test(text)
            ? r.what === "member_page"
              ? pageName(text)
              : text
            : undefined,
      };
  }
}

/** Shown twice otherwise: the notice and the badge have lines of their own. */
const TWICE = new Set(["send_notice", "award_badge"]);

export type Group = { rows: Row[]; id: string };
export type Day = { key: string; label: string; groups: Group[] };

const ZONE = "America/Chicago";
const keyOf = new Intl.DateTimeFormat("en-CA", { timeZone: ZONE });
const wide = new Intl.DateTimeFormat("en-US", {
  timeZone: ZONE,
  weekday: "long",
  month: "long",
  day: "numeric",
});
export const clock = new Intl.DateTimeFormat("en-US", {
  timeZone: ZONE,
  hour: "numeric",
  minute: "2-digit",
});

/** Rows by day, with a run of three or more of the same kind folded into one line. */
export function days(rows: Row[], every: boolean, now: number): Day[] {
  const out: Day[] = [];
  const today = keyOf.format(now);
  const before = keyOf.format(now - 864e5);
  for (const [i, r] of rows.entries()) {
    if (every && r.kind === "admin" && TWICE.has(r.what)) continue;
    const t = new Date(r.at);
    const key = keyOf.format(t);
    let d = out[out.length - 1];
    if (d?.key !== key) {
      d = {
        key,
        label:
          key === today
            ? "Today"
            : key === before
              ? "Yesterday"
              : `${wide.format(t)}${key.slice(0, 4) === today.slice(0, 4) ? "" : `, ${key.slice(0, 4)}`}`,
        groups: [],
      };
      out.push(d);
    }
    const g = d.groups[d.groups.length - 1];
    const same =
      g &&
      g.rows[0].kind === r.kind &&
      g.rows[0].what === r.what &&
      (r.what === "alert" || r.kind === "badge" || r.kind === "admin");
    if (same) g.rows.push(r);
    else d.groups.push({ rows: [r], id: `${r.at}${i}` });
  }
  return out;
}
export const FOLD = 3;

/** What a folded run is called. */
export const folded = (g: Group) => {
  const r = g.rows[0];
  const n = g.rows.length;
  return r.kind === "badge"
    ? `Earned ${n} ${r.what} badges`
    : r.what === "alert"
      ? `Got ${n} alerts`
      : `${r.title ?? "An admin"} ${DID[r.what] ?? r.what.replace(/_/g, " ")}, ${n} times`;
};
