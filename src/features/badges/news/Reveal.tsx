"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import type { Colors } from "@/lib/colors/pick";
import { orderFor, tierColor } from "../Globe";
import { nearPicture, stockPicture } from "../globe/pick";
import { skyWords } from "../globe/words";
import { useLive } from "../useLive";
import { shareWords, type Ready } from "./types";
import st from "../badges.module.css";
import s from "./news.module.css";

type Phase = "dark" | "lit" | "told";
const tierWord = (r: string) => r[0].toUpperCase() + r.slice(1);

/**
 * An epic or legendary badge arrives: a dark room, the globe only an outline, and then lightning
 * takes it. The storm inside wakes up, the room gets its light from it, and the name follows.
 * Tap to skip ahead. Weak phones get the same moment with nothing but fades, and so does
 * anybody who asked for less motion.
 */
export function Reveal({
  badges,
  colors,
  onShow,
  onDone,
  demo,
}: {
  badges: Ready[];
  colors?: Colors;
  /** Played for the owner in the badge workshop: nothing leads away from it. */
  demo?: boolean;
  onShow: (b: Ready) => void;
  onDone: () => void;
}) {
  const box = useRef<HTMLDialogElement>(null);
  const [at, setAt] = useState(0);
  const b = badges[at];
  useEffect(() => {
    const d = box.current!;
    const page = document.documentElement;
    const was = page.style.overflow;
    if (!d.open) d.showModal();
    // It opens by itself: no button should look picked.
    d.focus();
    page.style.overflow = "hidden";
    return () => {
      page.style.overflow = was;
    };
  }, []);
  return createPortal(
    <dialog
      ref={box}
      className={s.reveal}
      style={{ "--tier": tierColor(b.rarity, colors) } as React.CSSProperties}
      data-r={b.rarity}
      aria-label={`New ${b.rarity} badge: ${b.name}`}
      tabIndex={-1}
      onClose={onDone}
    >
      <Moment
        key={b.id}
        b={b}
        colors={colors}
        onShow={onShow}
        demo={demo}
        at={at + 1}
        of={badges.length}
        onNext={() =>
          at < badges.length - 1 ? setAt(at + 1) : box.current?.close()
        }
        onClose={() => box.current?.close()}
      />
    </dialog>,
    document.body,
  );
}

