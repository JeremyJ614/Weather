import type { Metadata } from "next";
import { ICON_NAMES } from "@/components/NavIcon";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { layoutFrom } from "@/lib/nav/layout";
import { MAIN_NAV, SECOND_NAV } from "@/lib/nav/registry";
import { EVERY_PAGE, extrasGroup, isExtrasPage } from "@/lib/nav/extras";
import { getSiteDefaults } from "@/lib/settings";
import { AdminTabs } from "@/components/admin/AdminTabs";
import { MENU_NAMES, OFFERED } from "@/features/menus/catalog";
import { FONT_SETS, PALETTES } from "@/lib/theme/registry";
import { DefaultsForm } from "../menus/DefaultsForm";
import { MenuEditor } from "./MenuEditor";

export const metadata: Metadata = {
  title: "Menus & theme · Admin · StormSync Media",
};

/** Admin → Menus & theme: the menu editor and the menu and theme defaults, as two tabs. */
export default async function Navigation() {
  await requireAdmin("menus");
  const current = await getSiteDefaults();
  const { layout, extras } = current;
  const style = (id: string) => ({ id, name: MENU_NAMES[id] });
  // Extras items count as pages only while they have pages of their own (admin → Extras).
  const extra = extrasGroup(extras);
  const mains = extra.pages.length ? [...MAIN_NAV, extra] : MAIN_NAV;
  const listed = new Set(extra.pages.map((x) => x.slug));
  return (
    <main className="mx-auto grid max-w-2xl grid-cols-[minmax(0,1fr)] gap-4 px-4 pt-6 pb-32">
      <h1 className="display text-3xl text-accent">Menus &amp; theme</h1>
      <AdminTabs
        tabs={[
          {
            id: "menus",
            label: "Menu editor",
            panel: (
              <section className="grid gap-4">
                <p className="text-sm text-muted">
                  Arrange both menus for everyone: add sections, reorder,
                  rename, change icons, move pages between menus or hide them.
                  Pages built later appear in their own section until you place
                  them. Subtab names are in Admin → Subtab names.
                </p>
                <MenuEditor
                  initial={layout ?? layoutFrom(mains, SECOND_NAV)}
                  builtIn={layoutFrom(mains, SECOND_NAV)}
                  pages={EVERY_PAGE.filter(
                    (x) => !isExtrasPage(x.slug) || listed.has(x.slug),
                  ).map(({ slug, label, icon, adminOnly }) => ({
                    slug,
                    label,
                    icon,
                    adminOnly: Boolean(adminOnly),
                  }))}
                  icons={ICON_NAMES}
                  custom={Boolean(layout)}
                />
              </section>
            ),
          },
          {
            id: "defaults",
            label: "Menu & theme defaults",
            panel: (
              <section className="grid gap-4">
                <p className="text-sm text-muted">
                  What everyone sees until they choose their own in Account
                  Settings.
                </p>
                <DefaultsForm
                  current={current}
                  main={OFFERED.main.map(style)}
                  second={OFFERED.second.map(style)}
                  palettes={PALETTES.map(({ id, name }) => ({ id, name }))}
                  fonts={FONT_SETS.map(({ id, name }) => ({ id, name }))}
                />
              </section>
            ),
          },
        ]}
      />
    </main>
  );
}
