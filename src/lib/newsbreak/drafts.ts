import "server-only";
import { PLACES } from "@/lib/geo/places.data";
import { parsePlaces } from "@/lib/geo/search";

/**
 * NewsBreak Creator Program (post-launch A10, B9): original local posts drafted from live data
 * for the owner to post as a NewsBreak creator. A storm-day explainer whenever SPC has a Slight
 * risk or higher, naming the biggest towns inside it, and a short forecast for each of those
 * towns from the National Weather Service. NewsBreak's contributor rules (creators.newsbreak.com/legal):
 * at least 250 words, at least one credited image, a plain factual headline, and no links in the
 * article, so posts name their sources and StormSync Weather in words and carry no address.
 */
const UA = {
  "User-Agent": "StormSync Weather (https://weather.sswx.space)",
  Accept: "application/geo+json",
};
type Poly = number[][][];
type Feature = {
  properties: { LABEL?: string; LABEL2?: string };
  geometry: { type: string; coordinates: Poly | Poly[] };
};

export type Draft = {
  kind: "explainer" | "town";
  title: string;
  body: string;
  town?: string;
  /** Words in the body (NewsBreak needs 250 or more). */
  words: number;
  /** Which picture to attach and how to credit it. */
  image: string;
};
export const NB_MIN_WORDS = 250;
const count = (t: string) => t.split(/\s+/).filter(Boolean).length;
const MEANS: Record<string, string> = {
  SLGT: "scattered severe storms are possible",
  ENH: "numerous severe storms are possible",
  MDT: "widespread severe storms are likely",
  HIGH: "a major severe weather outbreak is expected",
};
const SHELTER =
  "Know where you would shelter now, before anything is on radar: the lowest floor of a sturdy building, in an interior room without windows such as a closet, bathroom or hallway. Mobile homes and vehicles are not safe in a tornado, so know the nearest sturdy building you can reach in a few minutes. For hail, move cars under cover and stay away from windows. For damaging winds, bring in or tie down patio furniture, trash cans and anything else that can blow around.";
const WARN =
  "Have at least two ways to get warnings, such as a weather radio, the alerts on your phone and local television or radio, and charge your phone before storms arrive. A watch means conditions are right for severe storms to form. A warning means a storm is happening or about to happen near you, and it is time to take shelter right away.";
const SOURCES =
  "Forecasts can change through the day as the outlook is updated. Sources: NOAA Storm Prediction Center and the National Weather Service. Written by StormSync Weather.";
const IMAGE =
  "Attach today's SPC Day 1 outlook card (Spc Probability page, High quality, Picture). Credit: StormSync Weather, data from NOAA Storm Prediction Center.";

const ORDER = ["TSTM", "MRGL", "SLGT", "ENH", "MDT", "HIGH"];
const NAME: Record<string, string> = {
  SLGT: "Slight Risk (level 2 of 5)",
  ENH: "Enhanced Risk (level 3 of 5)",
  MDT: "Moderate Risk (level 4 of 5)",
  HIGH: "High Risk (level 5 of 5)",
};

function inRing(x: number, y: number, ring: number[][]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)
      inside = !inside;
  }
  return inside;
}
function inFeature(f: Feature, lon: number, lat: number) {
  const polys = (
    f.geometry.type === "Polygon"
      ? [f.geometry.coordinates]
      : f.geometry.coordinates
  ) as Poly[];
  return polys.some(
    (p) =>
      inRing(lon, lat, p[0]) && !p.slice(1).some((h) => inRing(lon, lat, h)),
  );
}

async function spc(path: string) {
  const r = await fetch(`https://www.spc.noaa.gov/products/outlook/${path}`, {
    headers: UA,
    next: { revalidate: 1800 },
    signal: AbortSignal.timeout(15000),
  }).catch(() => null);
  return r?.ok ? ((await r.json()) as { features: Feature[] }) : null;
}

/** The highest probability band (%) of one hazard at a spot, or 0. */
function probAt(d: { features: Feature[] } | null, lon: number, lat: number) {
  let best = 0;
  for (const f of d?.features ?? []) {
    const v = Number.parseFloat(
      String(f.properties.LABEL ?? "").replace("SIGN", ""),
    );
    if (Number.isFinite(v) && v > best && inFeature(f, lon, lat))
      best = v < 1 ? v * 100 : v;
  }
  return best;
}

async function nwsToday(lat: number, lon: number) {
  const p = await fetch(
    `https://api.weather.gov/points/${lat.toFixed(3)},${lon.toFixed(3)}`,
    {
      headers: UA,
      next: { revalidate: 86400 },
      signal: AbortSignal.timeout(15000),
    },
  ).catch(() => null);
  if (!p?.ok) return null;
  const url = ((await p.json()) as { properties?: { forecast?: string } })
    .properties?.forecast;
  if (!url) return null;
  const f = await fetch(url, {
    headers: UA,
    next: { revalidate: 3600 },
    signal: AbortSignal.timeout(15000),
  }).catch(() => null);
  if (!f?.ok) return null;
  const periods =
    (
      (await f.json()) as {
        properties?: { periods?: { name: string; detailedForecast: string }[] };
      }
    ).properties?.periods ?? [];
  return periods.slice(0, 4);
}

let rows: ReturnType<typeof parsePlaces> | null = null;

