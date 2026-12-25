"use client";

import { Children, type ReactNode } from "react";
import { Paged } from "@/components/ui/Paged";
import { useDesign } from "@/features/designs/Designs";
import s from "./Stories.module.css";

/** The covers: dealt a page at a time, or the one long grid (admin → Designs → Storm Stories). */
export function Stories({ children }: { children: ReactNode }) {
  if (useDesign("story-pages") === "dealt")
    return (
      <div className={s.glass}>
        <Paged label="Web Stories">{children}</Paged>
      </div>
    );
  return (
    <ol className={s.grid}>
      {Children.map(children, (c) => (
        <li>{c}</li>
      ))}
    </ol>
  );
}
