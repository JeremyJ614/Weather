import { Fragment } from "react";
import { marks } from "@/lib/tv/settings";

/** Ticker text with its colored words (`[[color|words]]`), on its own so admin screens that
 * preview it don't pull in the TV engine. */
export function Rich({ text }: { text: string }) {
  return (
    <>
      {marks(text).map((r, i) =>
        r.c ? (
          <b key={i} style={{ color: r.c, textShadow: `0 0 12px ${r.c}66` }}>
            {r.t}
          </b>
        ) : (
          <Fragment key={i}>{r.t}</Fragment>
        ),
      )}
    </>
  );
}
