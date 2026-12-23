import { ADMIN_SECTIONS } from "@/lib/admin/sections";
import type { NavGroup } from "@/lib/nav/registry";

/** The Admin shortcuts menu group. Its own file, so only admins who switched it on download it. */
export const ADMIN_GROUP: NavGroup = {
  id: "admin-shortcuts",
  label: "Admin",
  icon: "ShieldCheck",
  pages: [
    {
      slug: "admin",
      label: "Admin overview",
      icon: "ShieldCheck",
      phase: "11",
    },
    ...ADMIN_SECTIONS.filter((s) => s.href).map((s) => ({
      slug: s.href!.slice(1),
      label: s.label,
      icon: s.icon,
      phase: s.phase,
    })),
  ],
};