export async function newsbreakDrafts(): Promise<{
  at: string;
  risk: string | null;
  drafts: Draft[];
}> {
  const [cat, torn, wind, hail] = await Promise.all([
    spc("day1otlk_cat.nolyr.geojson"),
    spc("day1otlk_torn.nolyr.geojson"),
    spc("day1otlk_wind.nolyr.geojson"),
    spc("day1otlk_hail.nolyr.geojson"),
  ]);
  const top = (cat?.features ?? []).reduce(
    (a, f) => Math.max(a, ORDER.indexOf(String(f.properties.LABEL))),
    -1,
  );
  const at = new Date().toISOString();
  if (top < 2) return { at, risk: null, drafts: [] };
  const label = ORDER[top];
  rows ??= parsePlaces(PLACES);
  // The biggest towns inside the highest category (then the next one down), most populous first.
  const towns: {
    name: string;
    st: string;
    lat: number;
    lon: number;
    cat: string;
  }[] = [];
  for (let c = top; c >= 2 && towns.length < 5; c--) {
    const feats = (cat?.features ?? []).filter(
      (f) => f.properties.LABEL === ORDER[c],
    );
    for (const r of rows) {
      if (r.pop < 40000 || towns.length >= 5) break;
      if (towns.some((t) => t.name === r.name && t.st === r.st)) continue;
      if (feats.some((f) => inFeature(f, r.lon, r.lat)))
        towns.push({
          name: r.name,
          st: r.st,
          lat: r.lat,
          lon: r.lon,
          cat: ORDER[c],
        });
    }
  }
  const day = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: "America/Chicago",
  });
  const list = towns.map((t) => `${t.name}, ${t.st}`);
  const threats = towns.length
    ? (() => {
        const t = Math.max(...towns.map((x) => probAt(torn, x.lon, x.lat)));
        const w = Math.max(...towns.map((x) => probAt(wind, x.lon, x.lat)));
        const h = Math.max(...towns.map((x) => probAt(hail, x.lon, x.lat)));
        return [
          w ? `damaging winds (up to a ${w}% chance within 25 miles)` : null,
          h ? `large hail (up to ${h}%)` : null,
          t ? `tornadoes (up to ${t}%)` : null,
        ].filter(Boolean) as string[];
      })()
    : [];
  const level = NAME[label];
  const explainer = [
    `The Storm Prediction Center has placed ${list.length ? list.join(", ") : "parts of the country"} under a ${level} for severe thunderstorms on ${day}. On the center's five level scale, that means ${MEANS[label]}.`,
    threats.length
      ? `The main threats are ${threats.join(", ")}. Those numbers are the chance of that kind of severe weather within 25 miles of any point in the area, so even a 15 percent chance is a serious signal, not a small one.`
      : "",
    "Storms like these usually build in the afternoon and evening as the day heats up, and they can keep going after dark. Storms at night are the most dangerous because they are hard to see coming and many people are asleep.",
    "The outlook is issued several times a day, and the risk area can grow, shrink or move as forecasters see how the morning plays out. If you have plans outdoors this afternoon or evening, keep an eye on the sky and on your alerts, and have a plan to get inside quickly.",
    SHELTER,
    WARN,
    SOURCES,
  ]
    .filter(Boolean)
    .join("\n\n");
  const drafts: Draft[] = [
    {
      kind: "explainer",
      title:
        `Severe storms possible ${day}${list.length ? ` in ${list.slice(0, 2).join(" and ")}` : ""}: what to know`.slice(
          0,
          99,
        ),
      body: explainer,
      words: count(explainer),
      image: IMAGE,
    },
  ];
  const forecasts = await Promise.all(
    towns.slice(0, 3).map((t) => nwsToday(t.lat, t.lon).catch(() => null)),
  );
  towns.slice(0, 3).forEach((t, i) => {
    const p = forecasts[i];
    if (!p?.length) return;
    const tw = probAt(wind, t.lon, t.lat);
    const th = probAt(hail, t.lon, t.lat);
    const tt = probAt(torn, t.lon, t.lat);
    const odds = [
      tw ? `${tw} percent for damaging winds` : null,
      th ? `${th} percent for large hail` : null,
      tt ? `${tt} percent for a tornado` : null,
    ].filter(Boolean);
    const parts = [
      `${t.name} is inside today's ${NAME[t.cat]} for severe thunderstorms from the Storm Prediction Center. Here is the National Weather Service forecast for ${t.name}, followed by what to do if storms reach you.`,
      ...p.map((x) => `${x.name}: ${x.detailedForecast}`),
      odds.length
        ? `For ${t.name}, the Storm Prediction Center gives a ${odds.join(", ")} within 25 miles. Even small numbers matter on days like this: they are chances for any point near town, not for the whole region.`
        : "",
      SHELTER,
      WARN,
      SOURCES,
    ].filter(Boolean);
    const body = parts.join("\n\n");
    drafts.push({
      kind: "town",
      town: `${t.name}, ${t.st}`,
      title: `${t.name} weather: ${p[0].name.toLowerCase()} and tonight`.slice(
        0,
        99,
      ),
      body,
      words: count(body),
      image: `Attach a picture of ${t.name}'s radar or the SPC outlook card. Credit: StormSync Weather, data from NOAA.`,
    });
  });
  return { at, risk: NAME[label], drafts };
}
