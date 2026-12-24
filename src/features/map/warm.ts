let started: Promise<unknown> | null = null;

/** One worker on a phone (each one costs memory), from our own copy of the script. */
export function setUp(ml: typeof import("maplibre-gl")) {
  if (window.matchMedia("(max-width: 639px)").matches) ml.setWorkerCount(1);
  ml.setWorkerUrl(`/vendor/maplibre/${ml.getVersion()}/maplibre-gl-worker.mjs`);
}

/** The most dots a map draws per point of screen: past 2 the eye sees no more, only the battery. */
const DOTS = 2;
/** For MapLibre: the cap on a 3x or 4x phone; elsewhere it follows the screen by itself. */
export const mapDots = () =>
  window.devicePixelRatio > DOTS ? DOTS : undefined;
/** For Mapbox, which only asks the browser: the browser answers 2 at most from then on. */
export function capDots() {
  if (!(window.devicePixelRatio > DOTS)) return;
  const own =
    Object.getOwnPropertyDescriptor(window, "devicePixelRatio") ??
    Object.getOwnPropertyDescriptor(Window.prototype, "devicePixelRatio");
  if (!own?.get || !own.configurable) return;
  Object.defineProperty(window, "devicePixelRatio", {
    ...own,
    get: () => Math.min(DOTS, own.get!.call(window) as number),
  });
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
