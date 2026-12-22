"use client";

import { pollWhileVisible } from "@/lib/client/poll";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { CircleAlert, Info, TriangleAlert, X } from "lucide-react";
import { useViewer } from "@/features/account/useViewer";
import { rpcDirect } from "@/lib/supabase/direct";
import { myNotices, seenNotice, trackView, type Notice } from "./actions";
import s from "./Notices.module.css";

const TONE = { info: "var(--accent)", warning: "#fbbf24", alert: "#f87171" };
const ICON = { info: Info, warning: TriangleAlert, alert: CircleAlert };

/** Admin notices as pop-ups (until closed), and the page-usage counter. Members only. */
export function Notices() {
  const { signedIn: member, lens } = useViewer();
  // Nothing is shown or counted while the owner views the app as a member.
  const signedIn = member && !lens;
  const path = usePathname();
  const [list, setList] = useState<Notice[]>([]);

  useEffect(() => {
    if (!signedIn) return;
    let live = true;
    const load = () =>
      rpcDirect<Notice[]>("my_notifications")
        .then((r) => (r ? (r.data ?? []) : myNotices()))
        .then((n) => live && setList(n))
        .catch(() => {});
    const stop = pollWhileVisible(load, 5 * 60000);
    return () => {
      live = false;
      stop();
    };
  }, [signedIn]);

  useEffect(() => {
    if (!signedIn || path.startsWith("/admin")) return;
    const slug = (path.split("/")[1] ?? "").slice(0, 48);
    rpcDirect("track_view", { p_slug: slug })
      .then((r) => (r ? undefined : trackView(slug)))
      .catch(() => {});
  }, [signedIn, path]);

  if (!list.length) return null;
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
              onClick={() => {
                setList((l) => l.filter((x) => x.id !== n.id));
                seenNotice(n.id).catch(() => {});
              }}
            >
              <X className="size-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
