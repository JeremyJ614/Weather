import { useEffect, useState } from "react";
import { unprojectIn } from "@/lib/map/usAlbers";
import { look, makeStage, type V3, type View } from "../space/gl";
import { framing } from "../space/frame";
import { makeRelief, type Relief } from "../space/relief";
import type { Land } from "./kit";

type Box = [number, number, number, number];
export type OutbreakGround = {
  /** Draws the land as seen over `cam` (a box in the flat map's units) into `r`, and says where a point of the flat map lands in it. */
  draw: (
    g: CanvasRenderingContext2D,
    r: { x: number; y: number; w: number; h: number },
    cam: Box,
    sec: number,
    px: number,
  ) => (x: number, y: number) => [number, number];
};
const LIFT = 17;

/** The outbreak's own country in 3D: real elevation painted in night blues, the states drawn over it. */
export function useOutbreakGround(
  on: boolean,
  land: Land | null,
  area: Box | null,
  dots: [number, number][] | null,
): { ground: OutbreakGround | null; flat: boolean } {
  const [ground, setGround] = useState<OutbreakGround | null>(null);
  const [flat, setFlat] = useState(false);
  useEffect(() => {
    if (!on || !land || !area || !dots) return;
    const stop = new AbortController();
    const stage = makeStage();
    let relief: Relief | null = null;
    (async () => {
      if (!stage) throw new Error("no 3D here");
      const mid = unprojectIn(
        0,
        (area[0] + area[2]) / 2,
        (area[1] + area[3]) / 2,
      );
      const f = framing(mid.lon, mid.lat);
      const to = (x: number, y: number): [number, number] => {
        const q = unprojectIn(0, x, y);
        return f.to(q.lon, q.lat);
      };
      // Kilometers in one unit of the flat map, near the middle.
      const a = to((area[0] + area[2]) / 2 - 5, (area[1] + area[3]) / 2);
      const b = to((area[0] + area[2]) / 2 + 5, (area[1] + area[3]) / 2);
      const km = Math.hypot(b[0] - a[0], b[1] - a[1]) / 10;
      const reach =
        (Math.max(area[2] - area[0], area[3] - area[1]) * km) / 2 + 420;
      const skip = Math.max(1, Math.floor(dots.length / 160));
      const near = dots
        .filter((_, i) => i % skip === 0)
        .map(([x, y]) => {
          const q = to(x, y);
          return { x: q[0], z: q[1], max: 8 };
        });
      relief = await makeRelief(
        stage.gl,
        {
          lon: mid.lon,
          lat: mid.lat,
          reach,
          near,
          min: 6,
          ring: 0.5,
          photo: false,
          stretch: LIFT,
        },
        stop.signal,
      );
      const height = relief.heightAt;
      const lines = land.rings
        .map((r) =>
          r.pts.map((p): V3 => {
            const [x, z] = to(p.x, p.y);
            return [x, Math.hypot(x, z) < reach ? height(x, z) + 1 : 0, z];
          }),
        )
        .filter((r) => r.some((p) => Math.hypot(p[0], p[2]) < reach));
      if (stop.signal.aborted) return;
      setGround({
        draw(g, r, cam, sec, px) {
          const c = to((cam[0] + cam[2]) / 2, (cam[1] + cam[3]) / 2);
          const across = (cam[2] - cam[0]) * km;
          const fov = 34;
          const aspect = r.w / r.h;
          const half = Math.tan((fov * Math.PI) / 360) * Math.max(1, aspect);
          const down = (cam[3] - cam[1]) * km;
          const d = Math.max(
            (across / 2 / half) * 0.94,
            ((down / 2) * 0.44) /
              Math.tan((fov * Math.PI) / 360) /
              Math.max(1, 1 / aspect),
          );
          const tilt = 0.82;
          const turn = Math.sin(sec * 0.16 - 0.6) * 0.16;
          const at: V3 = [c[0], height(c[0], c[1]) * 0.5, c[1]];
          const eye: V3 = [
            c[0] + Math.sin(turn) * Math.sin(tilt) * d,
            at[1] + Math.cos(tilt) * d,
            c[1] + Math.cos(turn) * Math.sin(tilt) * d,
          ];
          const v: View = look(eye, at, fov, aspect, { near: 5, far: 6000 });
          stage.size(r.w * px, r.h * px);
          relief!.draw(v, {
            sun: [-0.72, 0.5, -0.42],
            sunC: [0.86, 0.93, 1.06],
            sky: [0.36, 0.44, 0.6],
            fog: [0.012, 0.022, 0.05],
            fogKm: d * 2.1,
            relief: 3.4,
            low: [0.014, 0.034, 0.07],
            mid: [0.06, 0.112, 0.18],
            high: [0.34, 0.42, 0.55],
            edge: reach * 0.97,
          });
          g.drawImage(stage.canvas, r.x, r.y, r.w, r.h);
          g.beginPath();
          for (const l of lines) {
            let pen = false;
            for (const p of l) {
              const q = v.at(p, r.w, r.h);
              if (q.d < 1) {
                pen = false;
                continue;
              }
              if (pen) g.lineTo(r.x + q.x, r.y + q.y);
              else g.moveTo(r.x + q.x, r.y + q.y);
              pen = true;
            }
          }
          g.lineJoin = "round";
          g.lineWidth = Math.max(1, r.w / 460);
          g.strokeStyle = "rgba(190,215,255,0.42)";
          g.stroke();
          return (x, y) => {
            const [X, Z] = to(x, y);
            const q = v.at([X, height(X, Z) + 1.5, Z], r.w, r.h);
            return [r.x + q.x, r.y + q.y];
          };
        },
      });
    })().catch(() => !stop.signal.aborted && setFlat(true));
    return () => {
      stop.abort();
      setGround(null);
      relief?.end();
      stage?.end();
    };
  }, [on, land, area, dots]);
  return { ground, flat: !on || flat };
}
