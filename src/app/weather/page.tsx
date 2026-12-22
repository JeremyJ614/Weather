import type { Metadata } from "next";
import Link from "@/components/IntentLink";
import { pageMeta } from "@/lib/seo/site";
import { CITIES, stateSlug } from "@/lib/geo/cities";
import { STATES } from "@/lib/geo/search";
import s from "./Weather.module.css";

export const metadata: Metadata = pageMeta(
  "/weather",
  "Weather by City: Forecasts, Storm Risk and Tornado History",
  "Forecasts, severe storm risk, the last 30 days and tornado history for the 1,000 largest US cities, state by state.",
);

/** The city pages' front door (W10-8): every state, then its biggest cities. */
export default function WeatherIndex() {
  const states = Object.keys(STATES)
    .filter((st) => CITIES.some((c) => c.st === st))
    .sort((a, b) => STATES[a].localeCompare(STATES[b]));
  return (
    <main className={s.main}>
      <header className={s.hero}>
        <p className={s.eyebrow}>StormSync Weather</p>
        <h1 className={`display ${s.h1}`}>Weather by city</h1>
        <p className={s.lede}>
          The forecast, the severe storm risk, the last 30 days and the tornado
          history for the 1,000 largest cities in the United States.
        </p>
      </header>
      <section aria-labelledby="top">
        <h2 id="top" className={s.h2}>
          Largest cities
        </h2>
        <ul className={s.near}>
          {CITIES.slice(0, 24).map((c) => (
            <li key={c.slug}>
              <Link href={`/weather/${c.slug}`}>
                {c.name}, {c.st}
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="states">
        <h2 id="states" className={s.h2}>
          By state
        </h2>
        <ul className={s.near}>
          {states.map((st) => (
            <li key={st}>
              <Link href={`/weather/state/${stateSlug(st)}`}>
                {STATES[st]}
                <small>{CITIES.filter((c) => c.st === st).length}</small>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
