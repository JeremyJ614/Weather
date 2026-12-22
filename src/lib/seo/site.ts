import type { Metadata } from "next";

/** Who and where the site is, for metadata, structured data, the sitemap and feeds. */
export const SITE = {
  url: "https://weather.sswx.space",
  name: "StormSync Weather",
  publisher: "StormSync Media",
  description:
    "Severe weather, live radar, SPC outlooks, forecasts and storm chasing tools from StormSync Media. Free to start, built for phones.",
  logo: "/icons/icon-512.png",
  /** The owner's other public sites (Organization `sameAs`); only properties that are live are listed. */
  sameAs: [
    "https://sswx.space",
    "https://academy.sswx.space",
    "https://studio.sswx.space",
    "https://sports.sswx.space",
  ],
} as const;

/** The SSWX network, linked from the footer row so each site lends weight to the others. */
export const NETWORK = [
  {
    name: "StormSync Academy",
    url: "https://academy.sswx.space",
    what: "Storm chasing, forecasting and sky photography, taught by chasers",
  },
  {
    name: "StormSync Virtual Studio",
    url: "https://studio.sswx.space",
    what: "Websites, apps, branding, marketing and tech support",
  },
  {
    name: "SSWX Sports",
    url: "https://sports.sswx.space",
    what: "College football and NFL scores, stats and pick'em",
  },
] as const;

/** Google shows about 60 characters of a title. */
export const TITLE_MAX = 60;

/**
 * The title as search shows it: the layout's template adds " · StormSync Weather", unless the
 * page's own words already carry the brand or the whole line would run past 60 characters
 * (then the short brand "SSWX" closes it, or the bare title when even that is too long).
 */
export function fitTitle(title: string): { absolute: string } | string {
  if (/storm\s?sync/i.test(title)) return { absolute: title };
  if (`${title} · ${SITE.name}`.length <= TITLE_MAX) return title;
  const short = `${title} · SSWX`;
  return { absolute: short.length <= TITLE_MAX ? short : title };
}

/** The same title as one plain string (Open Graph and Twitter cards have no template). */
export function fullTitle(title: string): string {
  const t = fitTitle(title);
  return typeof t === "string" ? `${t} · ${SITE.name}` : t.absolute;
}

/**
 * One page's title, description, canonical address, Open Graph and Twitter card. The root
 * layout's title template adds " · StormSync Weather"; `noindex` keeps private pages
 * (settings, sign-in flows) out of search results.
 */
export function pageMeta(
  path: string,
  title: string,
  description: string,
  opts: {
    noindex?: boolean;
    type?: "website" | "article";
    /** The page has its own `opengraph-image` file, which only counts when no image is named here. */
    ownCard?: boolean;
  } = {},
): Metadata {
  const full = fullTitle(title);
  // The brand card (app/opengraph-image).
  const images = !opts.ownCard && {
    images: [
      { url: "/opengraph-image", width: 1200, height: 630, alt: SITE.name },
    ],
  };
  return {
    title: fitTitle(title),
    description,
    alternates: { canonical: path },
    openGraph: {
      title: full,
      description,
      url: path,
      siteName: SITE.name,
      type: opts.type ?? "website",
      locale: "en_US",
      ...images,
    },
    twitter: {
      card: "summary_large_image",
      title: full,
      description,
      ...images,
    },
    ...(opts.noindex && { robots: { index: false, follow: true } }),
  };
}
