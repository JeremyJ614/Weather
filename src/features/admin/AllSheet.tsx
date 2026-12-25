"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { Pin, PinOff, Search } from "lucide-react";
import { NavIcon } from "@/components/NavIcon";
import { ADMIN_DESC } from "@/lib/admin/descriptions";
import { ADMIN_GROUPS } from "@/lib/admin/sections";
import { Badge, type Counts } from "./AdminBar";
import { MOST, openTo, pin, pinned, raw, watch } from "./pins";
import { Sheet } from "./Sheet";
import s from "./Admin.module.css";

/** Every admin section in thumb reach: the ones opened lately, a search, and the two tabs' choice. */
export default function AllSheet({
  allowed,
  counts,
  lately,
  onClose,
}: {
  allowed: string[] | null;
  counts: Counts;
  lately: string[];
  onClose: () => void;
}) {
  useSyncExternalStore(watch, raw, () => "");
  const [q, setQ] = useState("");
  const [picking, setPicking] = useState(false);
  const tabs = pinned();
  const all = openTo(allowed);
  const needle = q.trim().toLowerCase();
  const found = all.filter(
    (x) =>
      !needle ||
      `${x.label} ${ADMIN_DESC[x.id] ?? ""}`.toLowerCase().includes(needle),
  );
  const tile = (x: (typeof all)[number]) => {
    const on = tabs.includes(x.id);
    const inside = (
      <>
        <span>
          <NavIcon name={x.icon} className="size-6" />
          <Badge n={counts[x.id as keyof Counts]} />
          {picking && on && <Pin className={s.pinned} aria-hidden />}
        </span>
        <b>{x.label}</b>
      </>
    );
    return (
      <li key={x.id}>
        {picking ? (
          <button type="button" aria-pressed={on} onClick={() => pin(x.id)}>
            {inside}
          </button>
        ) : (
          <Link href={x.href!} onClick={onClose}>
            {inside}
          </Link>
        )}
      </li>
    );
  };
  const recent = lately.flatMap((id) => all.find((x) => x.id === id) ?? []);
  return (
    <Sheet
      title={picking ? `Pick your ${MOST} tabs` : "Admin"}
      onClose={onClose}
    >
      <div className={s.scroll}>
        {!needle && !picking && recent.length > 0 && (
          <section>
            <h3>Lately</h3>
            <ul className={s.tiles}>{recent.slice(0, 4).map(tile)}</ul>
          </section>
        )}
        {ADMIN_GROUPS.map((g) => {
          const of = found.filter((x) => x.group === g.id);
          return (
            of.length > 0 && (
              <section key={g.id}>
                <h3>{g.label}</h3>
                <ul className={s.tiles}>{of.map(tile)}</ul>
              </section>
            )
          );
        })}
        {!found.length && <p className={s.none}>Nothing matches “{q}”.</p>}
      </div>
      <footer className={s.foot}>
        <label>
          <Search aria-hidden />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Find a section"
            aria-label="Find a section"
            enterKeyHint="search"
          />
        </label>
        <button
          type="button"
          aria-pressed={picking}
          aria-label={picking ? "Done picking tabs" : "Pick your tabs"}
          onClick={() => setPicking(!picking)}
        >
          {picking ? <PinOff aria-hidden /> : <Pin aria-hidden />}
        </button>
      </footer>
    </Sheet>
  );
}
