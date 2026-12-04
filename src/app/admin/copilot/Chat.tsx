"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { askCopilot, clearCopilot } from "./actions";

const STARTERS = [
  "What broke today?",
  "Are the scheduled jobs healthy?",
  "Which errors should I fix first?",
  "How are the AI limits holding up?",
];

/** The Copilot conversation: ask, wait, read. It only reads and explains. */
export function Chat({
  messages,
}: {
  messages: { role: string; body: string }[];
}) {
  const [q, setQ] = useState("");
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const send = (text: string) =>
    start(async () => {
      setErr("");
      const r = await askCopilot(text);
      if (r.error) setErr(r.error);
      else setQ("");
    });
  return (
    <div className="grid gap-3">
      <ul className="grid gap-2">
        {messages.map((m, i) => (
          <li
            key={i}
            className={`rounded-2xl border p-3 text-sm whitespace-pre-wrap ${
              m.role === "user"
                ? "justify-self-end border-[var(--lit-line)]"
                : "border-line bg-surface"
            }`}
          >
            {m.body}
          </li>
        ))}
        {pending && (
          <li className="text-sm text-muted">Reading the last 24 hours…</li>
        )}
      </ul>
      {!messages.length && (
        <div className="flex flex-wrap gap-2">
          {STARTERS.map((s) => (
            <button
              key={s}
              type="button"
              className="min-h-9 rounded-full border border-line px-3 text-xs font-bold"
              onClick={() => send(s)}
              disabled={pending}
            >
              {s}
            </button>
          ))}
        </div>
      )}
      <form
        className="grid gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (q.trim()) send(q);
        }}
      >
        <textarea
          value={q}
          onChange={(e) => setQ(e.target.value)}
          rows={2}
          maxLength={600}
          placeholder="Ask about errors, jobs, AI limits or storage"
          className="min-h-16 w-full rounded-xl border border-line bg-bg p-3 text-sm"
        />
        <div className="grid gap-2 sm:grid-cols-2">
          <Button
            type="submit"
            variant="primary"
            disabled={pending || !q.trim()}
          >
            {pending ? "Thinking…" : "Ask"}
          </Button>
          <Button
            type="button"
            disabled={pending || !messages.length}
            onClick={() => start(() => clearCopilot())}
          >
            Clear the conversation
          </Button>
        </div>
        {err && <p className="text-sm text-red-400">{err}</p>}
      </form>
    </div>
  );
}
