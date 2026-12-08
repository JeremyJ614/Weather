export type Kind = "image" | "gif" | "video";

/**
 * Pixel density a file is made at, against the page's own size. Pictures are read once, so they
 * get the full 2x. A clip is recorded live, so every frame has to be cheap or it plays like a
 * slideshow: the map is rendered at the file's size (not a phone's 2.7x screen density) and a
 * GIF stays small (long side 640, or 960 at Highest).
 */
export function fileScale(
  kind: Kind,
  max: boolean,
  page: { w: number; h: number },
) {
  if (kind === "image") return max ? 2 : 1;
  if (kind === "gif")
    return Math.min(2, (max ? 960 : 640) / Math.max(page.w, page.h));
  return max ? 1.33 : 1;
}
