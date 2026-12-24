"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import type { Colors } from "@/lib/colors/pick";
import { Globe, tierColor } from "../Globe";
import type { Ready } from "./types";
import st from "../badges.module.css";
import s from "./news.module.css";

const Stage = dynamic(() => import("../Stage").then((m) => m.Stage), {
  ssr: false,
});
/** How long one stays up. Touching it holds it. */
const STAY = 8500;

/**
 * Common and rare badges: a small card comes up in the lower left corner and leaves by itself.
 * Three or more at once share one.
 */
export function Corner({
  badges,
  colors,
  onShow,
  onDone,
}: {
  badges: Ready[];
  colors?: Colors;
  onShow: (ids: string[]) => void;
  onDone: () => void;
}) {
  const [at, setAt] = useState(0);
  const [open, setOpen] = useState(false);
  const group = badges.length > 2;
  const b = badges[at];
  const next = () =>
    group || at === badges.length - 1 ? onDone() : setAt(at + 1);
  const show = useRef(onShow);
  useEffect(() => {
    show.current = onShow;
  }, [onShow]);
  const ids = (group ? badges : [b]).map((x) => x.id).join(" ");
  useEffect(() => show.current(ids.split(" ")), [ids]);
  if (open)
    return (
      <Stage
        badges={[{ ...b, grp: "", at: b.awarded_at }]}
        at={0}
        seals={b.sealed ? { [b.id]: b.sealed } : {}}
        colors={colors}
        onMove={() => {}}
        onClose={() => {
          setOpen(false);
          next();
        }}
      />
    );
  return (
    <Slab
      key={ids}
      list={group ? badges : [b]}
      colors={colors}
      onOpen={group ? null : () => setOpen(true)}
      onGone={next}
    />
  );
}

function Slab({
  list,
  colors,
  onOpen,
  onGone,
}: {
  list: Ready[];
  colors?: Colors;
  /** One badge opens on the stage; several lead to the shelf. */
  onOpen: (() => void) | null;
  onGone: () => void;
}) {
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  const time = useRef<HTMLSpanElement>(null);
  const left = useRef<Animation | null>(null);
  const drag = useRef({ x: 0, by: 0, on: false });
  const gone = useRef(false);
  const b = list[0];
  const many = list.length > 1;

  const leave = (to = -1) => {
    if (gone.current) return;
    gone.current = true;
    const el = box.current;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const by = drag.current.by;
    const a = el?.animate(
      [
        { transform: `translateX(${by}px)`, opacity: 1 },
        {
          transform: calm ? "none" : `translateX(${to * 120}%)`,
          opacity: 0,
        },
      ],
      { duration: 300, easing: "ease-in", fill: "forwards" },
    );
    if (a) a.onfinish = onGone;
    else onGone();
  };
  const bye = useRef(leave);
  useEffect(() => {
    bye.current = leave;
  });
  useEffect(() => {
    // The line under it is its clock.
    const a = time.current!.animate(
      [{ transform: "scaleX(1)" }, { transform: "scaleX(0)" }],
      { duration: STAY, easing: "linear", fill: "forwards" },
    );
    a.onfinish = () => bye.current();
    left.current = a;
    return () => a.cancel();
  }, []);

  const hold = {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      left.current?.pause();
      drag.current = { x: e.clientX, by: 0, on: true };
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const d = drag.current;
      if (!d.on) return;
      d.by = e.clientX - d.x;
      if (Math.abs(d.by) > 6) {
        e.currentTarget.setPointerCapture(e.pointerId);
        box.current!.style.transform = `translateX(${d.by}px)`;
      }
    },
    onPointerUp: () => {
      const d = drag.current;
      d.on = false;
      if (Math.abs(d.by) > 64) return leave(Math.sign(d.by));
      box.current!.style.transform = "";
      left.current?.play();
    },
    onPointerCancel: () => {
      drag.current.on = false;
      drag.current.by = 0;
      box.current!.style.transform = "";
      left.current?.play();
    },
  };
  return (
    <div
      ref={box}
      className={s.corner}
      role="status"
      style={{ "--tier": tierColor(b.rarity, colors) } as React.CSSProperties}
      onPointerEnter={() => left.current?.pause()}
      onPointerLeave={() => !drag.current.on && left.current?.play()}
    >
      <button
        type="button"
        className={s.slab}
        data-many={many || undefined}
        {...hold}
        onClick={() => {
          if (Math.abs(drag.current.by) > 6) return;
          if (onOpen) onOpen();
          else {
            onGone();
            router.push("/profile");
          }
        }}
      >
        <span className={s.shine} aria-hidden>
          <i />
        </span>
        <span className={s.globes} aria-hidden>
          {list.slice(0, 3).map((x) => (
            <Globe
              key={x.id}
              badge={x}
              sealed={x.sealed}
              colors={colors}
              small
            />
          ))}
        </span>
        <span className={s.txt}>
          <span className={st.tier}>
            <i aria-hidden />
            {many ? "New badges" : `New ${b.rarity} badge`}
          </span>
          <b>{many ? `You earned ${list.length}` : b.name}</b>
          <small>
            {many
              ? "Tap to see them on your shelf"
              : b.description || "Tap to open it"}
          </small>
        </span>
        <span ref={time} className={s.time} aria-hidden />
      </button>
      <button
        type="button"
        className={s.bye}
        aria-label="Close"
        onClick={() => leave()}
      >
        <X aria-hidden />
      </button>
    </div>
  );
}
