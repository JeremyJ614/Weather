"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import type { TvSettings } from "@/lib/tv/settings";
import s from "./Tv.module.css";

/** Loads the TV on demand, so the homepage and /tv ship only a placeholder at first. */
const Full = dynamic(() => import("./Tv").then((m) => m.Tv), {
  ssr: false,
  loading: () => <div className={`${s.root} ${s.full}`} aria-busy />,
});
const Embed = dynamic(() => import("./Tv").then((m) => m.Tv), {
  ssr: false,
  loading: () => <div className={`${s.root} ${s.embed}`} aria-busy />,
});

export function TvPlayer({
  settings,
  mode,
}: {
  settings: TvSettings;
  mode: "full" | "embed";
}) {
  return mode === "full" ? (
    <Full settings={settings} mode="full" />
  ) : (
    <Near settings={settings} />
  );
}

/**
 * The homepage TV (and its map library and worker, about 3 MB of script) loads only once it
 * comes within 600 px of the screen, so a phone's first paint doesn't wait on it (W8-4).
 */
function Near({ settings }: { settings: TvSettings }) {
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => e.isIntersecting && (setNear(true), io.disconnect()),
      { rootMargin: "600px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return near ? (
    <Embed settings={settings} mode="embed" />
  ) : (
    <div ref={box} className={`${s.root} ${s.embed}`} aria-busy />
  );
}
