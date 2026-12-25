"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { LayoutGrid } from "lucide-react";
import { NavIcon } from "@/components/NavIcon";
import { useViewer } from "@/features/account/useViewer";
import { rpcDirect } from "@/lib/supabase/direct";
import { COUNT } from "./count";
import { SaveNear } from "./SaveNear";
import { lately, openTo, pinned, raw, sectionAt, visit, watch } from "./pins";
import s from "./Admin.module.css";

const AllSheet = dynamic(() => import("./AllSheet"), { ssr: false });

export type Counts = { inbox?: number; errors?: number };
type Waiting = Counts & { open?: string[] | null };
const count = (c: Counts, id: string) => c[id as keyof Counts];

/**
 * The admin's own tabs along the bottom of a phone (upgrade 11.1, zzw7a:6). They leave the middle
 * and the corner to the app's two menus. The numbers come straight from the database.
 */
export function AdminBar() {
  const path = usePathname() ?? "";
  const { isAdmin, roles } = useViewer();
  const kept = useSyncExternalStore(watch, raw, () => "");
  const [got, setGot] = useState<Waiting | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => visit(path), [path]);
  useEffect(() => {
    if (!isAdmin) return;
    let on = true;
    const ask = () =>
      void rpcDirect<Waiting>("admin_waiting").then(
        (r) => on && r && setGot(r.data ?? {}),
      );
    ask();
    addEventListener(COUNT, ask);
    return () => {
      on = false;
      removeEventListener(COUNT, ask);
    };
  }, [isAdmin, path]);
  const founder = !!roles?.includes("founder");
  if (!isAdmin || (!founder && !got)) return null;
  const allowed = founder ? null : (got?.open ?? []);
  const all = openTo(allowed);
  const tabs = (kept ? pinned() : []).flatMap(
    (id) => all.find((x) => x.id === id) ?? [],
  );
  const here = sectionAt(path)?.id;
  const counts: Counts = got ?? {};
  // Unread mail counts on "All" unless the inbox has its own tab; errors wait inside.
  const waiting = tabs.some((t) => t.id === "inbox") ? 0 : counts.inbox;
  return (
    <>
      <nav className={s.bar} aria-label="Admin">
        {[0, 1].map((i) => {
          const t = tabs[i];
          return t ? (
            <Link
              key={t.id}
              href={t.href!}
              aria-current={here === t.id ? "page" : undefined}
            >
              <span>
                <NavIcon name={t.icon} className="size-6" />
                <Badge n={count(counts, t.id)} />
              </span>
              <b>{short(t.label)}</b>
            </Link>
          ) : (
            <span key={i} />
          );
        })}
        <span />
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(true)}
          data-all={path === "/admin" || undefined}
        >
          <span>
            <LayoutGrid className="size-6" aria-hidden />
            <Badge n={waiting} />
          </span>
          <b>All</b>
        </button>
      </nav>
      <SaveNear key={path} />
      {open && (
        <AllSheet
          allowed={allowed}
          counts={counts}
          lately={lately().filter((id) => id !== here)}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

export const Badge = ({ n }: { n?: number }) =>
  n ? (
    <i className={s.count} aria-label={`${n} waiting`}>
      {n > 99 ? "99+" : n}
    </i>
  ) : null;

/** A tab has room for about a dozen letters. */
export const short = (label: string) =>
  label.replace(/^Jay's /, "").replace(/ (Corner|section|& .*|and .*)$/i, "");
