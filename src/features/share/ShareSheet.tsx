"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Download, RotateCcw, Share2, Sparkles, X } from "lucide-react";
import { reportError } from "@/features/replay/report";
import {
  ONLY,
  OUTDATED,
  outdated,
  saveFile,
  shareFile,
  type Only,
} from "./only";
import s from "./ShareSheet.module.css";

export type SheetProps = {
  /** Draws the picture: the designed card, or (`plain`) only the map or the data and its key. */
  make: (plain: boolean) => Promise<Blob>;
  /** What the plain one is. */
  only: Only;
  file: string;
  title: string;
  /** Words that go along with the designed card (a whole story). */
  text?: string;
  /** Which one was tapped. */
  plain: boolean;
  onClose: () => void;
};

type Which = "card" | "plain";
type Pic = { blob: Blob; url: string };
type State = "making" | "failed" | "outdated" | Pic;

/** Longest a picture may take before the sheet says so and offers another try. */
const LIMIT_MS = 75_000;

/**
 * The share sheet every picture share opens (W18). A phone only opens its share menu within a
 * few seconds of a tap, and a picture drawn from a map often takes longer, so the old one-tap
 * buttons went dark and came back with nothing. Here the picture is drawn first and shown;
 * Share and Save then act on a finished file, each with its own tap. Both versions stay ready
 * while the sheet is open, and a picture that can't be made says so.
 */
