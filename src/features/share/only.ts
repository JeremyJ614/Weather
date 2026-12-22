import { ChartLine, Globe, Map, Satellite, Table2 } from "lucide-react";

/** What a share's plain download is, next to its designed card (owner, 2026-12-22, W18). */
export const ONLY = {
  map: { name: "Map only", what: "the map", Icon: Map },
  globe: { name: "Globe only", what: "the globe", Icon: Globe },
  chart: { name: "Chart only", what: "the chart", Icon: ChartLine },
  data: { name: "Data only", what: "the data", Icon: Table2 },
  satellite: { name: "Image only", what: "the image", Icon: Satellite },
} as const;
export type Only = keyof typeof ONLY;

/** True when this page is older than the live app: its code files are gone until it reloads. */
export const outdated = (e: unknown) =>
  /chunk|dynamically imported|module script/i.test(
    String((e as Error | null)?.message ?? e),
  );
export const OUTDATED =
  "The app was updated while this page was open. Reload the page, then try again.";

/** Hands a finished file to the phone's share menu; says what to do when it doesn't open. */
export async function shareFile(f: File, more: ShareData = {}) {
  if (!navigator.canShare?.({ files: [f] })) {
    saveFile(f);
    return "This browser can't share files, so it was saved instead.";
  }
  try {
    await navigator.share({ files: [f], ...more });
    return "";
  } catch (e) {
    // Closing the share menu is not a problem.
    if ((e as Error).name === "AbortError") return "";
    return "The share menu didn't open. Tap Save, then share it from your photos or files.";
  }
}

export function saveFile(f: File) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(f);
  a.download = f.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 20_000);
}
