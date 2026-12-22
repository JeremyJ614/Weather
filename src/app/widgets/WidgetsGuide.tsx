import Link from "@/components/IntentLink";
import { JsonLd } from "@/components/seo/JsonLd";
import { faqPage } from "@/lib/seo/schema";
import s from "./Widgets.module.css";

const WHO: { name: string; href: string; for: string }[] = [
  {
    name: "SSWXCon Score",
    href: "/sswxcon",
    for: "Local news sites, weather clubs and school pages that want one number that says how stormy the country is right now, with a color a child can read.",
  },
  {
    name: "SPC Day 1 Outlook",
    href: "/spc-probability",
    for: "Emergency managers, storm spotter groups, churches and event pages that need today's severe risk map without opening another website.",
  },
  {
    name: "Radar loop",
    href: "/radar-model-runs",
    for: "Farms, marinas, golf courses, campgrounds and ski hills: a looping radar from the NWS radar nearest to you, set once.",
  },
  {
    name: "Your town",
    href: "/",
    for: "City, county and small business sites: current conditions and any active warning for your town, in a card that fits a sidebar.",
  },
  {
    name: "Tornado track map",
    href: "/severe-weather-history",
    for: "Teachers, students, reporters and bloggers: every surveyed tornado track of a year, for the whole country or one state.",
  },
];

const STEPS: [string, string][] = [
  [
    "Pick a widget",
    "Choose one above, then set its look (dark or light) and, for the town, radar and tornado map widgets, the place, year or state.",
  ],
  [
    "Check the preview",
    "The preview is the real widget, not a picture. What you see is what your visitors get.",
  ],
  [
    "Copy the code",
    "Tap Copy code. It is one line of HTML (an iframe) that works on any site that lets you paste HTML.",
  ],
  [
    "Paste it where you want it",
    "In WordPress use a Custom HTML block. In Squarespace, Wix, Weebly and Google Sites use an Embed or Code block. On a plain page paste it between your own tags.",
  ],
];

const FAQ: { q: string; a: string }[] = [
  {
    q: "Are the weather widgets really free?",
    a: "Yes. There is no key, no sign up and no limit on how many sites use them. They are free for schools, clubs, businesses and blogs. Please keep the small Weather by StormSync credit in the widget.",
  },
  {
    q: "Will a widget slow my website down?",
    a: "No. Each widget is a tiny standalone page with its own small style sheet and no tracking scripts, and it loads lazily, so it waits until a visitor scrolls near it. Most are a few kilobytes.",
  },
  {
    q: "How often does the data update?",
    a: "The widgets refresh about every ten minutes. The data comes from the National Weather Service, the Storm Prediction Center and Open-Meteo, the same sources the Weather Center uses.",
  },
  {
    q: "Can I match the widget to my site's colors?",
    a: "Each widget has a dark and a light look. The size is yours to set: the code uses a width of 340 pixels and never wider than its container, so it fits phones as well as sidebars.",
  },
  {
    q: "Does the widget link to anything?",
    a: "Tapping a widget opens the matching full page on weather.sswx.space, for example the tornado track map opens Severe Weather History. That link is the credit that keeps the widgets free.",
  },
  {
    q: "Where does the tornado track data come from?",
    a: "From the damage surveys the National Weather Service files with its Damage Assessment Toolkit. The same tracks are free to download as CSV or JSON on the open tornado data page.",
  },
];

/** What the free widgets are for, how to add one and the questions people ask (the page's words, for readers and search). */
export function WidgetsGuide() {
  return (
    <section className={s.wrap}>
      <h2 className={s.h}>Who each widget is for</h2>
      <ul className={s.list}>
        {WHO.map((w) => (
          <li key={w.name}>
            <b>{w.name}.</b> {w.for}{" "}
            <Link href={w.href}>See the full page</Link>.
          </li>
        ))}
      </ul>
      <h2 className={s.h}>Add one in four steps</h2>
      <ol className={s.list} style={{ listStyle: "decimal" }}>
        {STEPS.map(([t, d]) => (
          <li key={t}>
            <b>{t}.</b> {d}
          </li>
        ))}
      </ol>
      <h2 className={s.h}>Questions people ask</h2>
      <div className="grid gap-2">
        {FAQ.map((f) => (
          <details key={f.q} className={s.faq}>
            <summary>{f.q}</summary>
            <p>{f.a}</p>
          </details>
        ))}
      </div>
      <p className={s.note}>
        Need the numbers instead of a picture? The{" "}
        <Link href="/open-data">open tornado data</Link> is free too, and the{" "}
        <Link href="/free-content-library">Free Content Library</Link> explains
        what these maps and scores mean.
      </p>
      <JsonLd data={faqPage(FAQ.map((f) => ({ q: f.q, a: f.a })))} />
    </section>
  );
}
