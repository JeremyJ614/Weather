import { pageMeta } from "@/lib/seo/site";
import { renderArgs } from "./args";
import { Runner } from "./Runner";

export const metadata = pageMeta(
  "/tv-render",
  "Render",
  "The page the Social Corner's server render draws clips from.",
  { noindex: true },
);

/**
 * The page the server render (scripts/social/render.mjs, on GitHub Actions) opens in a headless
 * Chrome: the same framed Weather Center TV page the Social Corner shows, driven by the very same
 * frame loop (features/social/make.ts) with each frame handed to the worker instead of encoded here.
 * Nothing on it is for people; it has no links and is kept out of search.
 */
export default async function TvRenderPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(await searchParams))
    if (typeof v === "string") q.set(k, v);
  const args = renderArgs(q.toString());
  return args ? <Runner args={args} /> : <p>Nothing to render.</p>;
}
