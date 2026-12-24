import Link from "next/link";
import type { ComponentProps } from "react";

/**
 * A Link that doesn't fetch its page just because it scrolled into view: menus show dozens of links
 * at once, and fetching them all crowded out the page actually tapped on a phone. The page starts
 * loading when someone reaches for it (finger down, mouse over, keyboard focus), which one listener
 * does for every link on the site (src/features/shell/press.ts).
 */
export default function IntentLink(props: ComponentProps<typeof Link>) {
  return <Link {...props} prefetch={false} />;
}
