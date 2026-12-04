"use client";

import { useEffect } from "react";
import { ADS, BRANDS } from "../ads";
import { tvc } from "@/lib/tv/colors";
import { useColors, useScene } from "../core";
import s from "./Ad.module.css";

/** A full-screen ad for one of the StormSync apps: three real screens fanned in 3D, the pitch beside them. */
export default function Ad() {
  const ctx = useScene();
  const colors = useColors();
  const ad = ADS[Number(ctx.opt.ad ?? 0)] ?? ADS[0];
  const b = BRANDS[ad.brand];
  useEffect(() => {
    // Images are small and cached; the transition can reveal right away.
    const t = setTimeout(() => ctx.done(), 400);
    return () => clearTimeout(t);
    // Once per screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div
      className={s.ad}
      style={{
        ["--a" as string]: tvc(colors, `tv:ad:${ad.brand}`),
        ["--a2" as string]: tvc(colors, `tv:ad:${ad.brand}2`),
      }}
    >
      <i className={s.orb} />
      <i className={`${s.orb} ${s.orb2}`} />
      <div className={s.phones} aria-hidden>
        {ad.shots.map((src, i) => (
          <div key={src} className={`${s.phone} ${s[`p${i}`]}`}>
            <div className={s.screen}>
              {/* eslint-disable-next-line @next/next/no-img-element -- static ad screens */}
              <img
                src={src}
                alt=""
                decoding="async"
                className={i === 1 ? s.scroll : undefined}
              />
            </div>
          </div>
        ))}
      </div>
      <div className={s.copy}>
        <div className={s.brand}>
          {/* eslint-disable-next-line @next/next/no-img-element -- brand logo */}
          <img src={b.logo} alt="" />
          <span>{ad.kick}</span>
        </div>
        <h3 className={s.title}>
          {ad.title.split(" ").map((w, i) => (
            <span
              key={i}
              style={{
                animationDelay: `${0.2 + i * 0.07}s`,
                marginRight: "0.22em",
              }}
            >
              {w}
            </span>
          ))}
        </h3>
        <p className={s.sub}>{ad.sub}</p>
        <ul className={s.points}>
          {ad.points.map((p, i) => (
            <li key={p} style={{ animationDelay: `${0.6 + i * 0.12}s` }}>
              {p}
            </li>
          ))}
        </ul>
        <div className={s.cta}>
          <b>{b.url}</b>
          <span>{b.cta}</span>
        </div>
      </div>
    </div>
  );
}
