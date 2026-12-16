"use client";

import { useEffect, useRef } from "react";
import type * as T3 from "three";
import type { Analysis } from "@/lib/soundings/thermo";
import { SND_BANDS } from "@/lib/soundings/style";
import s from "./Hodo3D.module.css";

/**
 * The hodograph that rises into 3D (W6-16): the wind at every height as a glowing tube that
 * climbs from the ground (height up the middle), colored by height band, with arrows from the
 * centre post to the wind at 0, 1, 3, 6, 9 and 12 km, the flat hodograph as its shadow on a
 * ring floor (10 knot rings), north marked, and the storm's motion as a dot on the floor.
 * Turn it with a finger or mouse; it turns slowly on its own unless reduced motion is on.
 * three.js loads only when this is switched on (the page's on and off button).
 */

const HEIGHT = 2.6; // 12 km, in scene units
const TOP = 12000;
const MARKS = [0, 1000, 3000, 6000, 9000, 12000];

/** The band color for a height (m AGL), blended across band edges. */
export function bandAt(z: number, c: (k: string) => string) {
  const i = SND_BANDS.findIndex((b) => z <= b.top);
  return c(SND_BANDS[i < 0 ? SND_BANDS.length - 1 : i].key);
}

/** The wind points (knots) as scene points: east, up (height), south. */
export function spiralPoints(a: Analysis) {
  const w = a.wind.filter((p) => p.z <= TOP);
  const max = Math.max(
    30,
    ...w.map((p) => Math.hypot(p.u, p.v)),
    ...(a.rm ? [Math.hypot(a.rm.u, a.rm.v)] : []),
  );
  const ring = Math.ceil(max / 10) * 10;
  const k = 1.25 / ring;
  return {
    ring,
    k,
    pts: w.map((p) => ({
      x: p.u * k,
      y: (p.z / TOP) * HEIGHT,
      z: -p.v * k,
      h: p.z,
    })),
  };
}

function label(
  THREE: typeof import("three"),
  text: string,
  color: string,
  scale = 0.32,
) {
  const cv = document.createElement("canvas");
  cv.width = 256;
  cv.height = 64;
  const g = cv.getContext("2d")!;
  g.font = "700 34px ui-monospace, SFMono-Regular, Menlo, monospace";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.lineWidth = 6;
  g.strokeStyle = "rgba(5,7,15,0.9)";
  g.strokeText(text, 128, 34);
  g.fillStyle = color;
  g.fillText(text, 128, 34);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }),
  );
  sp.scale.set(scale * 4, scale, 1);
  return sp;
}

