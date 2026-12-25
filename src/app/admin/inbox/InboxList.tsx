"use client";

import { useState, useTransition } from "react";
import { Mail, MailOpen, Reply, Trash2 } from "lucide-react";
import { recount } from "@/features/admin/count";
import { ManyBar, SelectButton, Tick, useMany } from "@/features/admin/Many";
import { Swipe } from "@/features/admin/Swipe";
import { useUndo } from "@/features/admin/Undo";
import { deleteMessages, markMessages } from "./actions";
import { Message, mailto, type Msg } from "./Message";
import s from "./Inbox.module.css";

/** The inbox: slide a message for its buttons, hold one to deal with several at once. */
export function InboxList({ rows }: { rows: Msg[] }) {
  const [read, setRead] = useState<Record<string, boolean>>({});
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const [err, setErr] = useState<string | null>(null);
  const [, start] = useTransition();
  const { later, bar } = useUndo();
  const list = rows.filter((m) => !gone.has(m.id));
  const many = useMany(list.map((m) => m.id));
  const isRead = (m: Msg) => read[m.id] ?? m.read;

  const mark = (ids: string[], v: boolean) => {
    const was = read;
    setRead({ ...read, ...Object.fromEntries(ids.map((id) => [id, v])) });
    start(async () => {
      const r = await markMessages(ids, v).catch(() => ({
        error: "Couldn't save. Try again.",
      }));
      if (r.error) {
        setRead(was);
        setErr(r.error);
      } else recount();
    });
  };
  const remove = (ids: string[]) => {
    setGone(new Set([...gone, ...ids]));
    const back = () =>
      setGone((g) => new Set([...g].filter((id) => !ids.includes(id))));
    later(
      ids.length === 1 ? "Message deleted" : `${ids.length} messages deleted`,
      () =>
        void deleteMessages(ids)
          .catch(() => ({ error: "Couldn't delete. Try again." }))
          .then((r) => {
            if (r.error) {
              back();
              setErr(r.error);
            } else recount();
          }),
      back,
    );
  };
  if (!list.length)
    return <>{bar || <p className="text-muted">No messages.</p>}</>;
  return (
    <>
      <div className={s.head}>
        <p>Slide a message for its buttons.</p>
        <SelectButton many={many} />
      </div>
      {err && (
        <p role="alert" className="text-sm text-accent">
          {err}
        </p>
      )}
      <ul className={s.list}>
        {list.map((m) => (
          <li key={m.id} data-new={!isRead(m) || undefined}>
            <Swipe
              picking={many.on}
              onHold={() => many.start(m.id)}
              acts={[
                {
                  id: "read",
                  label: isRead(m) ? "Unread" : "Read",
                  icon: isRead(m) ? (
                    <Mail aria-hidden />
                  ) : (
                    <MailOpen aria-hidden />
                  ),
                  run: () => mark([m.id], !isRead(m)),
                },
                {
                  id: "reply",
                  label: "Reply",
                  icon: <Reply aria-hidden />,
                  run: () => {
                    location.href = mailto(m);
                  },
                },
                {
                  id: "delete",
                  label: "Delete",
                  icon: <Trash2 aria-hidden />,
                  tone: "bad",
                  run: () => remove([m.id]),
                },
              ]}
            >
              {many.on ? (
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={many.has(m.id)}
                  className={s.pick}
                  onClick={() => many.toggle(m.id)}
                >
                  <Tick on={many.has(m.id)} />
                  <span>
                    <b>{m.subject || "(no subject)"}</b>
                    <small>{m.name}</small>
                  </span>
                </button>
              ) : (
                <Message
                  m={m}
                  read={isRead(m)}
                  onRead={() => mark([m.id], true)}
                />
              )}
            </Swipe>
          </li>
        ))}
      </ul>
      <ManyBar many={many} one="message">
        <button
          type="button"
          onClick={() => {
            mark(many.ids, true);
            many.stop();
          }}
        >
          <MailOpen aria-hidden />
          Read
        </button>
        <button
          type="button"
          onClick={() => {
            mark(many.ids, false);
            many.stop();
          }}
        >
          <Mail aria-hidden />
          Unread
        </button>
        <button
          type="button"
          data-tone="bad"
          onClick={() => {
            remove(many.ids);
            many.stop();
          }}
        >
          <Trash2 aria-hidden />
          Delete
        </button>
      </ManyBar>
      {bar}
    </>
  );
}
