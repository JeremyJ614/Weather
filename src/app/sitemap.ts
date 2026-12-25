import type { MetadataRoute } from "next";
import { slugs as librarySlugs } from "@/lib/library/data";
import { getPublishedPosts } from "@/lib/news/posts";
import { ownPages } from "@/lib/pages/read";
import { archiveIndex } from "@/lib/stories/build";
import { FRONT_DOOR } from "@/lib/nav/registry";
import { EVERY_PAGE } from "@/lib/nav/extras";
import { GUEST_PATHS } from "@/lib/nav/guest";
import BLURBS from "@/lib/nav/blurbs.json";
import { SITE } from "@/lib/seo/site";
import DATES from "@/lib/seo/route-dates.json";

/** Rebuilt when a SSWX News story goes out (its "news" tag), and daily. */
export const revalidate = 86400;

const abs = (path: string) => `${SITE.url}${path}`;

/**
 * Every page a guest (and so a search engine) can open: the homepage, the public front door,
 * help and plans, each Free Content Library article and each SSWX News story, and each members'
 * page that has its own words, which a guest or crawler opens as its teaser at the same URL (W8-3).
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [posts, events, own] = await Promise.all([
    getPublishedPosts(500),
    archiveIndex().catch(() => []),
    ownPages(),
  ]);
  const now = new Date();
  const dates = DATES as Record<string, string>;
  // Live pages change all the time, so "now" is true for them. Every other page reports when its
  // code last changed (scripts/route-dates.mjs, from git), library articles when the library did,
  // so crawlers can trust the date and come back when it moves.
  const page = (
    path: string,
    changeFrequency: "hourly" | "daily" | "weekly" | "monthly" | "yearly",
    priority: number,
  ) => {
    const real =
      dates[path] ??
      (path.startsWith("/free-content-library/")
        ? dates["/free-content-library/*"]
        : undefined);
    const day = new Date(now);
    day.setUTCHours(0, 0, 0, 0);
    return {
      url: abs(path),
      lastModified:
        changeFrequency === "hourly"
          ? now
          : changeFrequency === "daily"
            ? day
            : real
              ? new Date(real)
              : now,
      changeFrequency,
      priority,
    };
  };
  return [
    page("/", "hourly", 1),
    ...FRONT_DOOR.map((s) =>
      page(
        `/${s}`,
        s === "weather-glossary" || s === "free-content-library"
          ? "monthly"
          : s === "on-this-day"
            ? "daily"
            : "hourly",
        0.9,
      ),
    ),
    ...EVERY_PAGE.filter(
      (p) =>
        p.slug &&
        !p.adminOnly &&
        p.slug in BLURBS &&
        !GUEST_PATHS.test(`/${p.slug}`) &&
        !FRONT_DOOR.includes(p.slug),
    ).map((p) => page(`/${p.slug}`, "weekly", 0.7)),
    page("/join", "monthly", 0.8),
    page("/gift", "monthly", 0.6),
    page("/faq", "monthly", 0.6),
    page("/widgets", "monthly", 0.6),
    page("/open-data", "monthly", 0.6),
    page("/web-stories", "daily", 0.7),
    page("/press", "monthly", 0.5),
    page("/reports", "monthly", 0.7),
    page("/reports/tornado-season-2026", "weekly", 0.8),
    ...events.map((e) => page(`/web-stories/${e.id}`, "yearly", 0.6)),
    page("/disaster-response", "weekly", 0.6),
    page("/donate", "monthly", 0.4),
    page("/contact", "yearly", 0.3),
    page("/privacy", "yearly", 0.2),
    ...librarySlugs().map((s) =>
      page(`/free-content-library/${s}`, "monthly", 0.7),
    ),
    ...own.map((p) => ({
      url: abs(`/p/${p.slug}`),
      lastModified: new Date(p.updated_at),
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
    ...posts.map((p) => ({
      url: abs(`/news/${p.id}`),
      lastModified: new Date(p.publish_at),
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
  ];
}
