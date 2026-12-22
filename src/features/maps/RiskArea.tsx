/** The look of a risk area, shared by the SPC maps and the color editor's previews. */

/** Stroke widths follow the flat map's zoom; a real basemap draws them at one size (`--zs` 1). */
const px = (n: number) => `calc(${n}px * var(--zs, 1))`;

/**
 * A stronger shade of an area's color for its outline: a light color deepens and a dark one
 * brightens, so the edge stands out from both the fill and the map.
 */
export function edgeOf(hex: string) {
  const n = parseInt(hex.replace("#", "").padEnd(6, "0").slice(0, 6), 16) || 0;
  const c = [n >> 16, (n >> 8) & 255, n & 255];
  const max = Math.max(...c);
  const min = Math.min(...c);
  const out =
    (max + min) / 510 < 0.6
      ? c.map((v) => v + (255 - v) * 0.34)
      : // Away from its own gray first, so a pastel's edge is richer and not just darker.
        c.map((v) => ((max + min) / 2 + (v - (max + min) / 2) * 1.4) * 0.76);
  return `rgb(${out.map((v) => Math.round(Math.max(0, Math.min(255, v)))).join(", ")})`;
}

/**
 * One risk area in the color it was given (W7: a thin wash and a whitened edge hid every color
 * the owner picked): a soft glow, a solid fill the borders show through, and a strong edge.
 * General thunder is a paler fill inside a dashed line.
 */
export function RiskArea({
  d,
  c,
  sig,
  dashed,
}: {
  d: string;
  c: string;
  sig?: boolean;
  dashed?: boolean;
}) {
  const edge = edgeOf(c);
  return (
    <g>
      {!dashed && (
        <path
          d={d}
          data-glow=""
          fill="none"
          stroke={edge}
          strokeOpacity={0.32}
          strokeLinejoin="round"
          style={{ strokeWidth: px(9) }}
        />
      )}
      <path
        d={d}
        fill={c}
        fillOpacity={dashed ? 0.42 : 0.8}
        stroke={edge}
        strokeDasharray={dashed ? "6 5" : undefined}
        strokeLinejoin="round"
        style={{ strokeWidth: px(dashed ? 2.2 : 4.6) }}
      />
      {sig && <path d={d} fill="url(#spc-hatch)" />}
    </g>
  );
}

/** The hatching of significant areas; one per map that draws them. */
export const SigHatch = () => (
  <defs>
    <pattern
      id="spc-hatch"
      width="7"
      height="7"
      patternUnits="userSpaceOnUse"
      patternTransform="rotate(45)"
    >
      <line
        x1="0"
        y1="0"
        x2="0"
        y2="7"
        stroke="#000"
        strokeOpacity="0.55"
        strokeWidth="2.4"
      />
    </pattern>
  </defs>
);
