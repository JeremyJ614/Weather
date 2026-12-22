import { readMapConfig } from "@/features/map/config";

/** Feeds that answer with the owner's colors already in them, and are held at the edge. */
export const COLOR_FEEDS =
  /^\/api\/(history\/first|spc\/(?:outlook|probability)|winter\/(?:odds|verify)|tropical\/preview|hazards\/map|fire\/map|flood\/map|models\/(?:map|run)|maps\/(?:geo|layer)|tv\/(?:spc|tropical|layer|colors|people)|verify\/severe|outages)(?:\?|$)/;

/**
 * Such a feed's address with the saved colors' fingerprint on it, so a color saved in Map & data
 * colors is a new address and shows on the very next load, where the held copy kept the old
 * colors for up to 40 minutes on the SPC page and half a day on the drought map (bug 463).
 * Model maps have a fingerprint of their own: they are the one costly picture to draw again.
 */
export function inColors(url: string) {
  const feed = COLOR_FEEDS.exec(url)?.[1];
  if (!feed) return url;
  const { cv, mv } = readMapConfig();
  const v = feed.startsWith("models/") ? mv : cv;
  return v ? `${url}${url.includes("?") ? "&" : "?"}cv=${v}` : url;
}
