"use client";

/**
 * Dark Spots (W5-26): the darkest, clearest places near you tonight. NASA's VIIRS
 * Black Marble night lights (sampled in the browser from GIBS tiles) give the light
 * pollution; Open-Meteo's cloud, haze and humidity give tonight's sky score at the same
 * points. Straight line distance only (the owner's call: no drive time service).
 */
import { useEffect, useRef, useState } from "react";
import { Navigation } from "lucide-react";
import { nights, scoreHours, type Hourly, VARS } from "@/lib/sky/gridCore";
import { bestPair } from "@/lib/sky/score";
import s from "./Stars.module.css";

const TILE = (z: number, x: number, y: number) =>
  `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/${z}/${y}/${x}.png`;
const Z = 8;
const R_KM = 80;
const N = 7;

const mx = (lon: number) => ((lon + 180) / 360) * 256 * 2 ** Z;
const my = (lat: number) => {
  const r = (lat * Math.PI) / 180;
  return (
    ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 256 * 2 ** Z
  );
};

/** Light at night → a plain darkness class and a 0..1 factor for the score. */
export function darkness(lum: number) {
  const f = Math.max(0.05, Math.min(1, 1 - (lum - 14) / 170));
  const label =
    lum < 18
      ? "Very dark sky"
      : lum < 40
        ? "Dark rural sky"
        : lum < 80
          ? "Rural edge glow"
          : lum < 140
            ? "Suburban glow"
            : "City lights";
  return { f, label };
}

const DIRS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
function bearing(lat1: number, lon1: number, lat2: number, lon2: number) {
  const r = Math.PI / 180;
  const y = Math.sin((lon2 - lon1) * r) * Math.cos(lat2 * r);
  const x =
    Math.cos(lat1 * r) * Math.sin(lat2 * r) -
    Math.sin(lat1 * r) * Math.cos(lat2 * r) * Math.cos((lon2 - lon1) * r);
  const deg = (Math.atan2(y, x) / r + 360) % 360;
  return DIRS[Math.round(deg / 45) % 8]!;
}
const miles = (lat1: number, lon1: number, lat2: number, lon2: number) => {
  const r = Math.PI / 180;
  const a =
    Math.sin(((lat2 - lat1) * r) / 2) ** 2 +
    Math.cos(lat1 * r) *
      Math.cos(lat2 * r) *
      Math.sin(((lon2 - lon1) * r) / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.sqrt(a));
};

type Spot = {
  lat: number;
  lon: number;
  sky: number;
  lum: number;
  score: number;
  x: number;
  y: number;
};

