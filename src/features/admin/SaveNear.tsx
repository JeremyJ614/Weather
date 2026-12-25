"use client";

import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import s from "./Admin.module.css";

const FIELD =
  'input:not([type="hidden"], [type="search"], [name="q"]), select, textarea, [role="switch"], [role="radio"], [role="checkbox"], [aria-pressed]';

const words = (b: HTMLButtonElement) =>
  b.textContent?.trim().slice(0, 30) || "Save";

/** A form that looks something up has nothing to save. */
const saves = (f: HTMLFormElement) => {
  const to = f.getAttribute("action");
  return (
    f.getAttribute("method")?.toLowerCase() !== "get" &&
    (!to || to.startsWith("javascript:")) &&
    !f.closest('[role="dialog"]')
  );
};

/**
 * On a phone, a form's Save is often far below what was just changed. Once something in a form
 * changes and its Save is off the screen, the same button waits above the tabs (upgrade 11.1).
 * It works for every admin form; none of them has to know.
 */
export function SaveNear() {
  const [save, setSave] = useState<{
    b: HTMLButtonElement;
    label: string;
  } | null>(null);
  useEffect(() => {
    let eye: IntersectionObserver | null = null;
    let on: HTMLButtonElement | null = null;
    let t = 0;
    const drop = () => {
      clearTimeout(t);
      eye?.disconnect();
      eye = on = null;
      setSave(null);
    };
    const changed = (e: Event) => {
      const el = e.target instanceof Element ? e.target.closest(FIELD) : null;
      const form = el?.closest("form");
      if (!form || !saves(form)) return;
      const b = [
        ...form.querySelectorAll<HTMLButtonElement>('button[type="submit"]'),
      ].at(-1);
      if (!b || b === el) return;
      // The form answers first: a count on its button, or nothing left to save.
      clearTimeout(t);
      t = window.setTimeout(() => {
        if (b.disabled || !b.isConnected) return drop();
        if (on === b) {
          setSave((was) => was && { b, label: words(b) });
          return;
        }
        eye?.disconnect();
        on = b;
        eye = new IntersectionObserver(
          ([x]) => setSave(x.isIntersecting ? null : { b, label: words(b) }),
          { rootMargin: "0px 0px -84px" },
        );
        eye.observe(b);
      }, 80);
    };
    document.addEventListener("input", changed);
    document.addEventListener("click", changed);
    document.addEventListener("submit", drop, true);
    return () => {
      drop();
      document.removeEventListener("input", changed);
      document.removeEventListener("click", changed);
      document.removeEventListener("submit", drop, true);
    };
  }, []);
  if (!save) return null;
  return (
    <button
      type="button"
      className={s.near}
      onClick={() => save.b.form?.requestSubmit(save.b)}
    >
      <Check aria-hidden />
      {save.label}
    </button>
  );
}
