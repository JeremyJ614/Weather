import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { Regenerate } from "./Regenerate";
import { regenerate } from "./actions";

export const metadata: Metadata = {
  title: "Search copy · Admin · StormSync Media",
};
export const dynamic = "force-dynamic";

type Row = {
  path: string;
  title: string;
  description: string;
  faq: { q: string; a: string }[];
  model: string;
  updated_at: string;
};

/** Admin → Search copy (F9): each page's search title and description, written by AI monthly. */
export default async function SeoAdmin() {
  const { supabase } = await requireAdmin("ops");
  const { data } = await supabase
    .from("seo_copy")
    .select("path, title, description, faq, model, updated_at")
    .order("path");
  const rows = (data ?? []) as Row[];
  return (
    <main className="mx-auto grid max-w-2xl grid-cols-[minmax(0,1fr)] gap-4 px-4 pt-6 pb-24">
      <section className="grid gap-2">
        <h1 className="display text-3xl text-accent">Search copy</h1>
        <p className="text-sm text-muted">
          What Google and Bing show for each page: a title and a description,
          written by AI from what the page does and rewritten every 30 days
          (four pages an hour). A page without one uses its own built-in words.
        </p>
      </section>
      {rows.length ? (
        <ul className="grid gap-2">
          {rows.map((r) => (
            <li
              key={r.path}
              className="panel grid grid-cols-[minmax(0,1fr)_auto] gap-3 p-3"
            >
              <span className="grid gap-1">
                <small className="text-xs text-muted">{r.path}</small>
                <b className="text-sm text-accent">{r.title}</b>
                <span className="text-sm">{r.description}</span>
                {r.faq.length > 0 && (
                  <details className="text-xs text-muted">
                    <summary>Questions people ask ({r.faq.length})</summary>
                    <ul className="mt-1 grid gap-1">
                      {r.faq.map((f) => (
                        <li key={f.q}>
                          <b>{f.q}</b> {f.a}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
                <small className="text-[11px] text-muted">
                  {r.model} · {new Date(r.updated_at).toLocaleDateString()}
                </small>
              </span>
              <Regenerate path={r.path} act={regenerate} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">
          The first pages are written within the hour.
        </p>
      )}
    </main>
  );
}
