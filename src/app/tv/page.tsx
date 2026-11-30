import type { Metadata } from "next";
import { TvView } from "./TvView";

export const metadata: Metadata = {
  title: "Weather Center TV",
  description:
    "A lean-back weather screen: live radar, SPC risk, warnings and the SSWXCon score cycling on their own.",
};

/** Weather Center TV (docs/13 §18): ?scenes=radar,spc,warnings,score · ?mode=obs · ?kiosk=1. */
export default function Tv() {
  return <TvView />;
}
