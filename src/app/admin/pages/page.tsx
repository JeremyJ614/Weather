import type { Metadata } from "next";
import { Page } from "@/components/admin/Dash";
import { PageList } from "@/features/admin/pages/PageList";
import { requireAdmin } from "@/lib/auth/admin-guard";

export const metadata: Metadata = {
  title: "Page builder · Admin · StormSync Media",
};

/** Admin → Page builder (upgrade 11.2, zzw7b:5): new pages of the site, made from blocks. */
export default async function PagesAdmin() {
  const { supabase } = await requireAdmin("news");
  const { data } = await supabase
    .from("site_pages")
    .select("id,slug,title,live,menu,icon,updated_at")
    .order("updated_at", { ascending: false })
    .limit(200);
  return (
    <Page
      title="Page builder"
      lead="Make a new page of the site from blocks: tap one, fill it in, publish. Nobody sees a page until you publish it."
    >
      <PageList pages={data ?? []} />
    </Page>
  );
}
