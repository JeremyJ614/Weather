type Drawn = { triggerRepaint: () => void };

/**
 * While a file is made, the map is drawn once for each of its frames, after the page has moved
 * everything. A redraw asked for before that waits (`step` to `open`), and another one of a moment
 * that is kept already (labels still fading, a loop that runs on) is left out until the next frame.
 * Only tiles that came in after it are worth one more, once they are all there (`settled`). Without
 * this a heavy 3D map was drawn twice for every frame, and the turning Earth once for every tile.
 */
export function drawOnce(
  map: Drawn,
  /** Pictures of the map kept so far, and whether tiles came in after the last one. */
  seen: () => { kept: number; news: boolean },
) {
  // Both map libraries draw in `_render`, called by the animation frame they ask for.
  const m = map as Drawn & { _render?: (...a: unknown[]) => unknown };
  const render = m._render;
  let stepping = false;
  let loading = false;
  let from = -1; // pictures kept when this frame's turn began
  let owed = false;
  if (typeof render === "function")
    m._render = (...a) => {
      const s = seen();
      if (stepping || (from >= 0 && s.kept !== from && (loading || !s.news))) {
        owed = true;
        return m;
      }
      return render.apply(m, a);
    };
  const pay = () => {
    if (!owed) return;
    owed = false;
    m.triggerRepaint();
  };
  return {
    /** The page's clock is about to move: nothing is drawn until `open`. */
    step: () => {
      stepping = true;
    },
    /** Everything stands where this frame has it: one drawing. */
    open: () => {
      stepping = false;
      loading = true;
      from = seen().kept;
      pay();
    },
    /** The tiles that drawing asked for are in, or late: one more drawing if any came. */
    settled: () => {
      loading = false;
      pay();
    },
    /** The file is done: the map draws whenever it likes again. */
    end: () => {
      if (typeof render === "function") m._render = render;
      pay();
    },
  };
}
