"use client";

import { createContext, useContext, type ReactNode } from "react";
import { designIn, type DesignId, type Designs } from "@/lib/designStarts";

const Picks = createContext<Designs>({});

/** Hands the owner's design choices (Admin → Designs) to every page. */
export function DesignsProvider({
  value,
  children,
}: {
  value: Designs;
  children: ReactNode;
}) {
  return <Picks.Provider value={value}>{children}</Picks.Provider>;
}

/** All the owner's picks at once (the menus ask which new pages are open). */
export const useDesigns = () => useContext(Picks);

/** Which look a part of the app wears right now. */
export const useDesign = (id: DesignId) => designIn(useContext(Picks), id);
