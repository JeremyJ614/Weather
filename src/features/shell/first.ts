/**
 * What each of the busiest pages asks for first, exactly as the page asks for it. Pressing a link
 * to one starts this along with the page's code (press.ts). All of it is public and kept at the
 * edge, so asking a moment early costs nothing.
 */
export const DATA: Record<string, string[]> = {
  "/warnings-reports": ["/api/warnings", "/api/warnings/map"],
  "/flooding-outlook": ["/api/warnings", "/api/warnings/map?only=flood"],
  "/storm-systems": ["/api/storm-systems"],
  "/mesoscale-discussions": ["/api/spc/md"],
  "/sswxcon": ["/api/sswxcon"],
  "/earth-watch": ["/api/earth-watch"],
  "/aurora-center": ["/api/aurora/now"],
};
