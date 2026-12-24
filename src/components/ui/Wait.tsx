import s from "./Wait.module.css";

/** What is on the way, so its place looks like it before it arrives. */
export type Shape =
  | "plate"
  | "map"
  | "globe"
  | "list"
  | "tiles"
  | "chart"
  | "text"
  | "tabs"
  | "hero";

/** Each shape's own height when the caller doesn't know better. */
const TALL: Record<Shape, number> = {
  plate: 320,
  map: 380,
  globe: 420,
  list: 332,
  tiles: 184,
  chart: 260,
  text: 132,
  tabs: 46,
  hero: 128,
};
/** How many bones a shape has; a map, a globe and a chart are painted by the styles alone. */
const bones = (as: Shape, h: number) => {
  if (as === "list") return Math.max(1, Math.round((h + 8) / 68));
  if (as === "tiles") return Math.max(1, Math.round((h + 8) / 96)) * 2;
  if (as === "text") return Math.max(2, Math.round(h / 24));
  return as === "hero" ? 4 : as === "plate" ? 0 : as === "tabs" ? 3 : 1;
};

/**
 * Holds a part's place while its code or data is on the way (upgrades 8.1 and 8.3, owner's picks
 * zzw4:10 and zzw5:13): the shape of what is coming, at its height, so nothing jumps when it lands.
 * One soft light crosses the whole piece; it is a single moving layer, and it rests off screen.
 */
export function Wait({
  as = "plate",
  h,
  say,
  label,
}: {
  as?: Shape;
  /** The height of what is coming, in px. */
  h?: number;
  /** Words worth reading while it loads ("The first look of the day can take a minute"). */
  say?: string;
  label?: string;
}) {
  const tall = h ?? TALL[as];
  return (
    <div
      className={`${s.wait} ${s[as]}`}
      style={{ height: tall }}
      role="status"
      aria-label={label ?? say ?? "Loading"}
    >
      {Array.from({ length: bones(as, tall) }, (_, i) => (
        <i key={i} />
      ))}
      {say && <span className={s.say}>{say}</span>}
    </div>
  );
}

/**
 * A page's first moment, for its loading.tsx: its header, then its parts in order. All of it is
 * drawn on the server, so it costs a page no code.
 */
export function PageWait({
  parts,
  className,
}: {
  parts: Shape[];
  className: string;
}) {
  return (
    <main className={className} aria-busy="true">
      <Wait as="hero" label="Loading the page" />
      <div className={s.parts}>
        {parts.map((p, i) => (
          <Wait key={i} as={p} />
        ))}
      </div>
    </main>
  );
}
