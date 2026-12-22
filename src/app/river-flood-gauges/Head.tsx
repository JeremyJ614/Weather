import type { Flow } from "@/lib/rivers/data";
import { limits, waterline } from "@/lib/rivers/read";
import { Tank } from "./Tank";
import { levelOf, placeOf, type Paint } from "./words";
import s from "./Rivers.module.css";

/** A gauge's name plate: its glass, river, place and level. */
export function Head({
  g,
  c,
  rank,
  sub,
}: {
  g: Flow;
  c: Paint;
  rank?: number;
  sub?: string;
}) {
  return (
    <header className={s.plate} style={{ ["--c" as string]: c(g.level) }}>
      {rank && <i className={s.rank}>{rank}</i>}
      <Tank
        small
        h={g.stage == null || !limits(g).length ? 0.12 : waterline(g, g.stage)}
      />
      <span>
        <b>{g.river || g.name}</b>
        <small>
          {[sub ?? placeOf(g), g.tide ? "tide gauge" : ""]
            .filter(Boolean)
            .join(" · ")}
        </small>
      </span>
      <em>{levelOf(g)}</em>
    </header>
  );
}
