import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { postState } from "@/lib/news/publish";
import { Editor } from "./Editor";

export const metadata: Metadata = {
  title: "Edit post · Admin · StormSync Media",
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export default async function EditNews({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ at?: string }>;
}) {
  const [{ id }, { at }] = await Promise.all([params, searchParams]);
  // A day picked on the post calendar, for a post that is just being written.
  const planned = /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(at ?? "") ? at : undefined;
  if (!UUID.test(id)) notFound();
  const { supabase } = await requireAdmin("news");
  const { data: post } = await supabase
    .from("news_posts")
    .select("title, body, doc, cover_path, status, publish_at, updated_at")
    .eq("id", id)
    .maybeSingle();
  const base = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/news/`;
  return (
    <main className="mx-auto max-w-2xl px-4 pt-6 pb-28">
      <h1 className="display mb-4 text-3xl text-accent">
        {post ? "Edit post" : "New post"}
      </h1>
      <Editor
        id={id}
        post={post}
        imageBase={base}
        planned={post ? undefined : planned}
        initialMode={
          !post
            ? planned
              ? "schedule"
              : "draft"
            : (
                {
                  Draft: "draft",
                  Scheduled: "schedule",
                  Published: "now",
                } as const
              )[postState(post)]
        }
      />
    </main>
  );
}
