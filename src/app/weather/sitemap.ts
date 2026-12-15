import type { MetadataRoute } from "next";
import { SITE } from "@/lib/seo/site";
import { CITIES, stateSlug } from "@/lib/geo/cities";

/** The city forecast pages' own sitemap (W10-8): /weather/sitemap.xml. */
export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  const states = [...new Set(CITIES.map((c) => c.st))];
  return [
    {
      url: `${SITE.url}/weather`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.7,
    },
    ...states.map((st) => ({
      url: `${SITE.url}/weather/state/${stateSlug(st)}`,
      lastModified: now,
      changeFrequency: "weekly" as const,
      priority: 0.5,
    })),
    ...CITIES.map((c) => ({
      url: `${SITE.url}/weather/${c.slug}`,
      lastModified: now,
      changeFrequency: "daily" as const,
      priority: 0.6,
    })),
  ];
}
