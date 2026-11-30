"use client";

import { ago, useFeed } from "../core";
import s from "../Tv.module.css";

type Con = {
  at: string;
  total: number;
  band: { label: string; color: string };
};

/** The live SSWXCon badge: score, level and a band-colored double pulse. */
export default function Badge() {
  const { data } = useFeed<Con>("/api/sswxcon", 120_000);
  if (!data) return null;
  return (
    <div
      className={s.badge}
      style={{ ["--b" as string]: data.band.color }}
      aria-label={`SSWXCon score ${Math.round(data.total)}, ${data.band.label}`}
    >
      <small>SSWXCON</small>
      <b>{Math.round(data.total)}</b>
      <span>{data.band.label}</span>
      <em>Updated {ago(data.at)}</em>
    </div>
  );
}
