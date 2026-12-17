"use client";

import { useEffect, useRef, useState } from "react";
import { pick, type Colors } from "@/lib/colors/pick";
import { SD_LEVELS } from "@/lib/models/showdown-core";
import { sdDef } from "@/lib/models/showdown-style";
import type { Showdown } from "@/lib/models/showdown";
import { useColors, useFeed, useScene } from "../core";
import type { AreaData } from "./video/area";
import s from "./Showdown.module.css";

const CORNER = ["Red corner", "Blue corner", "Gold corner"];
const hex = (h: string) =>
  [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

/** A number that counts up to its value once (text only). */
/**
 * Falling snow or rain on one canvas (fix list 2 #7): one layer instead of 36 blurred,
 * separately composited flakes, which dropped frames and left black tiles while the page
 * scrolled. It stops drawing whenever the scene is off screen or the tab is hidden.
 */
function Sky({ kind }: { kind: "snow" | "rain" }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    const g = cv?.getContext("2d");
    if (!cv || !g) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const snow = kind === "snow";
    let W = 0;
    let H = 0;
    const size = () => {
      const r = cv.getBoundingClientRect();
      const dpr = Math.min(1.5, devicePixelRatio || 1);
      W = cv.width = Math.max(1, Math.round(r.width * dpr));
      H = cv.height = Math.max(1, Math.round(r.height * dpr));
    };
    size();
    const N = snow ? 70 : 90;
    const ps = Array.from({ length: N }, (_, k) => ({
      x: ((k * 37.3) % 100) / 100,
      y: ((k * 53.1) % 100) / 100,
      z: 0.5 + ((k * 0.53) % 1),
    }));
    // A soft flake drawn once and stamped, so no per-frame blur.
    const flake = document.createElement("canvas");
    flake.width = flake.height = 32;
    const fg = flake.getContext("2d")!;
    const grad = fg.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, "rgba(255,255,255,0.95)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    fg.fillStyle = grad;
    fg.fillRect(0, 0, 32, 32);
    let raf = 0;
    let seen = true;
    let last = performance.now();
    const draw = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000);
      last = t;
      g.clearRect(0, 0, W, H);
      const u = Math.min(W, H) / 1080;
      if (!snow) {
        g.strokeStyle = "rgba(160,200,255,0.55)";
        g.lineCap = "round";
        g.beginPath();
      }
      for (const p of ps) {
        p.y += dt * (snow ? 0.09 : 0.9) * p.z;
        p.x -= dt * (snow ? 0.012 : 0.05) * p.z;
        if (p.y > 1.05) {
          p.y = -0.05;
          p.x = Math.random() * 1.1;
        }
        if (p.x < -0.05) p.x += 1.1;
        const x = p.x * W;
        const y = p.y * H;
        if (snow) {
          const r = 9 * u * p.z;
          g.drawImage(flake, x - r, y - r, r * 2, r * 2);
        } else {
          g.lineWidth = 1.6 * u;
          g.moveTo(x, y);
          g.lineTo(x - 2 * u * p.z, y + 40 * u * p.z);
        }
      }
      if (!snow) g.stroke();
      if (seen && !document.hidden && !still) raf = requestAnimationFrame(draw);
    };
    const go = () => {
      cancelAnimationFrame(raf);
      last = performance.now();
      raf = requestAnimationFrame(draw);
    };
    const io = new IntersectionObserver(([e]) => {
      seen = e.isIntersecting;
      if (seen) go();
    });
    io.observe(cv);
    const ro = new ResizeObserver(size);
    ro.observe(cv);
    const vis = () => !document.hidden && seen && go();
    document.addEventListener("visibilitychange", vis);
    go();
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      document.removeEventListener("visibilitychange", vis);
    };
  }, [kind]);
  return <canvas ref={ref} className={s.sky} aria-hidden />;
}

