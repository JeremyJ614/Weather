import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { Draft } from "../actions";
import { Builder } from "@/features/admin/pages/Room";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { STARTS, blank, slugOf } from "@/lib/pages/blocks";

export const metadata: Metadata = {
  title: "Edit page · Admin · StormSync Media",
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** A page that isn't saved yet: its name, and the empty blocks of the layout they chose. */
function fresh(start: unknown, name: unknown): Draft {
  const title = typeof name === "string" ? name.trim().slice(0, 80) : "";
  const of = STARTS.find((s) => s.id === start)?.of ?? [];
  return {
    title,
    slug: slugOf(title),
    blurb: "",
    icon: "Sparkles",
    menu: false,
    live: false,
    blocks: of.map((t) => ({
      ...blank(t),
      ...(t === "hero" ? { title } : {}),
    })),
  };
}

export default async function EditPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { supabase } = await requireAdmin("news");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const { data } = await supabase
    .from("site_pages")
    .select("title,slug,blurb,icon,menu,live,blocks,updated_at")
    .eq("id", id)
    .maybeSingle();
  const q = await searchParams;
  const { updated_at: at = null, ...page } = data ?? {};
  return (
    <Builder
      id={id}
      first={data ? (page as Draft) : fresh(q.start, q.name)}
      savedAt={at as string | null}
    />
  );
}
