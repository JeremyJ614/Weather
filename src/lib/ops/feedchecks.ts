import "server-only";
import { MODELS, probe, recentCycles, type ModelId } from "@/lib/models/render";
import { cycleStart } from "@/lib/models/cycles";
import type { Check } from "./feedwatch";

/**
 * The radar and model feeds, checked from our own server (the network the site's routes use):
 * each model's newest run and whether its first file can really be read, IEM's radar tile,
 * SSEC RealEarth's frame list and NOAA's own mosaic image. One verdict each, for the admin
 * panel and the owner's alert (lib/ops/feedwatch.ts).
 */
const UA = { "User-Agent": "StormSync Weather (https://weather.sswx.space)" };

async function timed(
  id: string,
  label: string,
  run: () => Promise<string>,
  group?: string,
): Promise<Check> {
  const t0 = Date.now();
  try {
    const detail = await run();
    return { id, label, ok: true, ms: Date.now() - t0, detail, group };
  } catch (e) {
    return {
      id,
      label,
      ok: false,
      ms: Date.now() - t0,
      detail: e instanceof Error ? e.message.slice(0, 160) : "failed",
      group,
    };
  }
}

/** Longest a model's newest run may be, from its start, before it counts as late. */
const MAX_AGE_H: Record<ModelId, number> = {
  hrrr: 5,
  gfs: 14,
  refs: 14,
  rrfs: 9,
  ecmwf: 17,
};

const model = (id: ModelId) =>
  timed(`model-${id}`, `${MODELS[id].label} runs`, async () => {
    const { cycles, status } = await recentCycles(id, 2);
    if (!cycles.length) throw new Error(`${MODELS[id].by} lists no run`);
    if (status !== "live")
      throw new Error(`run list is ${status}, not confirmed`);
    const newest = cycles[0];
    const ageH = (Date.now() - cycleStart(newest)) / 3600_000;
    if (ageH > MAX_AGE_H[id])
      throw new Error(
        `newest run ${newest.slice(8)}Z is ${ageH.toFixed(1)} h old`,
      );
    const m = MODELS[id];
    const first = m.url(newest.slice(0, 8), newest.slice(8), m.hours[0]);
    const r = await fetch(first, {
      headers: { ...UA, Range: "bytes=0-1023" },
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    if (!(r.status === 200 || r.status === 206))
      throw new Error(`first file answers ${r.status}`);
    await r.body?.cancel();
    return `${newest.slice(8)}Z run, ${ageH.toFixed(1)} h old`;
  });

async function image(url: string) {
  const r = await fetch(url, {
    headers: UA,
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) throw new Error(`answers ${r.status}`);
  if (!(r.headers.get("content-type") ?? "").startsWith("image/"))
    throw new Error("answers, but not with a picture");
  await r.body?.cancel();
}

/** Two sources for one national radar mosaic: the owner hears only when both are down (W3). */
const MOSAIC = "us-radar-mosaic";

export async function runFeedChecks(): Promise<Check[]> {
  return Promise.all([
    model("hrrr"),
    model("gfs"),
    model("refs"),
    model("rrfs"),
    model("ecmwf"),
    timed(
      "radar-iem",
      "Radar tiles (IEM)",
      async () => {
        await image(
          "https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/nexrad-n0q-900913/4/3/6.png",
        );
        return "tile served";
      },
      MOSAIC,
    ),
    timed(
      "radar-realearth",
      "MRMS and satellite (SSEC RealEarth)",
      async () => {
        const r = await fetch(
          "https://realearth.ssec.wisc.edu/api/times?products=NOAA-MRMS-MergedReflectivityQCComposite",
          {
            headers: UA,
            cache: "no-store",
            signal: AbortSignal.timeout(10000),
          },
        );
        if (!r.ok) throw new Error(`answers ${r.status}`);
        const t =
          ((await r.json()) as Record<string, string[]>)[
            "NOAA-MRMS-MergedReflectivityQCComposite"
          ] ?? [];
        if (!t.length) throw new Error("no frames listed");
        const last = t[t.length - 1];
        const ageMin =
          (Date.now() -
            Date.UTC(
              +last.slice(0, 4),
              +last.slice(4, 6) - 1,
              +last.slice(6, 8),
              +last.slice(9, 11),
              +last.slice(11, 13),
            )) /
          60000;
        if (ageMin > 40)
          throw new Error(`newest frame is ${Math.round(ageMin)} min old`);
        return `${t.length} frames, newest ${Math.round(ageMin)} min old`;
      },
    ),
    timed(
      "radar-noaa",
      "Radar image (NOAA, the backup)",
      async () => {
        await image(
          "https://opengeo.ncep.noaa.gov/geoserver/conus/conus_bref_qcd/ows?service=WMS&version=1.3.0&request=GetMap&layers=conus_bref_qcd&styles=&format=image/png&transparent=true&crs=EPSG:3857&width=256&height=256&bbox=-11271098,4383204,-10018754,5635549",
        );
        return "image served";
      },
      MOSAIC,
    ),
    timed("models-aws", "NOAA open data on AWS", async () => {
      const ok = await probe(
        "https://noaa-hrrr-bdp-pds.s3.amazonaws.com/hrrr.20240101/conus/hrrr.t00z.wrfsfcf00.grib2",
      );
      if (ok === "unknown") throw new Error("AWS did not answer");
      return "answering";
    }),
  ]);
}
