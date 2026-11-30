"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Scan } from "lucide-react";

/** "AR view" on Radar & Model Runs: phones with a compass only. */
export function ArEntry() {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    const t = setTimeout(
      () =>
        setOk(
          "DeviceOrientationEvent" in window &&
            matchMedia("(pointer: coarse)").matches,
        ),
      0,
    );
    return () => clearTimeout(t);
  }, []);
  if (!ok) return null;
  return (
    <Link
      href="/ar"
      prefetch={false}
      className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-[var(--lit-line)] px-4 text-sm font-bold text-accent shadow-[var(--glow)]"
    >
      <Scan className="size-4" aria-hidden />
      AR view: see the storms around you
    </Link>
  );
}
