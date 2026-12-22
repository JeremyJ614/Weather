import { OG_SIZE, OG_TYPE, ogCard } from "@/lib/seo/og";
import { teaserFor } from "@/lib/nav/teaser";

export const alt = "A StormSync Weather page";
export const size = OG_SIZE;
export const contentType = OG_TYPE;
// Drawn once, when a link is first shared, then served from the edge.
export const dynamic = "force-static";

/** One share card per members' page: its name over the house card, so a shared link doesn't show the homepage. */
export default async function Image({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const page = teaserFor((await params).slug);
  return ogCard({
    eyebrow: "StormSync Weather Center",
    title: page?.label ?? "StormSync Weather",
    sub: "Live radar, outlooks and storm tools. Free to sign up.",
  });
}
