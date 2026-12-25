"use client";

import { useEffect, useRef, useState } from "react";
import {
  Clapperboard,
  Copy,
  Download,
  FileArchive,
  Share2,
  X,
} from "lucide-react";
import { saveFile, shareFile } from "@/features/share/only";
import { said } from "../said";
import s from "./Panels.module.css";

/** One file of a post: ready to save, still being made, or not made. */
export type Item = {
  id: string;
  label: string;
  size?: string;
  state: "ready" | "making" | "failed";
  /** Why it isn't there, when "Not made" isn't it. */
  say?: string;
  /** 0 to 1 while it is being made. */
  p?: number;
  /** A picture or clip to show; without one the shape is drawn. */
  url?: string;
  video?: boolean;
  /** Ready on the server: a still to stand in for it (the clip itself is only fetched to be saved). */
  poster?: string;
  ar: number;
  get: () => Promise<File>;
  again?: () => void;
};

/** A finished (or nearly finished) post: its files, its words, and everything in one go. */
export default function PackCard({
  title,
  name,
  caption,
  items,
  hint,
  keep,
  onDrop,
}: {
  title: string;
  /** For file names. */
  name: string;
  caption?: string;
  items: Item[];
  hint?: string;
  /** Files on the server go after two hours unless they are kept. */
  keep?: { on: boolean; toggle: () => void };
  onDrop: () => void;
}) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const ready = items.filter((i) => i.state === "ready");
  const all = ready.length === items.length;
  const work = async (what: () => Promise<string | void>) => {
    setBusy(true);
    setNote("");
    try {
      setNote((await what()) || "");
    } catch (e) {
      setNote(said(e, "That didn't work. Try again."));
    }
    setBusy(false);
  };
  const copy = () =>
    work(async () => {
      await navigator.clipboard.writeText(caption ?? "");
      return "Caption copied.";
    });
  // Each file is fetched once: a phone only opens its share menu right after a tap, so a second tap
  // has to find everything already here.
  const got = useRef(new Map<string, File>());
  const file = async (i: Item) => {
    const f = got.current.get(i.id) ?? (await i.get());
    got.current.set(i.id, f);
    return f;
  };
  const files = () => Promise.all(ready.map(file));
  const everything = () =>
    work(async () => {
      const got = await files();
      if (got.length === 1 && !caption) return saveFile(got[0]);
      const { zip } = await import("@/lib/media/pack");
      const text = caption
        ? [new File([caption], "caption.txt", { type: "text/plain" })]
        : [];
      saveFile(
        new File([await zip([...got, ...text])], `${name}.zip`, {
          type: "application/zip",
        }),
      );
    });
  const share = () =>
    work(async () => {
      const got = await files();
      if (caption) await navigator.clipboard.writeText(caption).catch(() => {});
      if (got.length === 1)
        return shareFile(got[0], caption ? { text: caption } : {});
      if (!navigator.canShare?.({ files: got }))
        return "This browser can't share them together. Save everything instead.";
      try {
        await navigator.share({
          files: got,
          ...(caption ? { text: caption } : {}),
        });
        return caption ? "The caption is copied too, ready to paste." : "";
      } catch (e) {
        const n = (e as Error).name;
        if (n === "AbortError") return "";
        return n === "NotAllowedError"
          ? "Everything is here now. Tap Share once more."
          : "The share menu didn't open. Save everything, then share it from your files.";
      }
    });
  return (
    <section className={`panel ${s.pack}`} aria-label={title}>
      <header>
        <h3>
          {title}
          <small>
            {all
              ? items.length > 1
                ? `All ${items.length} ready`
                : "Ready"
              : `${ready.length} of ${items.length} ready`}
          </small>
        </h3>
        <button type="button" onClick={onDrop} aria-label={`Remove ${title}`}>
          <X size={17} aria-hidden />
        </button>
      </header>
      <ul className={s.tiles} data-one={items.length === 1 ? "" : undefined}>
        {items.map((i) => (
          <li key={i.id} data-state={i.state}>
            <div style={{ aspectRatio: String(i.ar) }}>
              {i.state === "ready" && i.url ? (
                i.video ? (
                  <Clip url={i.url} />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element -- a file just made on this device
                  <img src={i.url} alt={i.label} />
                )
              ) : i.state === "ready" ? (
                <>
                  {i.poster && (
                    // eslint-disable-next-line @next/next/no-img-element -- a file just made on this device
                    <img src={i.poster} alt="" data-behind="" />
                  )}
                  <Clapperboard size={26} aria-hidden />
                </>
              ) : i.state === "making" ? (
                <i
                  className={s.fill}
                  style={{ transform: `scaleY(${Math.max(0.03, i.p ?? 0)})` }}
                />
              ) : null}
              {i.state === "making" && (
                <em>{i.p ? `${Math.round(i.p * 100)}%` : "Waiting"}</em>
              )}
              {i.state === "failed" && <em>{i.say ?? "Not made"}</em>}
            </div>
            <b>{i.label}</b>
            {i.size && <small>{i.size}</small>}
            {i.state === "ready" ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => work(async () => saveFile(await file(i)))}
              >
                <Download size={15} aria-hidden />
                Save
              </button>
            ) : i.state === "failed" && i.again ? (
              <button type="button" onClick={i.again}>
                Try again
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      {caption && (
        <div className={s.said}>
          <p>{caption}</p>
          <button type="button" onClick={copy}>
            <Copy size={15} aria-hidden />
            Copy
          </button>
        </div>
      )}
      {ready.length > 0 && (
        <div className={s.go}>
          <button
            type="button"
            className={s.lit}
            disabled={busy || !ready.length}
            onClick={share}
          >
            <Share2 size={16} aria-hidden />
            Share{ready.length > 1 ? ` all ${ready.length}` : ""}
          </button>
          {(items.length > 1 || caption) && (
            <button type="button" disabled={busy} onClick={everything}>
              <FileArchive size={16} aria-hidden />
              {busy ? "Working…" : "Save everything"}
            </button>
          )}
          {keep && (
            <button type="button" aria-pressed={keep.on} onClick={keep.toggle}>
              {keep.on ? "Kept" : "Keep for later"}
            </button>
          )}
        </div>
      )}
      {hint && <p className={s.empty}>{hint}</p>}
      {note && (
        <p className={s.note} role="status">
          {note}
        </p>
      )}
    </section>
  );
}

/** A clip that plays without being asked, but only while it is on screen. */
function Clip({ url }: { url: string }) {
  const [el, setEl] = useState<HTMLVideoElement | null>(null);
  useEffect(() => {
    if (!el) return;
    const io = new IntersectionObserver(([e]) =>
      e.isIntersecting ? void el.play().catch(() => {}) : el.pause(),
    );
    io.observe(el);
    return () => io.disconnect();
  }, [el]);
  return <video ref={setEl} src={url} controls loop muted playsInline />;
}
