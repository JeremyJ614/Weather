"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pencil } from "lucide-react";
import { renameTab } from "@/app/admin/subtabs/actions";

/** Rename mode: a pencil for each subtab on the page (admins only; the save checks). */
export default function RenameTabs({
  path,
  tabs,
}: {
  path: string;
  tabs: { id: string; label: string }[];
}) {
  const router = useRouter();
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const edit = (id: string, label: string) => {
    const next = prompt(
      `New name for "${label}" (empty puts the original back)`,
      label,
    );
    if (next === null) return;
    start(async () => {
      const r = await renameTab(`${path}#${id}`, next);
      setMsg(r.error ?? "Saved. Everyone sees it now.");
      if (r.ok) router.refresh();
    });
  };
  return (
    <div className="my-2 grid gap-1 rounded-xl border border-dashed border-[var(--lit-line)] p-2">
      <div className="flex flex-wrap gap-1.5">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            disabled={pending}
            onClick={() => edit(t.id, t.label)}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line px-3 text-xs font-bold"
          >
            <Pencil className="size-3.5 text-accent" aria-hidden />
            {t.label}
          </button>
        ))}
      </div>
      <p className="text-xs text-muted">
        {msg || "Rename mode: tap a subtab to rename it for everyone."}
      </p>
    </div>
  );
}
