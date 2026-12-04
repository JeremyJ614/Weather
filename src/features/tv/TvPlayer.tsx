"use client";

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
    <Embed settings={settings} mode="embed" />
  );
}
