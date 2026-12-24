/**
 * How big the site's text is (upgrade 8.3): Settings → Text size. Kept on the device, since a phone
 * and a computer on one account are read from different distances. The sizes themselves live in
 * globals.css as `--ts`; scripts/css/text-size.mjs puts that dial on every font size.
 */
export type TextSize = "std" | "lg" | "xl";
export const TEXT_KEY = "sswx-text";

export function readText(): TextSize {
  try {
    const v = localStorage.getItem(TEXT_KEY);
    return v === "lg" || v === "xl" ? v : "std";
  } catch {
    return "std";
  }
}

/** Saves the choice and shows it at once. */
export function chooseText(size: TextSize) {
  const d = document.documentElement;
  if (size === "std") delete d.dataset.text;
  else d.dataset.text = size;
  try {
    if (size === "std") localStorage.removeItem(TEXT_KEY);
    else localStorage.setItem(TEXT_KEY, size);
  } catch {}
}

/** Runs in the head, so a page never draws small first and then jumps. */
export const textBootScript = `(function(){try{var t=localStorage.getItem("${TEXT_KEY}");if(t==="lg"||t==="xl")document.documentElement.dataset.text=t}catch(_){}})();`;
