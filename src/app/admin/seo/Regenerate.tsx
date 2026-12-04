"use client";

import { useState, useTransition } from "react";

export function Regenerate({
  path,
  act,
}: {
  path: string;
  act: (p: string) => Promise<{ ok?: string; error?: string }>;
}) {
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  return (
    <span className="grid justify-items-end gap-1">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await act(path);
            setMsg(r.ok ?? r.error ?? "");
          })
        }
        className="min-h-9 rounded-lg border border-line px-3 text-xs font-bold text-accent disabled:opacity-50"
      >
        {pending ? "Writing…" : "Regenerate"}
      </button>
      {msg && <small className="text-[11px] text-muted">{msg}</small>}
    </span>
  );
}
