import { MAP_H, MAP_W } from "@/lib/map/usAlbers";

// Reading a map's live drawing. Loaded when a picture or a basemap needs it, not with the page.

const PROPS = [
  "fill",
  "fill-opacity",
  "stroke",
  "stroke-width",
  "stroke-opacity",
  "stroke-dasharray",
  "stroke-linejoin",
  "stroke-linecap",
  "opacity",
  "display",
  "visibility",
  "font-family",
  "font-size",
  "font-weight",
  "letter-spacing",
  "text-anchor",
  "paint-order",
  "filter",
  "mix-blend-mode",
  "image-rendering",
];

/**
 * A picture or reading taken mid-animation keeps that frame (W2: chase pins read at opacity 0 on
 * first load, so only faint rings showed until something redrew). Entrance animations jump to
 * their end; looping ones are read at their resting style. Returns what restarts the loops.
 */
export function settle(svg: SVGSVGElement) {
  const looping: Animation[] = [];
  for (const a of svg.getAnimations?.({ subtree: true }) ?? []) {
    try {
      a.finish();
    } catch {
      looping.push(a);
      a.cancel();
    }
  }
  return () => looping.forEach((a) => a.play());
}

/**
 * The live SVG as a decoded picture, 975×610. `prune` trims the copy (after the live
 * presentation was copied onto it), so the data layer can be taken alone.
 */
export async function svgImage(
  svg: SVGSVGElement,
  prune?: (clone: SVGSVGElement) => void,
) {
  const css = getComputedStyle(document.documentElement);
  const restart = settle(svg);
  // CSS-module classes do not travel with a standalone SVG, so copy each
  // element's computed presentation onto the clone (else land paints black
  // and the data layer vanishes).
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const live = [svg, ...svg.querySelectorAll("*")];
  const copy = [clone, ...clone.querySelectorAll("*")];
  live.forEach((el, i) => {
    const cs = getComputedStyle(el);
    const out = copy[i] as SVGElement;
    out.removeAttribute("class");
    out.setAttribute(
      "style",
      PROPS.map((p) => `${p}:${cs.getPropertyValue(p)}`).join(";"),
    );
  });
  restart();
  prune?.(clone);
  clone.setAttribute("width", String(MAP_W));
  clone.setAttribute("height", String(MAP_H));
  let xml = new XMLSerializer().serializeToString(clone);
  xml = xml.replace(
    /var\(--([a-z0-9-]+)\)/gi,
    (_, v) => css.getPropertyValue(`--${v}`).trim() || "#888",
  );
  // Inline any raster so the export carries it.
  const hrefs = [
    ...new Set(
      [...xml.matchAll(/href="((?:\/|https?:|blob:)[^"]+)"/g)].map((m) => m[1]),
    ),
  ];
  for (const h of hrefs) {
    const blob = await fetch(h.replace(/&amp;/g, "&"))
      .then((r) => (r.ok ? r.blob() : null))
      .catch(() => null);
    if (!blob) continue;
    const data = await new Promise<string>((ok) => {
      const fr = new FileReader();
      fr.onload = () => ok(String(fr.result));
      fr.readAsDataURL(blob);
    });
    xml = xml.split(h).join(data);
  }
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
  await img.decode();
  return img;
}
