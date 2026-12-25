"use client";

import { useState, useTransition } from "react";
import { Check, X } from "lucide-react";
import type { Status } from "@/lib/disaster/data";
import { reviewFromInbox } from "./actions";
import s from "./Inbox.module.css";

export type Msg = {
  id: string;
  form: string;
  name: string;
  email: string;
  subject: string;
  body: string;
  read: boolean;
  created_at: string;
  /** A Disaster Response sign-up waiting on (or past) approval. */
  review?: { id: string; status: Status };
};

const STATUS: Record<Status, string> = {
  pending: "Waiting for review",
  approved: "Approved",
  declined: "Declined",
};

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-US", {
    timeZone: "America/Chicago",
    dateStyle: "medium",
    timeStyle: "short",
  });

export const mailto = (m: Msg) =>
  `mailto:${m.email}?subject=${encodeURIComponent(`Re: ${m.subject || "your message"}`)}`;

/** One message: opening it marks it read. A Disaster Response sign-up is approved right here. */
export function Message({
  m,
  read,
  onRead,
}: {
  m: Msg;
  read: boolean;
  onRead: () => void;
}) {
  const [err, setErr] = useState<string | null>(null);
  const [status, setStatus] = useState(m.review?.status);
  const [pending, start] = useTransition();
  const review = (v: "approved" | "declined") =>
    m.review &&
    start(async () => {
      const r = await reviewFromInbox(m.review!.id, v);
      if (r.error) setErr(r.error);
      else {
        setStatus(v);
        if (!read) onRead();
      }
    });
  return (
    <details onToggle={(e) => e.currentTarget.open && !read && onRead()}>
      <summary>
        <span>
          {!read && <i className={s.dot} aria-label="Unread" />}
          <b>{m.subject || "(no subject)"}</b>
        </span>
        <small>
          {m.name} · {m.form.replace(/-/g, " ")} · {when(m.created_at)}
        </small>
      </summary>
      <div className={s.inside}>
        <p>{m.body}</p>
        {m.review && status && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line p-3 text-sm">
            <span
              className={status === "approved" ? "text-accent" : "text-muted"}
            >
              {STATUS[status]}
            </span>
            {status !== "approved" && (
              <button
                type="button"
                disabled={pending}
                onClick={() => review("approved")}
                className="ml-auto flex min-h-10 items-center gap-1 rounded-xl border border-[var(--lit-line)] bg-[var(--lit)] px-3 font-bold text-accent"
              >
                <Check className="size-4" />
                Approve and list
              </button>
            )}
            {status !== "declined" && (
              <button
                type="button"
                disabled={pending}
                onClick={() => review("declined")}
                className={`flex min-h-10 items-center gap-1 rounded-xl border border-line px-3 text-muted ${status === "approved" ? "ml-auto" : ""}`}
              >
                <X className="size-4" />{" "}
                {status === "approved" ? "Take down" : "Decline"}
              </button>
            )}
          </div>
        )}
        <a href={mailto(m)} className="text-accent underline">
          Reply to {m.email}
        </a>
        {err && (
          <p role="alert" className="text-sm text-accent">
            {err}
          </p>
        )}
      </div>
    </details>
  );
}
