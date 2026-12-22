/** WCAG relative luminance of a #rrggbb color. */
export function luminance(hex: string): number {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new Error(`Not a #rrggbb color: ${hex}`);
  const n = parseInt(m[1], 16);
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two colors, 1 to 21. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Text color to place on a filled accent: whichever of ink or white reads better. */
export function onAccent(accent: string, ink = "#0b0a12", white = "#ffffff") {
  return contrast(accent, ink) >= contrast(accent, white) ? ink : white;
}

/** A color that reads on the dark panels: dark ones (a maroon flood warning) are mixed toward white until they do. */
export function lift(hex: string, min = 0.3) {
  const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(hex.trim());
  if (!m) return hex;
  const c = [m[1], m[2], m[3]].map((x) => parseInt(x, 16));
  const lum = (v: number[]) =>
    (0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]) / 255;
  let k = 0;
  while (k < 1 && lum(c.map((v) => v + (255 - v) * k)) < min) k += 0.05;
  return `#${c
    .map((v) =>
      Math.round(v + (255 - v) * k)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}