export function Hodo3D({ a, c }: { a: Analysis; c: (k: string) => string }) {
  const box = useRef<HTMLDivElement>(null);
  const live = useRef({ a, c });
  const rebuild = useRef<() => void>(() => {});
  useEffect(() => {
    live.current = { a, c };
    rebuild.current();
  }, [a, c]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let gone = false;
    let cleanup = () => {};
    (async () => {
      const THREE = await import("three");
      const { OrbitControls } =
        await import("three/addons/controls/OrbitControls.js");
      if (gone) return;
      const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
      const low = document.documentElement.dataset.tier === "low";
      const renderer = new THREE.WebGLRenderer({
        antialias: !low,
        alpha: true,
      });
      renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      el.appendChild(renderer.domElement);
      const scene = new THREE.Scene();
      const cam = new THREE.PerspectiveCamera(40, 1, 0.1, 50);
      cam.position.set(3.2, 2.9, 3.6);
      const ctl = new OrbitControls(cam, renderer.domElement);
      ctl.target.set(0, HEIGHT * 0.42, 0);
      ctl.enableDamping = true;
      ctl.enablePan = false;
      ctl.minDistance = 2.4;
      ctl.maxDistance = 9;
      ctl.maxPolarAngle = Math.PI * 0.62;
      ctl.autoRotate = !calm;
      ctl.autoRotateSpeed = 0.9;
      ctl.addEventListener("start", () => (ctl.autoRotate = false));
      scene.add(new THREE.AmbientLight(0xffffff, 0.9));

      const group = new THREE.Group();
      scene.add(group);
      const dispose = () => {
        group.traverse((o) => {
          const m = o as T3.Mesh;
          m.geometry?.dispose?.();
          const mat = m.material as T3.Material | T3.Material[] | undefined;
          (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((x) => {
            (x as T3.SpriteMaterial).map?.dispose?.();
            x.dispose();
          });
        });
        group.clear();
      };

      // The first time the spiral scrolls into view it draws itself up from the ground (fix list
      // 10): the tubes grow along the wind, each height's arrow and label arriving with them.
      let drawn = calm ? 1 : 0;
      let drawFrom = 0;
      let tubes: T3.BufferGeometry[] = [];
      let marks: { o: T3.Object3D; at: number }[] = [];
      const reveal = (k: number) => {
        for (const g of tubes) {
          const n = g.index ? g.index.count : g.getAttribute("position").count;
          g.setDrawRange(0, Math.floor((n * k) / 3) * 3);
        }
        for (const m of marks) m.o.visible = k >= m.at;
      };
      const build = () => {
        dispose();
        tubes = [];
        marks = [];
        const { a: an, c: col } = live.current;
        const { ring, k, pts } = spiralPoints(an);
        const ink = "#9aa6c4";
        // The floor: 10 knot rings, the axes, north.
        const step = ring > 80 ? 20 : 10;
        for (let r = step; r <= ring; r += step) {
          const g = new THREE.RingGeometry(r * k - 0.004, r * k + 0.004, 96);
          const m = new THREE.Mesh(
            g,
            new THREE.MeshBasicMaterial({
              color: ink,
              transparent: true,
              opacity: r === ring ? 0.35 : 0.18,
              side: THREE.DoubleSide,
            }),
          );
          m.rotation.x = -Math.PI / 2;
          group.add(m);
          const t = label(THREE, `${r} kt`, "#8a95b0", 0.16);
          t.position.set(r * k * 0.72, 0.02, r * k * 0.72);
          group.add(t);
        }
        const lineMat = new THREE.LineBasicMaterial({
          color: ink,
          transparent: true,
          opacity: 0.3,
        });
        const axes = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(-ring * k, 0, 0),
          new THREE.Vector3(ring * k, 0, 0),
          new THREE.Vector3(0, 0, -ring * k),
          new THREE.Vector3(0, 0, ring * k),
        ]);
        group.add(new THREE.LineSegments(axes, lineMat));
        const n = label(THREE, "N", "#e8ecff", 0.26);
        n.position.set(0, 0.05, -ring * k - 0.18);
        group.add(n);
        // The centre post, with the height marks.
        const post = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(0, HEIGHT, 0),
        ]);
        group.add(
          new THREE.Line(
            post,
            new THREE.LineBasicMaterial({
              color: "#e8ecff",
              transparent: true,
              opacity: 0.45,
            }),
          ),
        );
        if (pts.length < 3) return;
        // The shadow: the flat hodograph on the floor.
        const shadow = new THREE.BufferGeometry().setFromPoints(
          pts.map((p) => new THREE.Vector3(p.x, 0.004, p.z)),
        );
        group.add(
          new THREE.Line(
            shadow,
            new THREE.LineBasicMaterial({
              color: "#ffffff",
              transparent: true,
              opacity: 0.22,
            }),
          ),
        );
        // The glow tube, colored by height.
        const curve = new THREE.CatmullRomCurve3(
          pts.map((p) => new THREE.Vector3(p.x, p.y, p.z)),
        );
        const segs = Math.min(400, pts.length * 6);
        const mk = (radius: number, glow: boolean) => {
          const g = new THREE.TubeGeometry(curve, segs, radius, glow ? 8 : 12);
          const pos = g.getAttribute("position");
          const cols = new Float32Array(pos.count * 3);
          const tmp = new THREE.Color();
          for (let i = 0; i < pos.count; i++) {
            const z = (pos.getY(i) / HEIGHT) * TOP;
            tmp.set(bandAt(z, col));
            cols.set([tmp.r, tmp.g, tmp.b], i * 3);
          }
          g.setAttribute("color", new THREE.BufferAttribute(cols, 3));
          tubes.push(g);
          return new THREE.Mesh(
            g,
            new THREE.MeshBasicMaterial({
              vertexColors: true,
              transparent: glow,
              opacity: glow ? 0.2 : 1,
              blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending,
              depthWrite: !glow,
            }),
          );
        };
        group.add(mk(0.03, false));
        group.add(mk(0.085, true));
        // Arrows from the post to the wind at the band edges.
        for (const z of MARKS) {
          const p = pts.reduce((b, q) =>
            Math.abs(q.h - z) < Math.abs(b.h - z) ? q : b,
          );
          if (Math.abs(p.h - z) > 400) continue;
          const dir = new THREE.Vector3(p.x, 0, p.z);
          const len = dir.length();
          const color = bandAt(Math.max(1, z - 1), col);
          if (len > 0.04) {
            const ar = new THREE.ArrowHelper(
              dir.normalize(),
              new THREE.Vector3(0, p.y, 0),
              len,
              color,
              Math.min(0.14, len * 0.35),
              0.07,
            );
            group.add(ar);
            marks.push({ o: ar, at: p.y / HEIGHT });
          }
          const t = label(THREE, `${z / 1000} km`, color, 0.2);
          t.position.set(-0.32, p.y + 0.02, 0);
          group.add(t);
          marks.push({ o: t, at: p.y / HEIGHT });
        }
        // The storm's motion (right mover) on the floor.
        if (an.rm) {
          const dot = new THREE.Mesh(
            new THREE.SphereGeometry(0.05, 16, 12),
            new THREE.MeshBasicMaterial({ color: col("storm") }),
          );
          dot.position.set(an.rm.u * k, 0.03, -an.rm.v * k);
          group.add(dot);
          const t = label(THREE, "storm", col("storm"), 0.18);
          t.position.set(an.rm.u * k, 0.2, -an.rm.v * k);
          group.add(t);
          marks.push({ o: dot, at: 1 });
          marks.push({ o: t, at: 1 });
        }
        reveal(drawn >= 1 ? 1 : 0);
      };
      build();
      rebuild.current = build;

      let raf = 0;
      let seen = false;
      const fit = () => {
        const w = el.clientWidth;
        const h = el.clientHeight;
        if (!w || !h) return;
        renderer.setSize(w, h, false);
        cam.aspect = w / h;
        cam.updateProjectionMatrix();
      };
      fit();
      const ro = new ResizeObserver(fit);
      ro.observe(el);
      const io = new IntersectionObserver(([e]) => {
        seen = e.isIntersecting;
        if (seen && !drawFrom && drawn < 1) drawFrom = performance.now();
        if (seen && !raf) raf = requestAnimationFrame(tick);
      });
      io.observe(el);
      const tick = () => {
        raf = 0;
        if (!seen || document.hidden) return;
        if (drawFrom && drawn < 1) {
          const q = Math.min(1, (performance.now() - drawFrom) / 2600);
          drawn = q;
          reveal(1 - Math.pow(1 - q, 3));
        }
        ctl.update();
        renderer.render(scene, cam);
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
      cleanup = () => {
        cancelAnimationFrame(raf);
        ro.disconnect();
        io.disconnect();
        ctl.dispose();
        dispose();
        renderer.dispose();
        renderer.domElement.remove();
      };
    })();
    return () => {
      gone = true;
      rebuild.current = () => {};
      cleanup();
    };
  }, []);

  return (
    <div
      ref={box}
      className={s.box}
      role="img"
      aria-label="The hodograph in 3D: the wind at each height as a tube rising from the ground. Drag to turn it."
    />
  );
}
