import type { Metadata } from "next";
import Link from "@/components/IntentLink";
import { notFound } from "next/navigation";
import { pageMeta } from "@/lib/seo/site";
import { CITIES, stateBySlug, stateSlug } from "@/lib/geo/cities";
import { STATES } from "@/lib/geo/search";
import s from "../../Weather.module.css";

type Props = { params: Promise<{ st: string }> };

export const generateStaticParams = () =>
  [...new Set(CITIES.map((c) => c.st))].map((st) => ({ st: stateSlug(st) }));
export const dynamicParams = false;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const st = stateBySlug((await params).st);
  if (!st) return {};
  return pageMeta(
    `/weather/state/${stateSlug(st)}`,
    `${STATES[st]} Weather by City`,
    `Forecasts, severe storm risk and tornado history for every large city in ${STATES[st]}.`,
  );
}

/** A state hub (W10-8): links to each of its city pages, largest first. */
export default async function StateWeather({ params }: Props) {
  const st = stateBySlug((await params).st);
  if (!st) notFound();
  const list = CITIES.filter((c) => c.st === st);
  return (
    <main className={s.main}>
      <nav className={s.crumbs} aria-label="Breadcrumb">
        <Link href="/weather">Weather by city</Link>
      </nav>
      <header className={s.hero}>
        <p className={s.eyebrow}>StormSync Weather</p>
        <h1 className={`display ${s.h1}`}>{STATES[st]} weather</h1>
        <p className={s.lede}>
          The forecast, storm risk and tornado history for {list.length}{" "}
          {list.length === 1 ? "city" : "cities"} in {STATES[st]}.
        </p>
      </header>
      <ul className={s.near}>
        {list.map((c) => (
          <li key={c.slug}>
            <Link href={`/weather/${c.slug}`}>
              {c.name}
              <small>{c.pop.toLocaleString("en-US")}</small>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