function useCount(v: number, delay: number, ms = 1600) {
  const [x, setX] = useState(0);
  useEffect(() => {
    const dur = matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : ms;
    let raf = 0;
    const t0 = performance.now() + (dur > 1 ? delay : 0);
    const step = (t: number) => {
      const p = Math.max(0, Math.min(1, (t - t0) / dur));
      setX(v * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [v, delay, ms]);
  return x;
}

function Panel({
  d,
  i,
  colors,
  area,
  top,
  dayMax,
}: {
  d: Showdown;
  i: number;
  colors: Colors;
  area: AreaData | null;
  /** This corner made the biggest call (the verdict lights it). */
  top: boolean;
  /** The tallest single day across every corner, so the rounds share one scale. */
  dayMax: number;
}) {
  const c = d.corners[i];
  const ref = useRef<HTMLCanvasElement>(null);
  const shown = useCount(c.city, 3300 + i * 250, 2200);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const W = 360;
    const H = 280;
    cv.width = W;
    cv.height = H;
    const g = cv.getContext("2d")!;
    const lv = SD_LEVELS[d.kind];
    const ramp = lv.map((_, k) =>
      hex(pick(colors, `sd:${d.kind}:${k}`, sdDef(`sd:${d.kind}:${k}`))),
    );
    const [lat0, lon0] = d.pts[0];
    const [lat1, lon1] = d.pts[d.pts.length - 1];
    const img = g.createImageData(W, H);
    const at = (gx: number, gy: number) => c.grid[gy * d.nx + gx] ?? 0;
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const fx = (x / (W - 1)) * (d.nx - 1);
        const fy = (1 - y / (H - 1)) * (d.ny - 1);
        const ix = Math.min(d.nx - 2, Math.floor(fx));
        const iy = Math.min(d.ny - 2, Math.floor(fy));
        const tx = fx - ix;
        const ty = fy - iy;
        const v =
          at(ix, iy) * (1 - tx) * (1 - ty) +
          at(ix + 1, iy) * tx * (1 - ty) +
          at(ix, iy + 1) * (1 - tx) * ty +
          at(ix + 1, iy + 1) * tx * ty;
        const o = (y * W + x) * 4;
        if (v < lv[0]) {
          img.data.set([10, 14, 24, 255], o);
          continue;
        }
        let k = 0;
        while (k < lv.length - 1 && v >= lv[k + 1]) k++;
        const a = ramp[k];
        const b = ramp[Math.min(k + 1, lv.length - 1)];
        const t = k < lv.length - 1 ? (v - lv[k]) / (lv[k + 1] - lv[k]) : 0;
        img.data.set(
          [
            a[0] + (b[0] - a[0]) * t,
            a[1] + (b[1] - a[1]) * t,
            a[2] + (b[2] - a[2]) * t,
            255,
          ],
          o,
        );
      }
    g.putImageData(img, 0, 0);
    const X = (lon: number) => ((lon - lon0) / (lon1 - lon0)) * W;
    const Y = (lat: number) => ((lat1 - lat) / (lat1 - lat0)) * H;
    if (area) {
      g.strokeStyle = pick(colors, "sd:land", sdDef("sd:land"));
      g.globalAlpha = 0.75;
      g.lineWidth = 1.4;
      g.beginPath();
      for (const f of area.states.features) {
        const geo = f.geometry as { type: string; coordinates: unknown };
        const polys = (
          geo.type === "Polygon"
            ? [geo.coordinates]
            : geo.type === "MultiPolygon"
              ? geo.coordinates
              : []
        ) as number[][][][];
        for (const p of polys)
          for (const ring of p)
            ring.forEach(([lon, lat], k) =>
              k ? g.lineTo(X(lon), Y(lat)) : g.moveTo(X(lon), Y(lat)),
            );
      }
      g.stroke();
      g.globalAlpha = 1;
    }
  }, [d, c, colors, area]);
  const unit = '"';
  const [lat0, lon0] = d.pts[0];
  const [lat1, lon1] = d.pts[d.pts.length - 1];
  const mx = ((d.lon - lon0) / (lon1 - lon0)) * 100;
  const my = ((lat1 - d.lat) / (lat1 - lat0)) * 100;
  const daily = c.daily ?? [];
  const few = daily.length <= 7;
  return (
    <section
      className={s.corner}
      style={{
        ["--c" as string]: pick(
          colors,
          `sd:corner:${i}`,
          sdDef(`sd:corner:${i}`),
        ),
        ["--d" as string]: `${2.4 + i * 0.25}s`,
        ["--i" as string]: i,
      }}
      data-side={i === 0 ? "l" : i === d.corners.length - 1 ? "r" : "m"}
      data-top={top || undefined}
    >
      {top && <span className={s.crown}>Biggest call</span>}
      <span className={s.cn}>{CORNER[i]}</span>
      <b className={s.name}>{c.label}</b>
      <span className={s.org}>{c.org}</span>
      <div className={s.map}>
        <canvas ref={ref} aria-label={`${c.label} ${d.kind} map`} />
        <i className={s.scan} />
        <span className={s.pin} style={{ left: `${mx}%`, top: `${my}%` }} />
      </div>
      <div className={s.big}>
        {shown.toFixed(1)}
        {unit}
        <em>{d.city}</em>
      </div>
      {daily.length > 1 && (
        <ol className={s.rounds} aria-label="Day by day">
          {daily.map((v, k) => (
            <li key={k} style={{ ["--k" as string]: k }}>
              {few && v >= 0.05 && <b>{v < 1 ? v.toFixed(1) : v.toFixed(0)}</b>}
              <i
                style={{
                  transform: `scaleY(${Math.max(0.02, v / (dayMax || 1))})`,
                }}
              />
              <em>
                {d.dates?.[k]
                  ? new Date(`${d.dates[k]}T12:00`)
                      .toLocaleDateString("en-US", { weekday: "short" })
                      .slice(0, few ? 3 : 1)
                  : k + 1}
              </em>
            </li>
          ))}
        </ol>
      )}
      <dl className={s.tape}>
        <div>
          <dt>Grid</dt>
          <dd>{c.res}</dd>
        </div>
        <div>
          <dt>Style</dt>
          <dd>{c.style === "Artificial intelligence" ? "AI" : c.style}</dd>
        </div>
        <div>
          <dt>Temp miss</dt>
          <dd>{c.record?.temp != null ? `${c.record.temp}°` : "Building"}</dd>
        </div>
        <div>
          <dt>Most here</dt>
          <dd>
            {c.max.toFixed(1)}
            {unit}
          </dd>
        </div>
      </dl>
    </section>
  );
}

