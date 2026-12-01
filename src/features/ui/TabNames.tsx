"use client";

import {
  createContext,
  useContext,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import { RENAME_MODE_KEY } from "@/lib/ui/labels";

const Names = createContext<Record<string, string>>({});

/** The owner's subtab names for every page (from the root layout). */
export function TabNamesProvider({
  tabs,
  children,
}: {
  tabs: Record<string, string>;
  children: ReactNode;
}) {
  return <Names.Provider value={tabs}>{children}</Names.Provider>;
}

/** A tab's name on this page: the owner's, else the built-in one. */
export function useTabNames() {
  const all = useContext(Names);
  const path = usePathname() || "/";
  return {
    path,
    name: (id: string, fallback: string) => all[`${path}#${id}`] ?? fallback,
  };
}

const listen = (fn: () => void) => {
  addEventListener("storage", fn);
  addEventListener(RENAME_MODE_KEY, fn);
  return () => {
    removeEventListener("storage", fn);
    removeEventListener(RENAME_MODE_KEY, fn);
  };
};
const read = () => {
  try {
    return localStorage.getItem(RENAME_MODE_KEY) === "1";
  } catch {
    return false;
  }
};

/** True on a device where an admin turned on rename mode (Admin → Subtab names). */
export const useRenameMode = () =>
  useSyncExternalStore(listen, read, () => false);
