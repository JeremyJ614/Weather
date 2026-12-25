"use client";

import { useActionState, useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { sendNotice } from "./actions";

const field = "min-h-11 w-full rounded-xl border border-line bg-bg px-3";

/** Writes a notice, to go out now or at a time ahead. The post calendar opens it with a day in `at`. */
export function NoticeForm({
  members,
  at = "",
  onDone,
}: {
  members: { id: string; name: string }[];
  /** A local day and time, "2026-12-28T09:00". */
  at?: string;
  onDone?: () => void;
}) {
  const [state, action, pending] = useActionState(sendNotice, null);
  const [when, setWhen] = useState(at);
  const [later, setLater] = useState(Boolean(at));
  const ok = state?.ok;
  useEffect(() => {
    if (ok) onDone?.();
  }, [ok, onDone]);
  return (
    <form
      action={action}
      className="grid gap-3 rounded-2xl border border-line bg-surface p-4"
    >
      <div className="grid grid-cols-2 gap-2">
        <select
          name="to"
          className={field}
          aria-label="Send to"
          defaultValue=""
        >
          <option value="">Every member</option>
          {members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
        <select
          name="level"
          className={field}
          aria-label="Level"
          defaultValue="info"
        >
          <option value="info">Info</option>
          <option value="warning">Warning</option>
          <option value="alert">Alert</option>
        </select>
      </div>
      <input
        name="title"
        required
        maxLength={80}
        placeholder="Title"
        aria-label="Title"
        className={field}
      />
      <textarea
        name="body"
        maxLength={400}
        rows={3}
        placeholder="Message (optional)"
        aria-label="Message"
        className="rounded-xl border border-line bg-bg px-3 py-2"
      />
      <div className="grid gap-2">
        <div className="flex gap-5 text-sm">
          {[
            [false, "Send it now"],
            [true, "Plan it for later"],
          ].map(([v, label]) => (
            <label
              key={String(label)}
              className="flex min-h-11 items-center gap-2"
            >
              <input
                type="radio"
                name="later"
                checked={later === v}
                onChange={() => setLater(Boolean(v))}
                className="accent-[var(--accent)]"
              />
              {label}
            </label>
          ))}
        </div>
        {later && (
          <input
            type="datetime-local"
            value={when}
            onChange={(e) => setWhen(e.target.value)}
            required
            aria-label="Goes out at"
            className={field}
          />
        )}
        <input
          type="hidden"
          name="at"
          value={later && when ? new Date(when).toISOString() : ""}
        />
      </div>
      <p className="text-xs text-muted">
        Members who turned on SSWX News in Notifications also get it on their
        phones within 10 minutes.
      </p>
      {state && (
        <p role="status" className="text-sm text-accent">
          {state.error ?? state.ok}
        </p>
      )}
      <Button type="submit" variant="primary" disabled={pending}>
        {pending ? "Saving…" : later ? "Plan it" : "Send notification"}
      </Button>
    </form>
  );
}
