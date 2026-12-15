"use client";

import Link from "@/components/IntentLink";
import { useLayoutEffect, useRef, useState } from "react";
import { NavIcon } from "@/components/NavIcon";
import { href } from "@/lib/nav/registry";
import { Items, groupOf, single } from "./Items";
import l from "./LivingTabs.module.css";
import s from "./TabSheet.module.css";
import { toTabs } from "./TabSheet";
import type { MenuProps } from "./types";
import { useMenuNav } from "./useMenuNav";

/** What each icon acts out when its tab is chosen (one short move, played once per tap). */
export type Move =
  | "hop"
  | "drop"
  | "nod"
  | "flash"
  | "sweep"
  | "tilt"
  | "toss"
  | "spread"
  | "slide"
  | "pop";

const MOVES: Record<string, Move> = {
  House: "hop",
  Home: "hop",
  MapPin: "drop",
  Map: "drop",
  Users: "nod",
  CircleUser: "nod",
  UserRound: "nod",
  User: "nod",
  CloudLightning: "flash",
  Zap: "flash",
  Siren: "flash",
  Radar: "sweep",
  Satellite: "sweep",
  Telescope: "tilt",
  ScanEye: "tilt",
  GraduationCap: "toss",
  Shapes: "spread",
  Layers: "spread",
  LayoutGrid: "spread",
  Archive: "slide",
  Route: "slide",
};
export const moveFor = (icon: string): Move => MOVES[icon] ?? "pop";

/** Short names so the label fits beside the icon on a phone. */
const SHORT: Record<string, string> = {
  home: "Home",
  local: "Local",
  community: "Social",
  severe: "Severe",
  tools: "Tools",
  specialty: "Special",
  edu: "Learn",
  else: "More",
  account: "Me",
  more: "More",
};
export const shortName = (id: string, label: string) =>
  SHORT[id] ?? label.split(" ")[0].slice(0, 8);

function Glyph({ icon, move }: { icon: string; move: Move }) {
  if (move === "sweep")
    return (
      <svg viewBox="0 0 24 24" className={l.svg} aria-hidden>
        <g
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        >
          <circle cx="12" cy="12" r="9" />
          <circle cx="12" cy="12" r="4.5" opacity=".6" />
          <path className={l.arm} d="M12 12 L12 3.6" />
        </g>
        <circle cx="12" cy="12" r="1.6" fill="currentColor" />
      </svg>
    );
  return <NavIcon name={icon} className={l.svg} />;
}

export function LivingTabs({ groups, role }: MenuProps) {
  const { open, setOpen, path } = useMenuNav(role);
  const tabs = toTabs(groups);
  const fromPath = groupOf(groups, path)?.id;
  const [cur, setCur] = useState<string | null>(null);
  const [plays, setPlays] = useState(0);
  const refs = useRef<Record<string, HTMLElement | null>>({});
  const [cap, setCap] = useState({ x: 0, w: 0 });
  const [lw, setLw] = useState<Record<string, number>>({});
  const on =
    cur ??
    (fromPath &&
      tabs.find((t) => t.groups.some((g) => g.id === fromPath))?.key) ??
    null;
  const active = tabs.find((t) => t.key === cur);
  const sheetOpen = open && !!active;

  useLayoutEffect(() => {
    const place = () => {
      const el = on ? refs.current[on] : null;
      if (el) setCap({ x: el.offsetLeft + 3, w: el.offsetWidth - 6 });
      const next: Record<string, number> = {};
      for (const [k, node] of Object.entries(refs.current)) {
        const lab = node?.querySelector<HTMLElement>("[data-lab]");
        if (lab) next[k] = lab.offsetWidth;
      }
      setLw((p) =>
        Object.keys(next).every((k) => p[k] === next[k]) ? p : next,
      );
    };
    place();
    addEventListener("resize", place);
    return () => removeEventListener("resize", place);
  }, [on, tabs.length]);

  const choose = (key: string) => {
    setCur(key);
    setPlays((n) => n + 1);
  };

  return (
    <div data-menu-role={role} className={sheetOpen ? s.on : undefined}>
      <div className={s.scrim} onClick={() => setOpen(false)} />
      <div className={s.sheet} aria-hidden={!sheetOpen}>
        {active?.groups.map((g) => (
          <div key={g.id}>
            <p className={s.h}>{g.label}</p>
            <Items
              group={g}
              path={path}
              className={s.mi}
              tabbable={sheetOpen}
            />
          </div>
        ))}
      </div>
      <nav
        className={`${l.bar} fx-blur`}
        aria-label={role === "main" ? "Main menu" : "Second menu"}
        style={{ gridTemplateColumns: `repeat(${tabs.length}, 1fr)` }}
      >
        <span
          className={l.cap}
          style={{
            width: cap.w,
            transform: `translateX(${cap.x}px)`,
            opacity: on ? 1 : 0,
            ["--c" as string]: `var(--lv${
              Math.max(
                0,
                tabs.findIndex((t) => t.key === on),
              ) % 5
            })`,
          }}
        />
        {tabs.map((t, i) => {
          const one = t.groups.length === 1 ? single(t.groups[0]) : null;
          const isOn = on === t.key;
          const move = moveFor(t.icon);
          const body = (
            <>
              <span
                key={isOn ? `p${plays}` : "idle"}
                className={l.ic}
                data-move={isOn ? move : undefined}
              >
                <Glyph icon={t.icon} move={move} />
              </span>
              <span data-lab className={l.lab}>
                {shortName(t.key, t.label)}
              </span>
            </>
          );
          const common = {
            ref: (el: HTMLElement | null) => {
              refs.current[t.key] = el;
            },
            className: l.tb,
            "data-on": isOn ? "" : undefined,
            "aria-label": t.label,
            style: {
              ["--c" as string]: `var(--lv${i % 5})`,
              ["--lw" as string]: `${lw[t.key] ?? 36}px`,
            },
          };
          return one ? (
            <Link
              key={t.key}
              {...common}
              href={href(one)}
              aria-current={path === href(one) ? "page" : undefined}
              onClick={() => choose(t.key)}
            >
              {body}
            </Link>
          ) : (
            <button
              key={t.key}
              {...common}
              aria-pressed={cur === t.key && open}
              onClick={() => {
                const same = cur === t.key && open;
                choose(t.key);
                setOpen(!same);
              }}
            >
              {body}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
