"use client";

import { pollWhileVisible } from "@/lib/client/poll";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useViewer } from "@/features/account/useViewer";
import { rpcDirect } from "@/lib/supabase/direct";
import { myNotices, seenNotice, trackView, type Notice } from "./actions";
import type { NoticeStack } from "./NoticeStack";

/** Admin notices as pop-ups (until closed), and the page-usage counter. Members only. */
export function Notices() {
  const { signedIn: member, lens } = useViewer();
  // Nothing is shown or counted while the owner views the app as a member.
  const signedIn = member && !lens;
  const path = usePathname();
  const [list, setList] = useState<Notice[]>([]);
  // The pop-ups' code comes with the first notice: most visits have none.
  const [Stack, setStack] = useState<typeof NoticeStack | null>(null);
  const any = list.length > 0;
  useEffect(() => {
    if (!any) return;
    let on = true;
    import("./NoticeStack")
      .then((m) => on && setStack(() => m.NoticeStack))
      .catch(() => {});
    return () => {
      on = false;
    };
  }, [any]);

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

  if (!any || !Stack) return null;
  return (
    <Stack
      list={list}
      onClose={(id) => {
        setList((l) => l.filter((x) => x.id !== id));
        seenNotice(id).catch(() => {});
      }}
    />
  );
}
