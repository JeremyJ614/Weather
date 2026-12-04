"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import s from "./AdminTabs.module.css";

export type AdminTab = { id: string; label: string; panel: ReactNode };

const subscribe = (fn: () => void) => {
  addEventListener("hashchange", fn);
  return () => removeEventListener("hashchange", fn);
};

/**
 * Tabs for an admin page that holds several editors (Maps + Globes, Contact box + Forms…).
 * The open tab follows the address's #hash, so a link can open any tab. A tab stays mounted
 * once opened, so unsaved edits survive switching.
 */
export function AdminTabs({ tabs }: { tabs: AdminTab[] }) {
  const hash = useSyncExternalStore(
    subscribe,
    () => location.hash.slice(1),
    () => "",
  );
  const open = tabs.some((t) => t.id === hash) ? hash : tabs[0].id;
  const [seen, setSeen] = useState<string[]>([]);
  if (!seen.includes(open)) setSeen([...seen, open]);
  const pick = (id: string) => {
    history.replaceState(null, "", `#${id}`);
    dispatchEvent(new HashChangeEvent("hashchange"));
  };
  return (
    <div className="grid gap-4">
      <div className={s.tabs} role="tablist">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={open === t.id}
            className={s.tab}
            onClick={() => pick(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tabs.map(
        (t) =>
          (seen.includes(t.id) || t.id === open) && (
            <div key={t.id} role="tabpanel" hidden={t.id !== open}>
              {t.panel}
            </div>
          ),
      )}
    </div>
  );
}
