import { toGeoJson, type GeoIn } from "./geoWork";

/** Turns a page's tracks and warnings into map geometry off the main thread (see `geoFeed.ts`). */
self.onmessage = (e: MessageEvent<{ id: number; geo: GeoIn }>) => {
  const { id, geo } = e.data;
  try {
    self.postMessage({ id, out: toGeoJson(geo) });
  } catch (err) {
    self.postMessage({
      id,
      error: err instanceof Error ? err.message : String(err),
    });
  }
};
