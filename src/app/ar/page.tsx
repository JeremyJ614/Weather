import { pageMeta } from "@/lib/seo/site";
import { ArView } from "@/features/ar/ArView";

export const metadata = pageMeta(
  "/ar",
  "AR Storm View",
  "Point your phone at the sky and see every storm around you: distance, height, strength, motion, hail, rotation and warnings.",
  { noindex: true },
);

/** AR Storm View (Fix list #43 F18): opened from Radar & Model Runs. */
export default function ArPage() {
  return <ArView />;
}
