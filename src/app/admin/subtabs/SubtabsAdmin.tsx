"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { useRenameMode } from "@/features/ui/TabNames";
import { RENAME_MODE_KEY } from "@/lib/ui/labels";
import { renameTab } from "./actions";

/** Rename mode on this device, and every subtab renamed so far (with a reset for each). */
export function SubtabsAdmin({ tabs }: { tabs: Record<string, string> }) {
  const on = useRenameMode();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState("");
  const toggle = () => {
    try {
      if (on) localStorage.removeItem(RENAME_MODE_KEY);
      else localStorage.setItem(RENAME_MODE_KEY, "1");
    } catch {
      setMsg("This browser won't keep the setting (private window?).");
    }
    dispatchEvent(new Event(RENAME_MODE_KEY));
  };
  const rows = Object.entries(tabs).sort(([a], [b]) => a.localeCompare(b));
  return (
    <div className="grid gap-4">
      <section className="panel grid gap-3 p-4">
        <h2 className="text-lg font-semibold text-accent">Rename mode</h2>
        <p className="text-sm text-muted">
          Turn it on, then open any page: a row of pencils appears above its
          subtabs. Tap one, type the new name, and everyone sees it. Only this
          device shows the pencils, and only admins can save.
        </p>
        <Button
          type="button"
          variant={on ? "secondary" : "primary"}
          onClick={toggle}
        >
          {on ? "Turn rename mode off" : "Turn rename mode on"}
        </Button>
        {on && (
          <p className="text-xs text-accent">
            On. Try it on{" "}
            <Link href="/radar-model-runs" className="underline">
              Radar &amp; Model Runs
            </Link>
            .
          </p>
        )}
      </section>
      <section className="panel grid gap-2 p-4">
        <h2 className="text-lg font-semibold text-accent">Renamed subtabs</h2>
        {rows.length ? (
          <ul className="grid gap-2">
            {rows.map(([key, name]) => {
              const [path, id] = key.split("#");
              return (
                <li
                  key={key}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 text-sm"
                >
                  <span>
                    <b>{name}</b>
                    <span className="block text-xs text-muted">
                      <Link href={path} className="underline">
                        {path === "/" ? "Homepage" : path}
                      </Link>{" "}
                      · tab {id}
                    </span>
                  </span>
                  <Button
                    type="button"
                    disabled={pending}
                    onClick={() =>
                      start(async () => {
                        const r = await renameTab(key, "");
                        setMsg(r.error ?? "Back to its original name.");
                        router.refresh();
                      })
                    }
                  >
                    Original name
                  </Button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted">None yet.</p>
        )}
        {msg && <p className="text-xs text-muted">{msg}</p>}
      </section>
    </div>
  );
}