export function DarkSpots({
  place,
}: {
  place: { lat: number; lon: number; label: string };
}) {
  const cv = useRef<HTMLCanvasElement>(null);
  const [res, setRes] = useState<{
    key: string;
    spots?: Spot[];
    here?: Spot;
    error?: string;
  } | null>(null);
  const key = `${place.lat.toFixed(3)},${place.lon.toFixed(3)}`;

  useEffect(() => {
    let live = true;
    const dLat = R_KM / 111;
    const dLon = R_KM / (111 * Math.cos((place.lat * Math.PI) / 180));
    const pts = Array.from({ length: N * N }, (_, k) => ({
      lat: place.lat + dLat * (1 - (2 * Math.floor(k / N)) / (N - 1)),
      lon: place.lon + dLon * (-1 + (2 * (k % N)) / (N - 1)),
    }));
    // The night lights for the whole box, stitched from the tiles it touches.
    const x0 = mx(place.lon - dLon * 1.08);
    const x1 = mx(place.lon + dLon * 1.08);
    const y0 = my(place.lat + dLat * 1.08);
    const y1 = my(place.lat - dLat * 1.08);
    const tx0 = Math.floor(x0 / 256);
    const ty0 = Math.floor(y0 / 256);
    const tx1 = Math.floor(x1 / 256);
    const ty1 = Math.floor(y1 / 256);
    const lights = new Promise<CanvasRenderingContext2D>((ok, bad) => {
      const c = document.createElement("canvas");
      c.width = (tx1 - tx0 + 1) * 256;
      c.height = (ty1 - ty0 + 1) * 256;
      const g = c.getContext("2d", { willReadFrequently: true })!;
      const jobs: Promise<void>[] = [];
      for (let tx = tx0; tx <= tx1; tx++)
        for (let ty = ty0; ty <= ty1; ty++)
          jobs.push(
            new Promise((done, fail) => {
              const im = new Image();
              im.crossOrigin = "anonymous";
              im.onload = () => {
                g.drawImage(im, (tx - tx0) * 256, (ty - ty0) * 256);
                done();
              };
              im.onerror = () => fail(new Error("tile"));
              im.src = TILE(Z, tx, ty);
            }),
          );
      Promise.all(jobs).then(() => ok(g), bad);
    });
    const sky = fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${pts.map((p) => p.lat.toFixed(3)).join(",")}&longitude=${pts.map((p) => p.lon.toFixed(3)).join(",")}&hourly=${VARS.join(",")}&forecast_days=2&timezone=GMT`,
    ).then((r) => (r.ok ? r.json() : Promise.reject(new Error("sky"))));

    Promise.all([lights, sky])
      .then(([g, raw]) => {
        if (!live) return;
        const list = (Array.isArray(raw) ? raw : [raw]) as {
          hourly: Hourly;
          elevation?: number;
        }[];
        const from = Math.floor(Date.now() / 3600_000) * 3600_000;
        const lum = (lat: number, lon: number) => {
          const px = Math.round(mx(lon) - tx0 * 256);
          const py = Math.round(my(lat) - ty0 * 256);
          const d = g.getImageData(px - 2, py - 2, 5, 5).data;
          let t = 0;
          for (let i = 0; i < d.length; i += 4)
            t += 0.2126 * d[i]! + 0.7152 * d[i + 1]! + 0.0722 * d[i + 2]!;
          return t / 25;
        };
        const spots: Spot[] = pts.flatMap((p, k) => {
          const h = list[k];
          // Open water reads as dark too; a spot has to be somewhere you can stand.
          if (!h || (h.elevation ?? 1) <= 0) return [];
          const hours = scoreHours(h.hourly, p.lat, p.lon, from).slice(0, 40);
          const { list: nts, dark } = nights(hours, p.lat, p.lon);
          const best = nts[0] ? bestPair(nts[0], dark) : null;
          const L = lum(p.lat, p.lon);
          const skyScore = best?.score ?? 0;
          return [
            {
              ...p,
              sky: skyScore,
              lum: L,
              score: Math.round(skyScore * darkness(L).f),
              x: (mx(p.lon) - x0) / (x1 - x0),
              y: (my(p.lat) - y0) / (y1 - y0),
            },
          ];
        });
        const here = spots[Math.floor((N * N) / 2)];
        const top = [...spots]
          .sort((a, b) => b.score - a.score)
          .filter((s0, i, arr) =>
            // Keep the three apart: no two picks within 25 km of each other.
            arr
              .slice(0, i)
              .every((o) => miles(o.lat, o.lon, s0.lat, s0.lon) > 15),
          )
          .slice(0, 3);
        // Paint the box: the night lights, tinted by tonight's score.
        const c = cv.current;
        if (c) {
          const W = (c.width = 640);
          const H = (c.height = Math.round((640 * (y1 - y0)) / (x1 - x0)));
          const ctx = c.getContext("2d")!;
          ctx.drawImage(
            g.canvas,
            x0 - tx0 * 256,
            y0 - ty0 * 256,
            x1 - x0,
            y1 - y0,
            0,
            0,
            W,
            H,
          );
          ctx.globalCompositeOperation = "screen";
          // Tinted with the theme's own glow color, so a theme swap carries through.
          const glow =
            getComputedStyle(c).getPropertyValue("--lit").trim() || "white";
          for (const sp of spots) {
            const grd = ctx.createRadialGradient(
              sp.x * W,
              sp.y * H,
              0,
              sp.x * W,
              sp.y * H,
              W / N,
            );
            grd.addColorStop(0, glow);
            grd.addColorStop(1, "rgba(0,0,0,0)");
            ctx.globalAlpha = 0.2 * (sp.score / 100);
            ctx.fillStyle = grd;
            ctx.fillRect(0, 0, W, H);
          }
          ctx.globalAlpha = 1;
          ctx.globalCompositeOperation = "source-over";
        }
        setRes({ key, spots: top, here });
      })
      .catch(
        () =>
          live &&
          setRes({
            key,
            error:
              "The night lights or the sky forecast aren't answering. Try again soon.",
          }),
      );
    return () => {
      live = false;
    };
  }, [key, place.lat, place.lon]);

  const cur = res?.key === key ? res : null;
  return (
    <div className="grid gap-3">
      <div className={s.darkMap}>
        <canvas
          ref={cv}
          aria-label="Night lights around you, tinted by tonight's sky"
        />
        {cur?.spots?.map((p, i) => (
          <span
            key={i}
            className={s.darkPin}
            style={{
              left: `${p.x * 100}%`,
              top: `${p.y * 100}%`,
              ["--d" as string]: i,
            }}
          >
            {i + 1}
          </span>
        ))}
        {cur && (
          <span
            className={s.darkHere}
            style={{ left: "50%", top: "50%" }}
            aria-hidden
          />
        )}
        {!cur && <p className={s.darkLoading}>Reading the night lights…</p>}
      </div>
      {cur?.error && <p className={s.muted}>{cur.error}</p>}
      {cur?.here && (
        <p className={s.muted}>
          {place.label}: {darkness(cur.here.lum).label.toLowerCase()}, sky score{" "}
          {cur.here.sky} tonight.
        </p>
      )}
      <ol className={s.darkList}>
        {cur?.spots?.map((p, i) => {
          const d = darkness(p.lum);
          const mi = miles(place.lat, place.lon, p.lat, p.lon);
          return (
            <li key={i} style={{ ["--d" as string]: i }}>
              <b className={s.darkRank}>{i + 1}</b>
              <div>
                <p className={s.darkHead}>
                  {mi < 3
                    ? "Right where you are"
                    : `${Math.round(mi)} miles ${bearing(place.lat, place.lon, p.lat, p.lon)}`}
                  <em>{p.score}</em>
                </p>
                <p>
                  {d.label} · sky {p.sky} tonight
                </p>
              </div>
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${p.lat.toFixed(4)},${p.lon.toFixed(4)}`}
                target="_blank"
                rel="noreferrer"
                aria-label={`Open spot ${i + 1} in maps`}
              >
                <Navigation aria-hidden />
              </a>
            </li>
          );
        })}
      </ol>
      <p className={s.foot}>
        Light pollution from NASA VIIRS Black Marble night lights;
        tonight&apos;s sky from Open-Meteo (clouds, haze, humidity) with the
        moon. Straight line distance within about 50 miles: check the spot is
        somewhere you are allowed to be.
      </p>
    </div>
  );
}
