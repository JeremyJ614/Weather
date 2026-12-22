"use client";

import { useEffect, useRef, useState } from "react";
import { moonView, paintMoon, slopes, type MoonTex } from "@/lib/sky/moonShade";
import { useLive } from "@/features/maps/warnfxStore";
import { MoonDisk } from "./MoonDisk";

/** The gray bytes of a picture. */
const pixels = (src: string) =>
  new Promise<{ data: Uint8ClampedArray; w: number; h: number }>(
    (resolve, reject) => {
      const img = new Image();
      img.decoding = "async";
      img.onload = () => {
        const c = document.createElement("canvas");
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        const g = c.getContext("2d", { willReadFrequently: true });
        if (!g) return reject(new Error("no canvas"));
        g.drawImage(img, 0, 0);
        const rgba = g.getImageData(0, 0, c.width, c.height).data;
        const data = new Uint8ClampedArray(c.width * c.height);
        for (let i = 0; i < data.length; i++) data[i] = rgba[i * 4];
        resolve({ data, w: c.width, h: c.height });
      };
      img.onerror = () => reject(new Error("moon texture"));
      img.src = src;
    },
  );

/**
 * NASA's moon maps, each decoded once: the whole moon for a page's small one, or (`hd`) the near
 * side at twice the detail with its heights (scripts/build-moon-hd.py).
 */
const TEX: Record<"page" | "hd", () => Promise<MoonTex>> = {
  page: () => pixels("/sky/moon-1k.webp"),
  hd: () =>
    pixels("/sky/moon-hd.webp").then(({ data, w, h }) => {
      const half = h / 2;
      const span = 100;
      return {
        data: data.subarray(0, w * half),
        w,
        h: half,
        span,
        rise: slopes(data.subarray(w * half), w, half, span),
      };
    }),
};
const loaded: Partial<Record<keyof typeof TEX, Promise<MoonTex>>> = {};
/** A moon texture, decoded once (also for pictures drawn on a canvas). */
export function moonTexture(k: keyof typeof TEX) {
  const p = (loaded[k] ??= TEX[k]());
  p.catch(() => {
    delete loaded[k];
  });
  return p;
}

/**
 * A shaded 3D moon at the real phase and libration for `at`. Falls back to the flat
 * MoonDisk until the texture arrives (or if it never does).
 */
export function MoonSphere({
  at,
  illum,
  waxing,
  size = 168,
  hd = false,
  label,
  onDrawn,
}: {
  at: Date;
  illum: number;
  waxing: boolean;
  size?: number;
  /** The big one (TV): twice the detail and craters that cast shadows, as wide as its box. */
  hd?: boolean;
  label: string;
  /** Called once the moon is painted (or can't be, and the flat one stands in). */
  onDrawn?: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [tex, setTex] = useState<MoonTex | null>(null);
  const [failed, setFailed] = useState(false);
  const on = useLive("moon3d");
  useEffect(() => {
    if (!on) return;
    let live = true;
    moonTexture(hd ? "hd" : "page").then(
      (t) => live && setTex(t),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [on, hd]);
  const stamp = Math.floor(at.getTime() / 600000);
  useEffect(() => {
    const cv = ref.current;
    if (!cv || !tex) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    // On a TV the box is sized by the screen, and the picture can be scaled to fit it.
    const px = hd
      ? Math.max(
          240,
          Math.min(1100, Math.round(cv.getBoundingClientRect().width * dpr)),
        )
      : Math.round(size * dpr);
    cv.width = px;
    cv.height = px;
    const g = cv.getContext("2d");
    if (!g) return;
    const img = g.createImageData(px, px);
    paintMoon(tex, px, moonView(new Date(stamp * 600000)), img.data);
    g.putImageData(img, 0, 0);
  }, [tex, size, hd, stamp]);
  const flat = failed || !on;
  const done = useRef(onDrawn);
  useEffect(() => {
    if (tex || flat) done.current?.();
  }, [tex, flat]);
  const box = hd ? "100%" : size;
  if (flat) {
    return <MoonDisk illum={illum} waxing={waxing} size={size} />;
  }
  return (
    <div
      className="relative flex-none"
      style={{ width: box, height: hd ? "auto" : size, aspectRatio: 1 }}
      role="img"
      aria-label={label}
    >
      <span
        aria-hidden
        className="pointer-events-none absolute inset-[-18%] rounded-full"
        style={{
          background:
            "radial-gradient(circle, rgba(205,214,255,0.22) 38%, rgba(205,214,255,0) 70%)",
        }}
      />
      {!tex && (
        <div className="absolute inset-0 opacity-70">
          <MoonDisk illum={illum} waxing={waxing} size={size} />
        </div>
      )}
      <canvas
        ref={ref}
        aria-hidden
        style={{
          width: box,
          height: hd ? "auto" : size,
          aspectRatio: 1,
          opacity: tex ? 1 : 0,
          // A TV picture can be taken the moment it is drawn: no half-faded moon.
          transition: hd ? undefined : "opacity 0.6s ease",
        }}
        className="relative"
      />
    </div>
  );
}
