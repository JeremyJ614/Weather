"use client";

import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Play, X } from "lucide-react";
import type { Pic } from "@/lib/pages/blocks";
import s from "./Blocks.module.css";

/** Pictures side by side or in a strip. Tap one for the large view; swipe there for the next. */
export function Gallery({ pics, strip }: { pics: Pic[]; strip: boolean }) {
  const [at, setAt] = useState<number | null>(null);
  const box = useRef<HTMLDialogElement>(null);
  const from = useRef(0);
  const go = (n: number) =>
    setAt((i) => ((i ?? 0) + n + pics.length) % pics.length);
  const open = (i: number) => {
    setAt(i);
    box.current?.showModal();
  };
  return (
    <>
      <ul className={strip ? s.strip : s.gallery}>
        {pics.map((p, i) => (
          <li key={i}>
            <button
              type="button"
              aria-label={
                p.alt ? `See larger: ${p.alt}` : "See this picture larger"
              }
              onClick={() => open(i)}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- resized WebP from our bucket */}
              <img src={p.src} alt={p.alt} loading="lazy" decoding="async" />
            </button>
          </li>
        ))}
      </ul>
      <dialog
        ref={box}
        className={s.big}
        aria-label="Picture"
        onClose={() => setAt(null)}
        onClick={(e) =>
          !(e.target as Element).closest("button, img") && box.current?.close()
        }
        onPointerDown={(e) => (from.current = e.clientX)}
        onPointerUp={(e) => {
          const by = e.clientX - from.current;
          if (Math.abs(by) > 60 && pics.length > 1) go(by < 0 ? 1 : -1);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") go(1);
          if (e.key === "ArrowLeft") go(-1);
        }}
      >
        {at !== null && (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element -- resized WebP from our bucket */}
            <img
              key={at}
              src={pics[at].src}
              alt={pics[at].alt}
              draggable={false}
            />
            {pics[at].alt && <p>{pics[at].alt}</p>}
          </>
        )}
        <button
          type="button"
          aria-label="Close"
          onClick={() => box.current?.close()}
        >
          <X aria-hidden />
        </button>
        {pics.length > 1 && (
          <>
            <button type="button" aria-label="Before" onClick={() => go(-1)}>
              <ChevronLeft aria-hidden />
            </button>
            <button type="button" aria-label="Next" onClick={() => go(1)}>
              <ChevronRight aria-hidden />
            </button>
          </>
        )}
      </dialog>
    </>
  );
}

/** YouTube's own player comes only when it is tapped; before that it is one picture. */
export function Video({ id, cap }: { id: string; cap: string }) {
  const [on, setOn] = useState(false);
  return (
    <figure className={s.video}>
      <div>
        {on ? (
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1`}
            title={cap || "Video"}
            allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen"
            allowFullScreen
          />
        ) : (
          <button
            type="button"
            aria-label={cap ? `Play: ${cap}` : "Play the video"}
            onClick={() => setOn(true)}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- YouTube's own preview picture */}
            <img
              src={`https://i.ytimg.com/vi/${id}/hqdefault.jpg`}
              alt=""
              loading="lazy"
            />
            <span>
              <Play aria-hidden />
            </span>
          </button>
        )}
      </div>
      {cap && <figcaption>{cap}</figcaption>}
    </figure>
  );
}
