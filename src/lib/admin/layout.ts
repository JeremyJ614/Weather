import type { AdminSection } from "./sections";

/**
 * Admin → arrange (Fix it List #44, item 9): the owner's order for the admin overview and their
 * own sections. Stored in app_config "admin_layout"; sections the owner hasn't placed (new ones)
 * keep their built-in section and go at its end.
 */
export type AdminLayout = {
  groups: { id: string; label: string }[];
  /** Admin page ids in the owner's order. */
  order: string[];
  /** Admin page id → section id. */
  place: Record<string, string>;
};

const ID = /^[a-z0-9-]{1,40}$/;
const label = (v: unknown) =>
  typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 40) : "";

export function cleanAdminLayout(raw: unknown): AdminLayout | null {
  const r = (raw ?? {}) as Record<string, unknown>;
  if (!Array.isArray(r.groups) || !r.groups.length) return null;
  const groups = (r.groups as { id?: unknown; label?: unknown }[])
    .map((g) => ({ id: String(g.id ?? ""), label: label(g.label) }))
    .filter(
      (g, i, a) =>
        ID.test(g.id) && g.label && a.findIndex((x) => x.id === g.id) === i,
    )
    .slice(0, 20);
  if (!groups.length) return null;
  const order = (Array.isArray(r.order) ? r.order : [])
    .map(String)
    .filter((x, i, a) => ID.test(x) && a.indexOf(x) === i)
    .slice(0, 200);
  const place: Record<string, string> = {};
  if (r.place && typeof r.place === "object")
    for (const [k, v] of Object.entries(r.place as Record<string, unknown>))
      if (ID.test(k) && groups.some((g) => g.id === v)) place[k] = String(v);
  return { groups, order, place };
}

/** The overview's sections, each with its admin pages in order. */
export function arrange(
  layout: AdminLayout | null,
  builtIn: { id: string; label: string }[],
  sections: AdminSection[],
): { id: string; label: string; items: AdminSection[] }[] {
  const groups = layout?.groups ?? builtIn;
  const first = groups[0]?.id;
  const where = (x: AdminSection) => {
    const g = layout?.place[x.id] ?? x.group;
    return groups.some((y) => y.id === g) ? g : first;
  };
  const rank = (x: AdminSection) => {
    const i = layout?.order.indexOf(x.id) ?? -1;
    return i < 0 ? 1000 + sections.indexOf(x) : i;
  };
  return groups.map((g) => ({
    ...g,
    items: sections
      .filter((x) => where(x) === g.id)
      .sort((a, b) => rank(a) - rank(b)),
  }));
}
