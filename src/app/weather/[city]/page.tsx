import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CloudSun, MapPin, Thermometer, Tornado, Zap } from "lucide-react";
import { pageMeta, SITE } from "@/lib/seo/site";
import {
  CITIES,
  cityBySlug,
  milesToTrack,
  nearbyCities,
  stateSlug,
  type City,
} from "@/lib/geo/cities";
import { STATES } from "@/lib/geo/search";
import { getWeather } from "@/lib/weather/nws";
import { stepsAt } from "@/lib/colors/spc-server";
import { dailyRange } from "@/lib/air/acis";
import { countyAt, countyData, rating } from "@/lib/tornado/db";
import s from "../Weather.module.css";
import { StarBorder } from "@/components/fx/StarBorder";

/** Rebuilt every six hours on demand; the 100 biggest cities are built ahead (W10-8). */
export const revalidate = 21600;
export const dynamicParams = true;
export const generateStaticParams = () =>
  CITIES.slice(0, 100).map((c) => ({ city: c.slug }));

type Props = { params: Promise<{ city: string }> };

const RISK = [
  "No severe risk",
  "General thunderstorms",
  "Marginal risk",
  "Slight risk",
  "Enhanced risk",
  "Moderate or high risk",
];

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = cityBySlug((await params).city);
  if (!c) return {};
  return pageMeta(
    `/weather/${c.slug}`,
    `${c.name}, ${c.st} Weather: Forecast, Storm Risk and Tornado History`,
    `${c.name}, ${STATES[c.st] ?? c.st} weather today: the National Weather Service forecast, the SPC severe storm risk, the last 30 days of highs and lows and every tornado within 10 miles since 1950.`,
  );
}

const day = (ago: number) =>
  new Date(Date.now() - ago * 86400_000).toISOString().slice(0, 10);

async function history(c: City) {
  const county = await countyAt(c.lat, c.lon).catch(() => null);
  const data = county ? await countyData(county.slug).catch(() => null) : null;
  const near = (data?.tors ?? [])
    .map((t) => ({
      t,
      d: milesToTrack(c.lat, c.lon, [t.a[1], t.a[0]], [t.b[1], t.b[0]]),
    }))
    .filter((x) => x.d <= 10)
    .sort((a, b) => b.t.when.localeCompare(a.t.when));
  return { county, near, through: data?.through ?? null };
}