export default function ShareSheet({
  make,
  only,
  file,
  title,
  text,
  plain: first,
  onClose,
}: SheetProps) {
  const box = useRef<HTMLDialogElement>(null);
  const [which, setWhich] = useState<Which>(first ? "plain" : "card");
  const [pics, setPics] = useState<Partial<Record<Which, State>>>({});
  const [size, setSize] = useState("");
  const [slow, setSlow] = useState(false);
  const [note, setNote] = useState("");
  const latest = useRef(make);
  useEffect(() => {
    latest.current = make;
  });
  // One at a time: two off-screen maps at once is too much for a phone.
  const line = useRef<Promise<unknown>>(Promise.resolve());
  const open = useRef(false);
  const urls = useRef<string[]>([]);

  const draw = useCallback((w: Which) => {
    setPics((p) => ({ ...p, [w]: "making" }));
    const put = (v: State) => setPics((p) => ({ ...p, [w]: v }));
    line.current = line.current.then(async () => {
      if (!open.current) return;
      let timer = 0;
      try {
        const blob = await Promise.race([
          latest.current(w === "plain"),
          new Promise<never>((_, no) => {
            timer = window.setTimeout(
              () => no(new Error("took too long to draw")),
              LIMIT_MS,
            );
          }),
        ]);
        if (!open.current) return;
        const url = URL.createObjectURL(blob);
        urls.current.push(url);
        put({ blob, url });
      } catch (e) {
        if (!open.current) return;
        if (outdated(e)) return put("outdated");
        // To the admin's Error inbox: a share that fails is never silent again.
        reportError(e, { source: `share picture (${w})` });
        put("failed");
      } finally {
        clearTimeout(timer);
      }
    });
  }, []);

  const begun = useRef(false);
  useEffect(() => {
    open.current = true;
    const d = box.current!;
    if (!d.open) d.showModal();
    if (!begun.current) {
      begun.current = true;
      // Out of the effect: the first picture starts once the sheet is on screen.
      requestAnimationFrame(() => draw(first ? "plain" : "card"));
    }
    const made = urls.current;
    const root = document.documentElement;
    const was = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      open.current = false;
      root.style.overflow = was;
      // Let the pictures go once the sheet has slid away.
      setTimeout(() => {
        if (!open.current) made.splice(0).forEach(URL.revokeObjectURL);
      }, 1000);
    };
  }, [draw, first]);

  const now = pics[which];
  const pic = typeof now === "object" ? now : null;
  const making = !pic && now !== "failed" && now !== "outdated";
  useEffect(() => {
    if (!making) return;
    const t = setTimeout(() => setSlow(true), 7000);
    return () => {
      clearTimeout(t);
      setSlow(false);
    };
  }, [making, which]);

  const pick = (w: Which) => {
    if (w === which) return;
    setWhich(w);
    setNote("");
    setSize("");
    if (!pics[w]) draw(w);
  };
  const theFile = () =>
    new File([pic!.blob], `${file}${which === "plain" ? `-${only}` : ""}.png`, {
      type: "image/png",
    });
  const share = async () => {
    setNote("");
    setNote(
      await shareFile(
        theFile(),
        which === "plain"
          ? {}
          : text
            ? { title, text }
            : { title, url: location.href.split("#")[0] },
      ),
    );
  };
  const save = async () => {
    saveFile(theFile());
    const words =
      which === "card" &&
      text &&
      (await navigator.clipboard?.writeText(text).then(
        () => true,
        () => false,
      ));
    setNote(
      words
        ? "Saved, and the story text is copied to paste with it."
        : "Saved to your device.",
    );
  };
  const close = () => box.current?.close();
  // Taps in the sheet are its own: the page under it (a swipe, a map) never hears them.
  const mine = (e: React.SyntheticEvent) => e.stopPropagation();
  const { name, what, Icon } = ONLY[only];

  return createPortal(
    <dialog
      ref={box}
      className={s.sheet}
      aria-label={`Share ${title}`}
      onClose={onClose}
      onPointerDown={mine}
      onTouchStart={mine}
      onKeyDown={mine}
      onClick={(e) => {
        mine(e);
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className={s.body}>
        <header className={s.top}>
          <h2>
            <small>Share or save</small>
            {title}
          </h2>
          <button type="button" onClick={close} aria-label="Close">
            <X aria-hidden />
          </button>
        </header>

        <div className={s.pick} role="group" aria-label="Which picture">
          <i data-at={which} aria-hidden />
          <button
            type="button"
            aria-pressed={which === "card"}
            onClick={() => pick("card")}
          >
            <Sparkles aria-hidden /> Full card
          </button>
          <button
            type="button"
            aria-pressed={which === "plain"}
            onClick={() => pick("plain")}
          >
            <Icon aria-hidden /> {name}
          </button>
        </div>

        <div className={s.stage} aria-busy={making}>
          {pic ? (
            // eslint-disable-next-line @next/next/no-img-element -- a local preview of the picture just made
            <img
              key={pic.url}
              src={pic.url}
              alt={which === "plain" ? `Only ${what}` : `The ${title} card`}
              onLoad={(e) =>
                setSize(
                  `${e.currentTarget.naturalWidth} × ${e.currentTarget.naturalHeight} · ${(pic.blob.size / 1048576).toFixed(1)} MB`,
                )
              }
            />
          ) : making ? (
            <div className={s.plate} data-tall={which === "card" || undefined}>
              <span aria-hidden />
              <b role="status">
                {which === "plain" ? `Drawing ${what}…` : "Drawing the card…"}
                <small>
                  {slow
                    ? "Still going. Big maps take a few more seconds."
                    : "Full size, straight from the live data."}
                </small>
              </b>
            </div>
          ) : (
            <div className={s.sorry} role="alert">
              <p>
                {now === "outdated"
                  ? OUTDATED
                  : "This picture didn't finish. Check your connection and try again."}
              </p>
              <button
                type="button"
                className={s.act}
                onClick={() =>
                  now === "outdated" ? location.reload() : draw(which)
                }
              >
                <RotateCcw aria-hidden />
                {now === "outdated" ? "Reload the page" : "Try again"}
              </button>
            </div>
          )}
        </div>
        <p className={s.note} role="status">
          {note || (pic ? size : " ")}
        </p>

        <div className={s.acts}>
          <button
            type="button"
            className={s.act}
            data-main
            disabled={!pic}
            onClick={share}
          >
            <Share2 aria-hidden /> Share
          </button>
          <button
            type="button"
            className={s.act}
            disabled={!pic}
            onClick={save}
          >
            <Download aria-hidden /> Save
          </button>
        </div>
      </div>
    </dialog>,
    document.body,
  );
}
