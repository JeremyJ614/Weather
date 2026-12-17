"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Maximize2 } from "lucide-react";
import { FITS, type FitId } from "@/lib/tv/fits";
import s from "./ScreenTabs.module.css";

type Tab = { label: string; src: string; fit: FitId };

const still = () => () => {};

const hashOf = (t: Tab, i: number) =>
  `${i + 1}-${t.label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`.replace(
    /-+$/,
    "",
  );

/**
 * A screen page's subtabs. Only the open tab's screen runs (each is a live map), so a page of
 * many screens costs a phone no more than one; the tab rides in the address hash.
 */
export function ScreenTabs({ tabs }: { tabs: Tab[] }) {
  const [cur, setCur] = useState(0);
  const [loaded, setLoaded] = useState("");
  // The frame mounts after hydration, so its load event is never missed.
  const live = useSyncExternalStore(
    still,
    () => true,
    () => false,
  );
  const box = useRef<HTMLDivElement>(null);
  const btns = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    const read = () => {
      const h = decodeURIComponent(location.hash.slice(1));
      const i = tabs.findIndex((t, n) => hashOf(t, n) === h);
      if (i >= 0) setCur(i);
    };
    read();
    addEventListener("hashchange", read);
    return () => removeEventListener("hashchange", read);
  }, [tabs]);

  const go = (i: number) => {
    const n = (i + tabs.length) % tabs.length;
    setCur(n);
    history.replaceState(null, "", `#${hashOf(tabs[n], n)}`);
    btns.current[n]?.focus();
  };

  const t = tabs[cur] ?? tabs[0];
  const shape = FITS.find((f) => f.id === t.fit) ?? FITS[0];
  const ar = shape.w / shape.h;
  const full = () => {
    const el = box.current;
    if (el && !document.fullscreenElement) void el.requestFullscreen?.();
    else void document.exitFullscreen?.();
  };

  return (
    <section className={s.wrap}>
      {tabs.length > 1 && (
        <div className={s.rail} role="tablist" aria-label="Screens">
          {tabs.map((x, i) => (
            <button
              key={`${i}-${x.src}`}
              ref={(el) => {
                btns.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`st-${i}`}
              aria-controls="st-panel"
              aria-selected={i === cur}
              tabIndex={i === cur ? 0 : -1}
              onClick={() => go(i)}
              onKeyDown={(e) => {
                if (e.key === "ArrowRight") go(i + 1);
                else if (e.key === "ArrowLeft") go(i - 1);
              }}
            >
              {x.label}
            </button>
          ))}
        </div>
      )}
      <div
        id="st-panel"
        role={tabs.length > 1 ? "tabpanel" : undefined}
        aria-labelledby={tabs.length > 1 ? `st-${cur}` : undefined}
        className={s.stage}
        style={{
          aspectRatio: `${shape.w} / ${shape.h}`,
          width: `min(100%, calc(70svh * ${ar.toFixed(4)}))`,
        }}
        ref={box}
      >
        {loaded !== t.src && (
          <p className={s.wait} aria-live="polite">
            Loading {t.label}
          </p>
        )}
        {live && (
          <iframe
            key={t.src}
            src={t.src}
            title={t.label}
            className={s.frame}
            data-on={loaded === t.src ? "" : undefined}
            allow="fullscreen"
            onLoad={() => setLoaded(t.src)}
          />
        )}
        <button
          type="button"
          className={s.full}
          onClick={full}
          aria-label="Full screen"
        >
          <Maximize2 aria-hidden />
        </button>
      </div>
    </section>
  );
}
