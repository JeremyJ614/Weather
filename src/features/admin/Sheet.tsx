"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import s from "./Admin.module.css";

/** A sheet that comes up from the bottom of a phone and sits in the middle of a wide screen. */
export function Sheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const box = useRef<HTMLDialogElement>(null);
  const from = useRef<number | null>(null);
  const pull = (y: number | null) => {
    const el = box.current?.firstElementChild as HTMLElement | null;
    el?.toggleAttribute("data-live", y !== null);
    el?.style.setProperty("--drag", `${Math.max(0, y ?? 0)}px`);
  };
  useEffect(() => {
    const d = box.current!;
    if (!d.open) d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={box}
      className={s.sheet}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div>
        <header
          onPointerDown={(e) => {
            if ((e.target as Element).closest("button")) return;
            from.current = e.clientY;
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) =>
            from.current !== null && pull(e.clientY - from.current)
          }
          onPointerUp={(e) => {
            const by = from.current === null ? 0 : e.clientY - from.current;
            from.current = null;
            if (by > 90) onClose();
            else pull(null);
          }}
          onPointerCancel={() => {
            from.current = null;
            pull(null);
          }}
        >
          <h2>{title}</h2>
          <button type="button" aria-label="Close" onClick={onClose}>
            <X aria-hidden />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