function Moment({
  b,
  colors,
  demo,
  at,
  of,
  onShow,
  onNext,
  onClose,
}: {
  b: Ready;
  colors?: Colors;
  demo?: boolean;
  at: number;
  of: number;
  onShow: (b: Ready) => void;
  onNext: () => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("dark");
  const [live, setLive] = useState(false);
  const cv = useRef<HTMLCanvasElement>(null);
  const flash = useRef<HTMLSpanElement>(null);
  const stand = useRef<HTMLDivElement>(null);
  const skip = useRef(() => {});
  const show = useRef(onShow);
  useEffect(() => {
    show.current = onShow;
  }, [onShow]);
  // The storm inside starts running once the sparks have died down.
  const { hold, room, scene } = useLive(
    JSON.stringify(orderFor(b, b.sealed, colors).order),
    setLive,
    phase === "told" ? 900 : null,
  );
  const src = b.pic ?? stockPicture(b) ?? nearPicture(b);

  useEffect(() => {
    show.current(b);
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const tier = document.documentElement.dataset.tier;
    let stop = () => {};
    let gone = false;
    const later: ReturnType<typeof setTimeout>[] = [];
    const after = (ms: number, f: () => void) =>
      later.push(setTimeout(() => !gone && f(), ms));

    const light = (n: number) => {
      if (!n) {
        setPhase("lit");
        after(380, () => setPhase("told"));
        navigator.vibrate?.([14, 50, 26]);
        stand.current?.animate(
          [
            { transform: "translateY(0) scale(1)" },
            { transform: "translateY(7px) scale(1.045, 0.975)", offset: 0.14 },
            { transform: "translateY(-5px) scale(0.99, 1.02)", offset: 0.42 },
            { transform: "translateY(0) scale(1)" },
          ],
          { duration: 620, easing: "ease-out" },
        );
      }
      flash.current?.animate([{ opacity: n ? 0.42 : 0.8 }, { opacity: 0 }], {
        duration: n ? 420 : 300,
        easing: "ease-out",
      });
    };
    const go = async () => {
      if (gone || skip.current === done) return;
      skip.current = done;
      if (calm || tier === "low") {
        if (!calm) light(0);
        else {
          setPhase("lit");
          after(200, () => setPhase("told"));
        }
        return;
      }
      const { strike } = await import("./bolt");
      const c = cv.current;
      const f = stand.current?.getBoundingClientRect();
      if (gone || !c || !f) return light(0);
      const w = c.clientWidth;
      const h = c.clientHeight;
      const big = b.rarity === "legendary";
      const high = tier === "high";
      const x = f.left + f.width / 2;
      stop = strike(c, {
        w,
        h,
        dpr: Math.min(devicePixelRatio || 1, high ? 2 : 1.5),
        // The crown of the gold stand reaches higher than the top of the others' glass.
        to: [x, f.top + f.height * (big ? 0.05 : 0.12)],
        from: [x + w * 0.2, -30],
        floor: f.top + f.height * 0.965,
        tint: getComputedStyle(c).getPropertyValue("--tier").trim(),
        sparks: high ? 90 : 50,
        dust: big ? (high ? 54 : 28) : 0,
        lit: light,
        done: () => {},
      });
    };
    const done = () => {};
    skip.current = go;
    after(calm ? 60 : 1250, go);
    return () => {
      gone = true;
      later.forEach(clearTimeout);
      stop();
    };
  }, [b]);

  const lit = phase !== "dark";
  const told = phase === "told";
  const share = shareWords(b);
  return (
    <div
      className={s.room}
      data-lit={lit || undefined}
      data-told={told || undefined}
      onClick={() => !lit && skip.current()}
    >
      <span className={s.glow} aria-hidden />
      <span ref={flash} className={s.flash} aria-hidden />
      {of > 1 && (
        <span className={s.count}>
          {at} of {of}
        </span>
      )}
      <button
        type="button"
        className={s.x}
        aria-label="Close"
        onClick={onClose}
      >
        <X aria-hidden />
      </button>
      <div className={s.set}>
        <div ref={stand} className={s.stand}>
          <div
            ref={scene}
            className={`${st.scene} ${s.glass}`}
            data-live={live || undefined}
            role="img"
            aria-label={`${b.name}: a ${b.rarity} globe`}
            tabIndex={live ? 0 : -1}
            {...hold}
          >
            <span ref={room} className={st.flash} aria-hidden />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt="" className={s.unlit} />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt="" className={s.litUp} />
          </div>
        </div>
        <div className={s.floor} aria-hidden>
          <span className={s.ring} />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt="" className={s.mirror} />
        </div>
      </div>
      <canvas ref={cv} className={s.bolt} aria-hidden />
      <div className={s.words} aria-live="polite">
        {told && (
          <>
            <span className={st.tier}>
              <i aria-hidden /> {tierWord(b.rarity)} badge
            </span>
            <h2
              aria-label={b.name}
              style={
                {
                  "--long": Math.max(...b.name.split(" ").map((w) => w.length)),
                } as React.CSSProperties
              }
            >
              {b.name.split(" ").map((w, i, all) => {
                const before = all.slice(0, i).join(" ").length;
                return (
                  <span key={i} aria-hidden>
                    {[...w].map((c, k) => (
                      <i
                        key={k}
                        style={{ "--i": before + k } as React.CSSProperties}
                      >
                        {c}
                      </i>
                    ))}
                  </span>
                );
              })}
            </h2>
            {b.description && <p>{b.description}</p>}
            <small>
              {[
                b.sealed &&
                  `Sealed at ${b.sealed.temp}°, ${skyWords(b.sealed).toLowerCase()}${b.sealed.place ? `, ${b.sealed.place}` : ""}`,
                share,
              ]
                .filter(Boolean)
                .map((x) => (
                  <span key={String(x)}>{x}</span>
                ))}
            </small>
          </>
        )}
      </div>
      <div className={s.acts} inert={!told}>
        <button type="button" onClick={onNext}>
          {at < of ? "Next badge" : "Done"}
        </button>
        <button
          type="button"
          data-main
          onClick={() => {
            onClose();
            if (!demo) router.push("/profile");
          }}
        >
          See it on my shelf
        </button>
      </div>
    </div>
  );
}
