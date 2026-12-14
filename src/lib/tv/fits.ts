/**
 * Where a TV link or embed is going (Fix list #44, 3rd round, item 1B). `/tv?fit=<id>` holds the
 * picture at exactly that shape, centered with dark bars around it, so a post, a screen recording
 * or a live stream crops nothing: titles, widgets and both tickers stay inside the frame.
 */
export const FITS = [
  {
    id: "facebook",
    label: "Facebook feed",
    hint: "4:5, the tallest a Facebook or Instagram post shows without cropping",
    ar: 4 / 5,
    w: 1080,
    h: 1350,
  },
  {
    id: "link",
    label: "Link card",
    hint: "1.91:1, the shape Facebook, X and texts show a shared link",
    ar: 1.91,
    w: 1200,
    h: 628,
  },
  {
    id: "square",
    label: "Square post",
    hint: "1:1, Instagram, Facebook and most chat apps",
    ar: 1,
    w: 1080,
    h: 1080,
  },
  {
    id: "story",
    label: "Stories and Reels",
    hint: "9:16, Facebook and Instagram Stories, Reels, TikTok, Shorts",
    ar: 9 / 16,
    w: 1080,
    h: 1920,
  },
  {
    id: "wide",
    label: "Websites and live video",
    hint: "16:9, web pages, YouTube, Facebook Live and TVs",
    ar: 16 / 9,
    w: 1920,
    h: 1080,
  },
] as const;
export type FitId = (typeof FITS)[number]["id"];
export const fitOf = (v: string | null | undefined) =>
  FITS.find((f) => f.id === v) ?? null;
