type Loop = {
  on: (e: "movestart" | "moveend", f: () => void) => unknown;
  off: (e: "movestart" | "moveend", f: () => void) => unknown;
  isMoving: () => boolean;
  getLayer: (id: string) => unknown;
  setLayoutProperty: (id: string, k: "visibility", v: string) => unknown;
};

/**
 * A loop's hidden frames rest while a finger moves the map (upgrade 5.1): only the frame on
 * screen loads and draws, so panning costs one picture and not eleven. The rest catch up from the
 * map's own memory once it settles. Don't step the loop while `isMoving()`.
 */
export function restWhileMoving(
  map: unknown,
  ids: string[],
  shown: () => string,
) {
  const m = map as Loop;
  let resting = false;
  const set = (v: "none" | "visible") => {
    const keep = shown();
    for (const id of ids)
      if ((v === "visible" || id !== keep) && m.getLayer(id))
        m.setLayoutProperty(id, "visibility", v);
  };
  const start = () => {
    if (resting) return;
    resting = true;
    set("none");
  };
  const end = () => {
    if (!resting || m.isMoving()) return;
    resting = false;
    set("visible");
  };
  m.on("movestart", start);
  m.on("moveend", end);
  return () => {
    m.off("movestart", start);
    m.off("moveend", end);
    if (resting) set("visible");
  };
}
