"use client";

import { useRef, useState } from "react";
import { Gem, Plus, Trash2 } from "lucide-react";
import { Globe, orderFor, tierColor } from "@/features/badges/Globe";
import { ManyBar, SelectButton, Tick, useMany } from "@/features/admin/Many";
import { Sheet } from "@/features/admin/Sheet";
import { sceneFor, stockPicture } from "@/features/badges/globe/pick";
import { RARITIES, type Badge } from "@/lib/badges";
import type { Colors } from "@/lib/colors/pick";
import { deleteBadges, publishBadge } from "./actions";
import { Workshop, type Page } from "./Workshop";
import s from "./Workshop.module.css";

/** A badge's finished pictures, large and small, painted on this device. */
const finishedFor = async (b: Badge, colors: Colors) =>
  (await import("@/features/badges/globe/maker")).finishedPictures(
    orderFor(b, null, colors).order,
  );

/** Admin → Badges: every badge on its shelf, and the workshop where they are made. */
export function BadgeRoom({
  list,
  held,
  members,
  colors,
  pages,
}: {
  list: Badge[];
  held: Record<string, number>;
  members: number;
  colors: Colors;
  pages: Page[];
}) {
  const [on, setOn] = useState<Badge | "new" | null>(null);
  const top = useRef<HTMLDivElement>(null);
  const many = useMany(list.map((b) => b.id));
  const [tiers, setTiers] = useState(false);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const picked = list.filter((b) => many.has(b.id));

  // A badge's finished picture wears its tier, so each one is painted again before it is saved.
  const retier = async (rarity: string) => {
    setErr("");
    setTiers(false);
    const go = picked.filter((b) => b.rarity !== rarity);
    let bad = 0;
    for (const [i, b] of go.entries()) {
      setBusy(`Moving ${i + 1} of ${go.length}…`);
      const look = { ...b, rarity };
      const fd = new FormData();
      for (const [k, v] of Object.entries({
        id: b.id,
        name: b.name,
        description: b.description,
        icon: b.icon,
        rarity,
        grp: b.grp,
        scene: sceneFor(b),
        metric: b.rule_metric ?? "",
        goal: String(b.rule_goal ?? ""),
      }))
        fd.set(k, v);
      if (!stockPicture(look)) {
        const pics = await finishedFor(look, colors).catch(() => null);
        if (pics) {
          fd.set("big", pics[0], "big.webp");
          fd.set("small", pics[1], "small.webp");
        }
      }
      const r = await publishBadge(fd).catch(() => ({ error: "lost" }));
      if ("error" in r) bad++;
    }
    setBusy("");
    if (bad) setErr(`${bad} couldn't be moved. Try those again.`);
    many.stop();
  };
  const remove = async () => {
    const people = picked.reduce((a, b) => a + (held[b.id] ?? 0), 0);
    const n = picked.length;
    if (
      !confirm(
        `Delete ${n === 1 ? picked[0].name : `${n} badges`}?${people ? ` Members lose ${people === 1 ? "the one" : `the ${people}`} they earned.` : ""} This can't be undone.`,
      )
    )
      return;
    setBusy("Deleting…");
    const r = await deleteBadges(many.ids).catch(() => ({
      error: "They couldn't be deleted. Try again.",
    }));
    setBusy("");
    if (r.error) setErr(r.error);
    else many.stop();
  };
  const open = (b: Badge | "new" | null) => {
    setOn(b);
    requestAnimationFrame(() =>
      top.current?.scrollIntoView({ block: "start" }),
    );
  };
  return (
    <div ref={top} className={s.room}>
      {on ? (
        <Workshop
          key={on === "new" ? "new" : on.id}
          badge={on === "new" ? undefined : on}
          list={list}
          members={members}
          colors={colors}
          pages={pages}
          onClose={() => open(null)}
        />
      ) : (
        <>
          <button type="button" className={s.make} onClick={() => open("new")}>
            <Plus aria-hidden />
            <span>
              <b>Make a new badge</b>
              <small>Its storm, its tier, and what earns it</small>
            </span>
          </button>
          <div className={s.pickHead}>
            <p role={err ? "alert" : "status"}>
              {err || busy || "Hold a badge to pick several."}
            </p>
            <SelectButton many={many} />
          </div>
          {[...RARITIES].reverse().map((r) => {
            const of = list.filter((b) => b.rarity === r);
            if (!of.length) return null;
            return (
              <section
                key={r}
                style={
                  { "--tier": tierColor(r, colors) } as React.CSSProperties
                }
              >
                <h2 className={s.tier}>
                  <i aria-hidden /> {r[0].toUpperCase() + r.slice(1)}
                  <small>{of.length}</small>
                </h2>
                <ul className={s.shelf}>
                  {of.map((b) => (
                    <li key={b.id}>
                      <BadgeButton
                        picking={many.on}
                        on={many.has(b.id)}
                        onOpen={() => open(b)}
                        onHold={() => many.start(b.id)}
                        onPick={() => many.toggle(b.id)}
                      >
                        <Globe badge={b} colors={colors} small />
                        <b>{b.name.replace(/-/g, "\u2011")}</b>
                        <small>
                          {held[b.id]
                            ? `${held[b.id]} of ${members} have it`
                            : "Nobody yet"}
                        </small>
                      </BadgeButton>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
          <ManyBar many={many} one="badge" busy={!!busy}>
            <button type="button" onClick={() => setTiers(true)}>
              <Gem aria-hidden />
              Tier
            </button>
            <button type="button" data-tone="bad" onClick={remove}>
              <Trash2 aria-hidden />
              Delete
            </button>
          </ManyBar>
          {tiers && (
            <Sheet
              title={`Move ${many.ids.length === 1 ? "it" : `${many.ids.length} badges`} to`}
              onClose={() => setTiers(false)}
            >
              <div className={s.move}>
                {RARITIES.map((r) => (
                  <button
                    key={r}
                    type="button"
                    style={
                      { "--tier": tierColor(r, colors) } as React.CSSProperties
                    }
                    onClick={() => void retier(r)}
                  >
                    <i aria-hidden /> {r[0].toUpperCase() + r.slice(1)}
                  </button>
                ))}
              </div>
            </Sheet>
          )}
        </>
      )}
    </div>
  );
}

/** A badge on its shelf: a tap opens it, holding it starts picking several. */
function BadgeButton({
  picking,
  on,
  onOpen,
  onHold,
  onPick,
  children,
}: {
  picking: boolean;
  on: boolean;
  onOpen: () => void;
  onHold: () => void;
  onPick: () => void;
  children: React.ReactNode;
}) {
  const t = useRef(0);
  const held = useRef(false);
  const stop = () => clearTimeout(t.current);
  return (
    <button
      type="button"
      role={picking ? "checkbox" : undefined}
      aria-checked={picking ? on : undefined}
      data-off={(picking && !on) || undefined}
      onPointerDown={(e) => {
        held.current = false;
        if (picking || e.pointerType === "mouse") return;
        t.current = window.setTimeout(() => {
          held.current = true;
          navigator.vibrate?.(12);
          onHold();
        }, 480);
      }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(e) => held.current && e.preventDefault()}
      onClick={() => {
        if (held.current) held.current = false;
        else if (picking) onPick();
        else onOpen();
      }}
    >
      {picking && (
        <em>
          <Tick on={on} />
        </em>
      )}
      {children}
    </button>
  );
}
