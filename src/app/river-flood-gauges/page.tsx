import type { Metadata } from "next";
import { seoMeta } from "@/lib/seo/copy";
import { Droplets } from "lucide-react";
import { ModuleOff } from "@/components/ops/ModuleOff";
import { PageHero } from "@/components/ui/PageHero";
import { getColors } from "@/lib/colors/server";
import { getSiteDefaults } from "@/lib/settings";
import { riverBoard } from "@/lib/rivers/data";
import { RiversView } from "./RiversView";

export const generateMetadata = (): Promise<Metadata> =>
  seoMeta(
    "/river-flood-gauges",
    "River & Flood Gauges",
    "Which rivers are flooding now, which flood next, and what the water reaches at every height.",
  );
export const revalidate = 600;

/** When this copy of the page was made (it is remade every 10 minutes at most). */
const asOf = async () => Date.now();

export default async function RiverFloodGauges() {
  const { disabled } = await getSiteDefaults();
  const off = disabled.includes("rivers");
  const [board, colors] = off
    ? [null, {}]
    : await Promise.all([riverBoard().catch(() => null), getColors()]);
  // Said in Central time here, so the page and the phone agree on it.
  const at = await asOf();
  const ct = (t: number, o: Intl.DateTimeFormatOptions) =>
    new Date(t).toLocaleString("en-US", { timeZone: "America/Chicago", ...o });
  return (
    <main className="mx-auto max-w-2xl px-4 pt-4 pb-28">
      <PageHero
        icon={<Droplets aria-hidden />}
        eyebrow={["NWS", "River forecasts"]}
        title="River & Flood Gauges"
        subtitle="Which rivers are flooding now, which flood next, and what the water reaches at every height."
      />
      {off ? (
        <ModuleOff label="River & Flood Gauges" />
      ) : board ? (
        <RiversView
          {...board}
          asOf={new Date(at).toISOString()}
          stamp={`${ct(at, { hour: "numeric", minute: "2-digit" })} CT`}
          days={[1, 2, 3, 4, 5].map((d) =>
            ct(at + d * 86400_000, { weekday: "short" }),
          )}
          colors={colors}
        />
      ) : (
        <p className="text-muted">
          The national river gauge service isn&apos;t answering right now. Try
          again in a few minutes.
        </p>
      )}
    </main>
  );
}
