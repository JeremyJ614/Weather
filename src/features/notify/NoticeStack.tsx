"use client";

import { CircleAlert, Info, TriangleAlert, X } from "lucide-react";
import type { Notice } from "./actions";
import s from "./Notices.module.css";

const TONE = { info: "var(--accent)", warning: "#fbbf24", alert: "#f87171" };
const ICON = { info: Info, warning: TriangleAlert, alert: CircleAlert };

/** The pop-ups themselves, up to three at a time. */
export function NoticeStack({
  list,
  onClose,
}: {
  list: Notice[];
  onClose: (id: Notice["id"]) => void;
}) {
  return (
    <div className={s.stack} role="region" aria-label="Notifications">
      {list.slice(0, 3).map((n) => {
        const I = ICON[n.level];
        return (
          <div
            key={n.id}
            role="status"
            className={s.toast}
            style={{ ["--tone" as string]: TONE[n.level] }}
          >
            <I aria-hidden />
            <div>
              <b>{n.title}</b>
              {n.body && <p>{n.body}</p>}
            </div>
            <button
              type="button"
              aria-label="Close"
              className={s.x}
              onClick={() => onClose(n.id)}
            >
              <X className="size-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
