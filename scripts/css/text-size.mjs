/**
 * Every text size on the site goes through two dials (upgrade 8.3, owner's pick zzw4:11):
 *   --tmin  the smallest text allowed (11px; drawings inside an <svg> are left as drawn)
 *   --ts    the member's own size from Settings → Text size (1, 1.12 or 1.25)
 * Styles keep saying `font-size: 12px`; this adds the dials while the CSS is built, so new pages
 * follow without anyone remembering to. Headings over 24px are big enough and stay as they are,
 * and so does everything drawn for video (features/tv, chasefilm, targetfilm).
 */
const SKIP = /features[\\/](tv|chasefilm|targetfilm)[\\/]|node_modules/;
const FLOOR = 11;
const TALL = 24;

const px = (n, unit) => (unit === "rem" ? n * 16 : n);

/** One size with its dials, or null to leave it alone. */
export function dial(size) {
  const v = size.trim();
  const m = /^(\d*\.?\d+)(px|rem)$/.exec(v);
  if (m) {
    const n = px(Number(m[1]), m[2]);
    if (!n || n > TALL) return null;
    return n < FLOOR
      ? `calc(max(${v}, var(--tmin, 0px)) * var(--ts, 1))`
      : `calc(${v} * var(--ts, 1))`;
  }
  // Named sizes: Tailwind's --text-xs … --text-xl and the site's own --t-xs, --t-sm, --t-md.
  if (/^var\(--(text-(xs|sm|base|lg|xl)|t-(xs|sm|md))\)$/.test(v))
    return `calc(${v} * var(--ts, 1))`;
  return null;
}

export default function textSize() {
  return {
    postcssPlugin: "sswx-text-size",
    OnceExit(root) {
      const from = root.source?.input?.file ?? "";
      if (SKIP.test(from)) return;
      root.walkDecls(/^font(-size)?$/, (d) => {
        if (d.prop === "font-size") {
          const to = dial(d.value);
          if (to) d.value = to;
          return;
        }
        // The short form: `font: 700 12px/1.2 var(--font-mono)`.
        d.value = d.value.replace(
          /(^|\s)(\d*\.?\d+(?:px|rem))(?=[\s/])/,
          (all, before, size) => {
            const to = dial(size);
            return to ? before + to : all;
          },
        );
      });
    },
  };
}
textSize.postcss = true;
