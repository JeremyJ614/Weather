"use client";

import { useEffect, useRef, useState } from "react";
import { moonView, paintMoon } from "@/lib/sky/moonShade";
import { useLive } from "@/features/maps/warnfxStore";
import { MoonDisk } from "./MoonDisk";

type Tex = { data: Uint8ClampedArray; w: number; h: number };
let texPromise: Promise<Tex> | null = null;

/** The NASA LROC moon map, decoded once into a gray byte array. */
function loadTexture(): Promise<Tex> {
  texPromise ??= new Promise<Tex>((resolve, reject) => {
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
    img.src = "/sky/moon-1k.webp";
  });
  texPromise.catch(() => {
    texPromise = null;
  });
  return texPromise;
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
  label,
}: {
  at: Date;
  illum: number;
  waxing: boolean;
  size?: number;
  label: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [tex, setTex] = useState<Tex | null>(null);
  const [failed, setFailed] = useState(false);
  const on = useLive("moon3d");
  useEffect(() => {
    if (!on) return;
    let live = true;
    loadTexture().then(
      (t) => live && setTex(t),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [on]);
  const stamp = Math.floor(at.getTime() / 600000);
  useEffect(() => {
    const cv = ref.current;
    if (!cv || !tex) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const px = Math.round(size * dpr);
    cv.width = px;
    cv.height = px;
    const g = cv.getContext("2d");
    if (!g) return;
    const img = g.createImageData(px, px);
    paintMoon(tex, px, moonView(new Date(stamp * 600000)), img.data);
    g.putImageData(img, 0, 0);
  }, [tex, size, stamp]);
  if (failed || !on) {
    return <MoonDisk illum={illum} waxing={waxing} size={size} />;
  }
  return (
    <div
      className="relative flex-none"
      style={{ width: size, height: size }}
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
          width: size,
          height: size,
          opacity: tex ? 1 : 0,
          transition: "opacity 0.6s ease",
        }}
        className="relative"
      />
    </div>
  );
}
