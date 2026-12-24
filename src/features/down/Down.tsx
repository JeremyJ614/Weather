import dynamic from "next/dynamic";
import type { ComponentProps } from "react";
import type { DownCard } from "./DownCard";

type Props = ComponentProps<typeof DownCard>;

/** What still shows if the card's own code can't load, as it may not on a phone with no signal. */
const Plain = ({ who, many }: Props) => (
  <p role="status">
    {who} {many ? "aren't" : "isn't"} answering right now.
  </p>
);

/**
 * The card for a source that isn't answering. Pages only carry this line of it; the card itself is
 * fetched when something is down (and quietly a few seconds after start, so it is there offline).
 */
export const Down = dynamic<Props>(
  () =>
    import("./DownCard").then(
      (m) => m.DownCard,
      () => Plain,
    ),
  { ssr: false },
);
