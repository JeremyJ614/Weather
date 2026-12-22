"use client";

import { useState, type ComponentType } from "react";
import { Download, Share2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ONLY, OUTDATED, outdated, type Only } from "./only";
import type { SheetProps } from "./ShareSheet";

/** Buttons under a page's content, the lit ones under a national map, or a pair on a live map. */
type Look = "page" | "lit" | "map" | "corner";

const LOOK: Record<Exclude<Look, "lit">, string> = {
  page: "min-h-10 gap-2 px-3 text-sm",
  map: "min-h-9 gap-1.5 bg-bg/80 px-2.5 text-xs backdrop-blur",
  corner:
    "relative min-h-9 min-w-11 gap-1.5 bg-bg/80 px-2.5 text-xs backdrop-blur after:absolute after:-inset-0.5",
};

/**
 * A picture's two ways out (W18): the designed card, and the map or the data by itself. Each
 * opens the share sheet, which draws the picture and then offers Share and Save. `make` draws it
 * (load the card code inside it, so a page carries none of it until someone taps).
 */
export function CardButtons({
  make,
  only = "map",
  file,
  title,
  text,
  label = "Share card",
  look = "page",
  off,
  className = "",
}: {
  make: SheetProps["make"];
  only?: Only;
  file: string;
  title: string;
  text?: string;
  /** The first button's words. */
  label?: string;
  look?: Look;
  /** Nothing to draw yet. */
  off?: boolean;
  className?: string;
}) {
  const [Sheet, setSheet] = useState<ComponentType<SheetProps> | null>(null);
  const [plain, setPlain] = useState<boolean | null>(null);
  const [wait, setWait] = useState(false);
  const [note, setNote] = useState("");
  const show = async (p: boolean) => {
    setNote("");
    if (!Sheet) {
      setWait(true);
      try {
        const { default: S } = await import("./ShareSheet");
        setSheet(() => S);
      } catch (e) {
        return setNote(
          outdated(e)
            ? OUTDATED
            : "That didn't open. Check your connection and try again.",
        );
      } finally {
        setWait(false);
      }
    }
    setPlain(p);
  };
  const lit = look === "lit";
  const words = look === "corner" ? "sr-only sm:not-sr-only" : "";
  return (
    <div
      className={`flex flex-wrap ${lit ? "gap-2.5" : look === "page" ? "gap-2" : "gap-1.5"} ${className}`}
    >
      {([false, true] as const).map((p) => {
        const inside = (
          <>
            {p ? (
              <Download
                className={`size-4 ${lit ? "" : "text-accent"}`}
                aria-hidden
              />
            ) : (
              <Share2
                className={`size-4 ${lit ? "" : "text-accent"}`}
                aria-hidden
              />
            )}
            <span className={words}>{p ? ONLY[only].name : label}</span>
          </>
        );
        return lit ? (
          <Button
            key={String(p)}
            onClick={() => show(p)}
            disabled={off || wait}
          >
            {inside}
          </Button>
        ) : (
          <button
            key={String(p)}
            type="button"
            onClick={() => show(p)}
            disabled={off || wait}
            className={`inline-flex items-center justify-center rounded-xl border border-line font-bold text-text disabled:opacity-60 ${LOOK[look]}`}
          >
            {inside}
          </button>
        );
      })}
      {note && (
        <p
          role="alert"
          className="basis-full rounded-lg bg-bg/80 px-2 py-1 text-xs text-muted"
        >
          {note}
        </p>
      )}
      {Sheet && plain !== null && (
        <Sheet
          make={make}
          only={only}
          file={file}
          title={title}
          text={text}
          plain={plain}
          onClose={() => setPlain(null)}
        />
      )}
    </div>
  );
}
