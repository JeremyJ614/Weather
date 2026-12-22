let started: Promise<unknown> | null = null;

/** One worker on a phone (each one costs memory), from our own copy of the script. */
export function setUp(ml: typeof import("maplibre-gl")) {
  if (window.matchMedia("(max-width: 639px)").matches) ml.setWorkerCount(1);
  ml.setWorkerUrl(`/vendor/maplibre/${ml.getVersion()}/maplibre-gl-worker.mjs`);
}

/**
 * The map library, the basemap code and the worker, all asked for at once while the page is
 * still fetching its data, instead of one after another once the map is on the page. The worker
 * is kept for the visit, so the next map (another tab, another page) starts without one.
 */
export function warmMap() {
  return (started ??= Promise.all([
    import("maplibre-gl"),
    import("./runtime"),
    import("maplibre-gl/dist/maplibre-gl.css"),
  ])
    .then(([ml]) => {
      setUp(ml);
      ml.prewarm();
    })
    .catch(() => {
      started = null;
    }));
}
