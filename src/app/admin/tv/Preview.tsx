"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import {
  SIZES,
  type SizeId,
  type SlotId,
  type TvSettings,
  type TvView,
} from "@/lib/tv/settings";
import type { LayoutReport } from "@/features/tv/Tv";
import s from "./TvAdmin.module.css";

export type PreviewEvent =
  | { t: "ready" }
  | { t: "size"; size: SizeId }
  | { t: "select"; id: string }
  | { t: "pos"; id: string; x: number; y: number }
  | { t: "slot"; id: string; slot: SlotId }
  | { t: "layout"; report: LayoutReport }
  | { t: "view"; view: TvView };

/**
 * The real Weather Center TV in a frame of one screen shape, driven by the editor's unsaved
 * settings (the TV at /tv?edit=1 takes them over postMessage, same origin only). What you see
 * here is what every TV of that shape shows: the same widgets, CSS and design units.
 */
export function TvPreview({
  cfg,
  size,
  scene,
  framing = false,
  selected,
  onEvent,
  ask,
}: {
  cfg: TvSettings;
  size: SizeId;
  scene: string;
  /** Map framing: the map takes touches and the screen's motion holds still. */
  framing?: boolean;
  selected?: string | null;
  onEvent: (e: PreviewEvent) => void;
  /** Bump to ask the TV for its current map view (answers with a "view" event). */
  ask?: number;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  // The shape whose frame has said it's ready (a new shape is a new frame).
  const [upFor, setUpFor] = useState<SizeId | null>(null);
  const up = upFor === size;
  const z = SIZES.find((x) => x.id === size)!;
  const send = (m: object) =>
    frame.current?.contentWindow?.postMessage(
      { sswx: "tv", ...m },
      location.origin,
    );

  const onMsg = useEffectEvent((e: MessageEvent) => {
    if (
      e.origin !== location.origin ||
      e.source !== frame.current?.contentWindow
    )
      return;
    const d = e.data as { sswx?: string } & PreviewEvent;
    if (d?.sswx !== "tv") return;
    if (d.t === "ready") {
      setUpFor(size);
      send({ t: "settings", settings: cfg });
      send({ t: "scene", id: scene });
      send({ t: "view-mode", on: framing });
      send({ t: "select", id: selected ?? null });
    }
    onEvent(d);
  });
  useEffect(() => {
    const fn = (e: MessageEvent) => onMsg(e);
    addEventListener("message", fn);
    return () => removeEventListener("message", fn);
  }, []);

  // Unsaved changes reach the preview as they happen (lightly batched while dragging sliders).
  useEffect(() => {
    if (!up) return;
    const t = setTimeout(() => send({ t: "settings", settings: cfg }), 80);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cfg, up]);
  useEffect(() => {
    if (up) send({ t: "scene", id: scene });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, up]);
  useEffect(() => {
    if (up) send({ t: "view-mode", on: framing });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [framing, up]);
  useEffect(() => {
    if (up) send({ t: "select", id: selected ?? null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, up]);
  useEffect(() => {
    if (up && ask) send({ t: "get-view" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask]);

  return (
    <div className={s.previewWrap}>
      <div
        className={s.preview}
        style={{ ["--ar" as string]: String(z.ar) }}
        data-tall={z.ar < 1 ? "" : undefined}
      >
        <iframe
          ref={frame}
          // One frame per shape: the TV measures its own shape, exactly as on that device.
          key={size}
          src={`/tv?edit=1&kiosk=1&secs=600&scene=${scene}`}
          title={`Weather Center TV preview, ${z.label}`}
          className={s.previewFrame}
        />
        {!up && <span className={s.previewWait}>Loading the TV…</span>}
      </div>
    </div>
  );
}

/** The shape picker above a preview. */
export function SizeTabs({
  size,
  set,
  custom,
}: {
  size: SizeId;
  set: (z: SizeId) => void;
  /** Shapes that have spots of their own (marked with a dot). */
  custom?: Set<SizeId>;
}) {
  return (
    <div className={s.sizes} role="tablist" aria-label="Screen shape">
      {SIZES.map((z) => (
        <button
          key={z.id}
          type="button"
          role="tab"
          aria-selected={z.id === size}
          className={s.size}
          onClick={() => set(z.id)}
          title={z.hint}
        >
          <i
            aria-hidden
            className={s.shape}
            style={{ ["--ar" as string]: String(z.ar) }}
          />
          <span>
            {z.label}
            {custom?.has(z.id) && <b aria-label="has its own spots"> •</b>}
          </span>
        </button>
      ))}
    </div>
  );
}
