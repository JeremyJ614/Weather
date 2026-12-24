import "server-only";
import { askFrom } from "@/lib/ai/router";
import { parseJson } from "@/lib/ai/gemini";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { ALL_PAGES } from "@/lib/nav/registry";
import { ABOUT } from "@/features/guide/about";
import { SITE } from "./site";

/**
 * F9 SEO copy (Fix list #43 spec §10): for every page in the sitemap, a search title (up to 50
 * characters; the site name is added after it), a description (up to 155) and three questions
 * people ask, from what the page is for. Oldest first, at most `max` a run, each page rewritten
 * every 30 days. The site reads them in `seoMeta` (lib/seo/copy.ts).
 */
type Copy = {
  title: string;
  description: string;
  faq: { q: string; a: string }[];
};

const clean = (v: unknown, max: number) =>
  typeof v === "string"
    ? v
        .replace(/\s+/g, " ")
        .replace(/ [–—-] /g, ": ")
        .trim()
        .slice(0, max)
    : "";

function accept(text: string): Copy | null {
  const j = parseJson<Partial<Copy>>(text);
  if (!j) return null;
  const title = clean(j.title, 60);
  const description = clean(j.description, 160);
  const faq = (Array.isArray(j.faq) ? j.faq : [])
    .map((x) => ({ q: clean(x?.q, 140), a: clean(x?.a, 400) }))
    .filter((x) => x.q && x.a)
    .slice(0, 3);
  if (title.length < 5 || description.length < 40) return null;
  return { title, description, faq };
}

/** One page's copy, written and saved; returns what was saved or null. */
export async function writeCopy(path: string) {
  const slug = path.replace(/^\//, "");
  const page = ALL_PAGES.find((p) => p.slug === slug);
  const name =
    path === "/" ? "Homepage" : (page?.label ?? slug.replace(/-/g, " "));
  const about = ABOUT[slug] ?? "";
  const prompt = `Write search engine copy for one page of ${SITE.name} (weather.sswx.space), a free weather site and app for the United States.
Page: ${name} (${path})
What it is: ${about || name}
Return JSON {"title": string, "description": string, "faq": [{"q": string, "a": string}, ...]}:
- title: up to 50 characters, what someone would search for, plain and specific (no site name, no dashes, no "|").
- description: 120 to 155 characters, says what the page shows and why it's useful, active voice, no dashes, no exclamation marks.
- faq: three short questions people search about this, each with a one or two sentence answer about this page.
Only claim what the page is described as doing.`;
  const got = await askFrom({
    feature: "seo",
    task: "fast",
    prompt,
    json: true,
    temperature: 0.5,
    maxOutputTokens: 600,
    budget: 30,
    accept,
  });
  if (!got) return null;
  const row = {
    path,
    ...got.value,
    model:
      got.by === "Gemini"
        ? "Gemini"
        : `OpenRouter (free)${got.model ? `: ${got.model}` : ""}`.slice(0, 120),
    updated_at: new Date().toISOString(),
  };
  const { error } = await supabaseAdmin().from("seo_copy").upsert(row);
  return error ? null : row;
}

/** Up to `max` pages that have no copy or copy over 30 days old, oldest first. */
export async function refreshSeoCopy(max = 30) {
  const { default: sitemap } = await import("@/app/sitemap");
  const paths = [
    ...new Set(
      (await sitemap())
        .map((x) => new URL(x.url).pathname)
        .filter((p) => /^\/[a-z0-9-]*$/.test(p)),
    ),
  ];
  const { data } = await supabaseAdmin()
    .from("seo_copy")
    .select("path, updated_at");
  const when = new Map(
    (data ?? []).map((r) => [r.path, Date.parse(r.updated_at)]),
  );
  const due = paths
    .filter((p) => (when.get(p) ?? 0) < Date.now() - 30 * 864e5)
    .sort((a, b) => (when.get(a) ?? 0) - (when.get(b) ?? 0))
    .slice(0, max);
  const pages: string[] = [];
  for (const p of due) if (await writeCopy(p)) pages.push(p);
  return { due: due.length, written: pages.length, pages };
}
