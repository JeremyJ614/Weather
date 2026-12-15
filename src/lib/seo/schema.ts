import { SITE } from "./site";

const abs = (path: string) => new URL(path, SITE.url).toString();
const ORG = `${SITE.url}/#organization`;

/** Who publishes the site, the site itself and the app it is (every page). */
export const siteGraph = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": ORG,
      name: SITE.publisher,
      url: SITE.url,
      logo: abs(SITE.logo),
      sameAs: SITE.sameAs,
    },
    {
      "@type": "WebSite",
      "@id": `${SITE.url}/#website`,
      name: SITE.name,
      url: SITE.url,
      description: SITE.description,
      publisher: { "@id": ORG },
      inLanguage: "en-US",
    },
    {
      "@type": "WebApplication",
      "@id": `${SITE.url}/#app`,
      name: SITE.name,
      url: SITE.url,
      description: SITE.description,
      applicationCategory: "WeatherApplication",
      operatingSystem: "Any (web browser)",
      browserRequirements: "A modern browser with JavaScript",
      publisher: { "@id": ORG },
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      featureList: [
        "Live radar, MRMS and satellite loops",
        "SPC convective outlooks and probabilities",
        "Warnings and storm reports on a live map",
        "Tropical outlook with cones and recon",
        "Storm chasing outlook and chase log",
        "Experimental weather engines on live NOAA data",
        "Weather glossary and a free weather school",
      ],
    },
  ],
};

/** A FAQ as FAQPage rich results. */
export const faqPage = (items: { q: string; a: string }[]) => ({
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: items.map((x) => ({
    "@type": "Question",
    name: x.q,
    acceptedAnswer: { "@type": "Answer", text: x.a },
  })),
});

/** A story or article, with its publisher. */
export const articleOf = (a: {
  path: string;
  title: string;
  description: string;
  published?: string;
  image?: string | null;
  kind?: "NewsArticle" | "Article";
}) => ({
  "@context": "https://schema.org",
  "@type": a.kind ?? "Article",
  headline: a.title.slice(0, 110),
  description: a.description,
  url: abs(a.path),
  mainEntityOfPage: abs(a.path),
  ...(a.published && { datePublished: a.published }),
  ...(a.image && { image: [a.image] }),
  publisher: { "@id": ORG, "@type": "Organization", name: SITE.publisher },
  author: { "@type": "Organization", name: SITE.publisher },
});

/** A glossary as a set of defined terms. */
export const termSet = (
  terms: { term: string; desc: string; id?: string }[],
) => ({
  "@context": "https://schema.org",
  "@type": "DefinedTermSet",
  name: "Weather Glossary",
  url: abs("/weather-glossary"),
  hasDefinedTerm: terms.map((t) => ({
    "@type": "DefinedTerm",
    name: t.term,
    description: t.desc,
    ...(t.id && { url: abs(`/weather-glossary#${t.id}`) }),
  })),
});

/**
 * The open tornado data as a schema.org Dataset (Google Dataset Search): one CSV and one JSON
 * file for each of the last `years` years, from the public tornado endpoint.
 */
export function tornadoDataset(year: number, years = 16) {
  const file = (y: number, fmt: "csv" | "json") => ({
    "@type": "DataDownload",
    encodingFormat: fmt === "csv" ? "text/csv" : "application/json",
    name: `Surveyed tornado tracks ${y} (${fmt.toUpperCase()})`,
    contentUrl: abs(`/api/public/tornadoes?year=${y}&format=${fmt}`),
  });
  const list = Array.from({ length: years }, (_, i) => year - i);
  return {
    "@context": "https://schema.org",
    "@type": "Dataset",
    "@id": abs("/open-data#dataset"),
    name: "US surveyed tornado tracks, by year and state",
    description:
      "Every tornado track the National Weather Service surveyed with the Damage Assessment Toolkit: date, state, EF rating, path length and width, casualties, surveying office and start and end points. Free CSV and JSON, no key, filterable by year, state and minimum rating.",
    url: abs("/open-data"),
    keywords: [
      "tornado",
      "EF scale",
      "damage survey",
      "National Weather Service",
      "severe weather",
      "open data",
    ],
    creator: { "@id": ORG },
    publisher: { "@id": ORG },
    isBasedOn: "https://apps.dat.noaa.gov/StormDamage/DamageViewer/",
    isAccessibleForFree: true,
    license: {
      "@type": "CreativeWork",
      name: "Free to use in class, in print and on air with credit to StormSync Weather",
      url: abs("/open-data"),
    },
    temporalCoverage: `${list.at(-1)}-01-01/..`,
    spatialCoverage: { "@type": "Place", name: "United States" },
    variableMeasured: [
      "date",
      "state",
      "EF rating",
      "path length (miles)",
      "path width (yards)",
      "deaths",
      "injuries",
      "surveying office",
      "start and end coordinates",
    ],
    distribution: list.flatMap((y) => [file(y, "csv"), file(y, "json")]),
  };
}
