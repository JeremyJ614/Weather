import { Breadcrumbs } from "@/components/seo/Breadcrumbs";
import type { Metadata } from "next";
import Link from "@/components/IntentLink";
import { PageHero } from "@/components/ui/PageHero";
import { seoMeta } from "@/lib/seo/copy";
import s from "./Report.module.css";

export const generateMetadata = (): Promise<Metadata> =>
  seoMeta(
    "/reports",
    "Data reports",
    "Free weather data reports from StormSync Weather, made to be cited.",
  );

const REPORTS = [
  {
    href: "/reports/tornado-season-2026",
    title: "The 2026 tornado season in numbers",
    sub: "Reports by month and state, the busiest days, and 75 years for comparison. Updated daily.",
  },
];

/** Data reports (B8): short, chart-led and free to cite. */
export default function Reports() {
  return (
    <main className="grid gap-4 pb-10">
      <Breadcrumbs inset trail={[{ name: "Reports" }]} />
      <PageHero
        eyebrow={["Free to cite"]}
        title="Data reports"
        subtitle="Numbers nobody else puts together, ready for reporters, teachers and bloggers."
      />
      <div className={s.list}>
        {REPORTS.map((r) => (
          <Link key={r.href} href={r.href}>
            <b>{r.title}</b>
            <small>{r.sub}</small>
          </Link>
        ))}
      </div>
    </main>
  );
}
