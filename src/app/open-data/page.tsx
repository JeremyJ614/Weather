import { Breadcrumbs } from "@/components/seo/Breadcrumbs";
import type { Metadata } from "next";
import Link from "@/components/IntentLink";
import { Database } from "lucide-react";
import { PageHero } from "@/components/ui/PageHero";
import { seoMeta } from "@/lib/seo/copy";
import { JsonLd } from "@/components/seo/JsonLd";
import { tornadoDataset } from "@/lib/seo/schema";
import { DataBuilder } from "./DataBuilder";
import s from "../widgets/Widgets.module.css";

export const generateMetadata = (): Promise<Metadata> =>
  seoMeta(
    "/open-data",
    "Open tornado data",
    "Free CSV and JSON of every NWS surveyed tornado track by year and state, plus an embeddable tornado map, for teachers, students and journalists.",
  );

const COLUMNS: [string, string][] = [
  ["date", "Day of the tornado (Central time), YYYY-MM-DD"],
  ["state", "Two letter state where it touched down"],
  ["rating", "EF rating from the survey (EFU when unrated)"],
  ["miles", "Path length in miles"],
  ["width_yards", "Widest damage in yards (0 when not recorded)"],
  ["deaths, injuries", "Casualties the survey recorded"],
  ["office", "The NWS office that surveyed it"],
  ["start_lat, start_lon", "Where the path begins"],
  ["end_lat, end_lon", "Where the path ends"],
  [
    "source",
    "weather.sswx.space (CSV only), so the credit travels with the file",
  ],
];

/** Open data for teachers and journalists (Document 4 A11): the public tornado endpoint, explained. */
export default function OpenData() {
  return (
    <main className="mx-auto grid max-w-2xl gap-4 pb-28">
      <Breadcrumbs trail={[{ name: "Open tornado data" }]} />
      <PageHero
        icon={<Database aria-hidden />}
        eyebrow={["Free", "No key", "CSV and JSON"]}
        title="Open tornado data"
        subtitle="Every tornado track the National Weather Service surveyed, by year and state, ready for a lesson, a story or a spreadsheet."
      />
      <JsonLd data={tornadoDataset(new Date().getUTCFullYear())} />
      <DataBuilder />
      <section className={s.wrap}>
        <h2 className={s.h}>What each row holds</h2>
        <dl className={s.cols}>
          {COLUMNS.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        <h2 className={s.h}>Good to know</h2>
        <ul className={s.list}>
          <li>
            These are the tracks NWS offices surveyed with the Damage Assessment
            Toolkit. That is most tornadoes but not every one (fewer in the open
            Plains), so for an official yearly count use the Storm Prediction
            Center&apos;s list.
          </li>
          <li>
            A finished year never changes and is cached for a week. This
            year&apos;s file refreshes every hour as new surveys come in.
          </li>
          <li>
            No key or sign up. Up to 90 requests a minute from one address; the
            same file asked for twice is served from the cache.
          </li>
          <li>
            Free to use in class, in print and on air. Please credit{" "}
            <b>StormSync Weather (weather.sswx.space)</b> and link back when you
            publish. The underlying NWS data is public domain.
          </li>
        </ul>
        <h2 className={s.h}>Want a map instead?</h2>
        <p className={s.note}>
          The <Link href="/widgets">tornado track map widget</Link> puts any
          year, national or one state, on your own page with one line of code.
          Explore every track in 2D and 3D on{" "}
          <Link href="/severe-weather-history">Severe Weather History</Link>.
        </p>
      </section>
    </main>
  );
}