export default async function CityWeather({ params }: Props) {
  const c = cityBySlug((await params).city);
  if (!c) notFound();
  const [wx, risk, month, hist] = await Promise.all([
    getWeather(c.lat, c.lon, 12).catch(() => null),
    stepsAt(c.lat, c.lon).catch(() => []),
    dailyRange(c.lat, c.lon, day(30), day(1)).catch(() => []),
    history(c),
  ]);
  const state = STATES[c.st] ?? c.st;
  const periods = wx?.daily.slice(0, 4) ?? [];
  const days3 = risk.filter((r) => r.day <= 3);
  const top = Math.max(0, ...days3.map((r) => r.step ?? 0));
  const highs = month.map((d) => d.max);
  const lows = month.map((d) => d.min);
  const avg = (a: number[]) =>
    a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null;
  const warm = month.reduce<(typeof month)[number] | null>(
    (b, d) => (!b || d.max > b.max ? d : b),
    null,
  );
  const cold = month.reduce<(typeof month)[number] | null>(
    (b, d) => (!b || d.min < b.min ? d : b),
    null,
  );
  const strongest = hist.near.reduce<(typeof hist.near)[number] | null>(
    (m, x) => (!m || x.t.mag > m.t.mag ? x : m),
    null,
  );
  const killers = hist.near.filter((x) => x.t.deaths > 0).length;
  const near = nearbyCities(c);
  const fmt = (iso: string) =>
    new Date(iso).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  const ld = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "@id": `${SITE.url}/weather/${c.slug}`,
        name: `${c.name}, ${c.st} weather`,
        url: `${SITE.url}/weather/${c.slug}`,
        about: { "@id": `${SITE.url}/weather/${c.slug}#place` },
        isPartOf: { "@type": "WebSite", name: SITE.name, url: SITE.url },
      },
      {
        "@type": "Place",
        "@id": `${SITE.url}/weather/${c.slug}#place`,
        name: `${c.name}, ${state}`,
        geo: { "@type": "GeoCoordinates", latitude: c.lat, longitude: c.lon },
        address: {
          "@type": "PostalAddress",
          addressLocality: c.name,
          addressRegion: c.st,
          addressCountry: "US",
        },
      },
    ],
  };

  return (
    <main className={s.main}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(ld).replace(/</g, "\\u003c"),
        }}
      />
      <nav className={s.crumbs} aria-label="Breadcrumb">
        <Link href="/weather">Weather by city</Link>
        <span aria-hidden>/</span>
        <Link href={`/weather/state/${stateSlug(c.st)}`}>{state}</Link>
      </nav>
      <header className={s.hero}>
        <p className={s.eyebrow}>
          <MapPin aria-hidden /> {state} · population{" "}
          {c.pop.toLocaleString("en-US")}
        </p>
        <h1 className={`display ${s.h1}`}>
          {c.name}, {c.st} weather
        </h1>
        <p className={s.lede}>
          {periods[0]
            ? `${periods[0].name}: ${periods[0].short.toLowerCase()}, ${periods[0].isDay ? "high" : "low"} ${periods[0].temp}°F.`
            : "The forecast is loading from the National Weather Service."}{" "}
          {top >= 2
            ? `SPC has a ${RISK[top].toLowerCase()} of severe storms here in the next three days.`
            : "No severe storm risk from SPC in the next three days."}{" "}
          {hist.near.length
            ? `${hist.near.length} tornado${hist.near.length === 1 ? " has" : "es have"} passed within 10 miles since 1950.`
            : ""}
        </p>
      </header>

      <section className={s.card} aria-labelledby="fc">
        <h2 id="fc">
          <CloudSun aria-hidden /> Forecast
        </h2>
        {periods.length ? (
          <ol className={s.periods}>
            {periods.map((p) => (
              <li key={p.start}>
                <b>{p.name}</b>
                <span className={s.temp}>{p.temp}°</span>
                <small>{p.short}</small>
                {p.pop ? <em>{p.pop}% rain</em> : null}
              </li>
            ))}
          </ol>
        ) : (
          <p className={s.muted}>
            The National Weather Service forecast didn&apos;t answer just now.
          </p>
        )}
        {periods[0] && <p className={s.detail}>{periods[0].detail}</p>}
        <p className={s.src}>National Weather Service</p>
      </section>

      <section className={s.card} aria-labelledby="risk">
        <h2 id="risk">
          <Zap aria-hidden /> Severe storm risk
        </h2>
        <ul className={s.risk}>
          {days3.map((r) => (
            <li key={r.day} data-step={r.step ?? 0}>
              <small>
                {r.day === 1 ? "Today" : r.day === 2 ? "Tomorrow" : "Day 3"}
              </small>
              <b>{r.step == null ? "Not out yet" : RISK[r.step]}</b>
            </li>
          ))}
        </ul>
        <p className={s.src}>NOAA Storm Prediction Center outlooks</p>
      </section>

      {month.length > 0 && (
        <section className={s.card} aria-labelledby="month">
          <h2 id="month">
            <Thermometer aria-hidden /> The last 30 days
          </h2>
          <div className={s.stats}>
            <p>
              <b>{avg(highs)}°</b>
              <small>average high</small>
            </p>
            <p>
              <b>{avg(lows)}°</b>
              <small>average low</small>
            </p>
            {warm && (
              <p>
                <b>{warm.max}°</b>
                <small>warmest, {fmt(`${warm.date}T12:00:00Z`)}</small>
              </p>
            )}
            {cold && (
              <p>
                <b>{cold.min}°</b>
                <small>coldest, {fmt(`${cold.date}T12:00:00Z`)}</small>
              </p>
            )}
          </div>
          <p className={s.src}>Regional Climate Centers (ACIS)</p>
        </section>
      )}

      <section className={s.card} aria-labelledby="tor">
        <h2 id="tor">
          <Tornado aria-hidden /> Tornado history
        </h2>
        {hist.near.length ? (
          <>
            <p className={s.detail}>
              {hist.near.length} tornado
              {hist.near.length === 1 ? "" : "es"} passed within 10 miles of{" "}
              {c.name} in {hist.county?.name ?? "the county"} since 1950
              {strongest && strongest.t.mag >= 0
                ? `, the strongest rated ${rating(strongest.t)}`
                : ""}
              {killers ? `; ${killers} of them took lives` : ""}.
            </p>
            <ol className={s.tors}>
              {hist.near.slice(0, 6).map(({ t, d }) => (
                <li key={`${t.when}-${t.a.join()}`}>
                  <b>{rating(t)}</b>
                  <span>{fmt(t.when)}</span>
                  <small>
                    {t.miles.toFixed(1)} mile path,{" "}
                    {d < 1 ? "through town" : `${d.toFixed(1)} miles away`}
                  </small>
                </li>
              ))}
            </ol>
          </>
        ) : (
          <p className={s.detail}>
            No recorded tornado has passed within 10 miles of {c.name}
            {hist.county ? ` inside ${hist.county.name}` : ""} since 1950.
          </p>
        )}
        {hist.county && (
          <Link
            href={`/severe-weather-history/tornado-database/${hist.county.slug}`}
            className={s.more}
          >
            Every tornado in {hist.county.name}
          </Link>
        )}
        <p className={s.src}>
          NOAA Storm Prediction Center tornado record
          {hist.through ? `, through ${hist.through}` : ""}
        </p>
      </section>

      <section className={s.join}>
        <h2>Live radar and warnings for {c.name}</h2>
        <p>
          Push alerts when a warning touches your spot, live radar, SPC outlooks
          and storm tools. Free to start.
        </p>
        <StarBorder>
          <Link href="/join" className={s.cta}>
            Start free
          </Link>
        </StarBorder>
      </section>

      <section aria-labelledby="near">
        <h2 id="near" className={s.h2}>
          Nearby
        </h2>
        <ul className={s.near}>
          {near.map(({ x, d }) => (
            <li key={x.slug}>
              <Link href={`/weather/${x.slug}`}>
                {x.name}, {x.st}
                <small>{Math.round(d)} mi</small>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
