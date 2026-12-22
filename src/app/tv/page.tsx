import { getTvSettings } from "@/lib/tv/settings-server";
import { TvPlayer } from "@/features/tv/TvPlayer";
import { pageMeta } from "@/lib/seo/site";

export const metadata = pageMeta(
  "/tv",
  "Weather Center TV",
  "A lean-back weather channel: live radar, SPC outlooks, warnings, globes and the SSWXCon score, cycling on their own.",
  { ownCard: true },
);

/** Weather Center TV (Fix it List #44): ?scene=<id> · ?scenes=a,b · ?t=<transition> · ?mode=obs · ?kiosk=1. */
export default async function TvPage() {
  return <TvPlayer settings={await getTvSettings()} mode="full" />;
}
