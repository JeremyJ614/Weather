"use client";

import { tvc } from "@/lib/tv/colors";
import { ADS, BRANDS } from "../ads";
import { useColors } from "../core";
import s from "./AdCard.module.css";

/** A small pinned ad for one of the StormSync apps: logo, one line, the address, and a real screen. */
export function make(i: number) {
  function AdCard() {
    const colors = useColors();
    const ad = ADS[i] ?? ADS[0];
    const b = BRANDS[ad.brand];
    return (
      <div
        className={s.card}
        style={{ ["--a" as string]: tvc(colors, `tv:ad:${ad.brand}`) }}
      >
        <div className={s.shot}>
          {/* eslint-disable-next-line @next/next/no-img-element -- static ad screen */}
          <img src={ad.shots[0]} alt="" />
        </div>
        <div className={s.text}>
          <span className={s.brand}>
            {/* eslint-disable-next-line @next/next/no-img-element -- brand logo */}
            <img src={b.logo} alt="" />
            {b.name}
          </span>
          <b>{ad.short}</b>
          <em>{b.url}</em>
        </div>
      </div>
    );
  }
  return AdCard;
}