/**
 * Model Showdown (W3-6): two or three models in their corners like a fight poster, each with the
 * same map and color scale for the next days' rain or snow around a city, its total for the city,
 * a tale of the tape (grid, style, its average temperature miss over the last two weeks in 25
 * cities, the most anywhere on its map), an agreement meter and the scorecard leader's banner.
 */
export default function ModelShowdown() {
  const ctx = useScene();
  const colors = useColors();
  const city = String(ctx.opt.city ?? "Denver");
  const kind = ctx.opt.kind === "rain" ? "rain" : "snow";
  const days = Number(ctx.opt.days ?? 5);
  const models = String(ctx.opt.models ?? "gfs,ecmwf,aifs");
  const { data } = useFeed<Showdown>(
    `/api/tv/showdown?city=${encodeURIComponent(city)}&kind=${kind}&days=${days}&models=${encodeURIComponent(models)}`,
    3 * 3600_000,
  );
  const { data: area } = useFeed<AreaData>("/api/maps/conus", 86_400_000);
  const [now] = useState(() => Date.now());
  useEffect(() => {
    if (!data) return;
    const t = setTimeout(() => ctx.done(), 2200);
    return () => clearTimeout(t);
  }, [data, ctx]);
  const until = new Date(now + (days - 1) * 864e5).toLocaleDateString("en-US", {
    weekday: "long",
  });
  const lv = SD_LEVELS[kind];
  const n = data?.corners.length ?? 0;
  const order = data ? [...data.corners].sort((a, b) => b.city - a.city) : [];
  const hi = order[0];
  const lo = order[order.length - 1];
  const spread = hi && lo ? hi.city - lo.city : 0;
  const dayMax = Math.max(
    0.1,
    ...(data?.corners.flatMap((c) => c.daily ?? []) ?? []),
  );
  const unit = '"';
  return (
    <div
      className={s.root}
      data-portrait={ctx.portrait || undefined}
      data-n={data?.corners.length ?? 3}
    >
      <div className={s.beams} />
      <Sky kind={kind} />
      <header className={s.head}>
        <span className={s.kick}>
          Fight night · {kind === "snow" ? "Snow" : "Rain"} through {until}
        </span>
        <b className={s.title}>Model Showdown</b>
        <span className={s.where}>{city}</span>
      </header>
      {data && data.corners.length >= 2 ? (
        <>
          <div className={s.intro} aria-hidden>
            <i className={s.flash} />
            {data.corners.map((c, i) => (
              <span
                key={c.key}
                className={s.fighter}
                style={{
                  ["--c" as string]: pick(
                    colors,
                    `sd:corner:${i}`,
                    sdDef(`sd:corner:${i}`),
                  ),
                  ["--i" as string]: i,
                }}
              >
                {i > 0 && <em>vs</em>}
                {c.label}
              </span>
            ))}
            <b className={s.bout}>
              {city} · {days} days of {kind}
            </b>
          </div>
          <div className={s.ring}>
            {data.corners.map((_, i) => (
              <Panel
                key={data.corners[i].key}
                d={data}
                i={i}
                colors={colors}
                area={area ?? null}
                top={n > 1 && data.corners[i].key === hi?.key && spread >= 0.1}
                dayMax={dayMax}
              />
            ))}
            <span className={s.vs}>VS</span>
          </div>
          {hi && lo && (
            <div className={s.verdict}>
              <span className={s.vk}>The judges&apos; card</span>
              <div className={s.vrow}>
                <div>
                  <em>Biggest call</em>
                  <b>{hi.label}</b>
                  <strong>
                    {hi.city.toFixed(1)}
                    {unit}
                  </strong>
                </div>
                <div>
                  <em>Spread</em>
                  <b>{spread < 0.1 ? "Even" : "Gap"}</b>
                  <strong>
                    {spread.toFixed(1)}
                    {unit}
                  </strong>
                </div>
                <div>
                  <em>Lightest call</em>
                  <b>{lo.label}</b>
                  <strong>
                    {lo.city.toFixed(1)}
                    {unit}
                  </strong>
                </div>
              </div>
              <span className={s.vs2}>
                {spread < 0.1
                  ? "A draw: every model calls it the same"
                  : spread >= Math.max(1, hi.city * 0.5)
                    ? "A split decision: watch the next runs"
                    : "Close fight: the models mostly agree"}
              </span>
            </div>
          )}
          <footer className={s.foot}>
            {data.agree != null && (
              <div className={s.meter}>
                <span>Agreement on {city}</span>
                <div className={s.track}>
                  <i style={{ transform: `translateX(${data.agree}%)` }} />
                </div>
                <b>{data.agree}%</b>
              </div>
            )}
            <div className={s.legend}>
              {lv.map((v, k) => (
                <span
                  key={v}
                  style={{
                    background: pick(
                      colors,
                      `sd:${kind}:${k}`,
                      sdDef(`sd:${kind}:${k}`),
                    ),
                  }}
                >
                  {v < 1 ? v : Math.round(v)}
                </span>
              ))}
              <em>inches, same scale on every map</em>
            </div>
            <span className={s.belt}>
              {data.leader
                ? `Scorecard leader, last 14 days in 25 cities: ${data.corners.find((c) => c.key === data.leader)?.label ?? data.leader.toUpperCase()}`
                : "The scorecard grades every model against 25 airport stations each day"}
            </span>
          </footer>
        </>
      ) : (
        data && (
          <p className={s.empty}>
            The models aren&apos;t answering right now. Try again in a few
            minutes.
          </p>
        )
      )}
    </div>
  );
}
