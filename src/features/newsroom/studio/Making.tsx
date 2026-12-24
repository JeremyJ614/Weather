"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { CamLook, Wants } from "@/lib/newsroom/show";
import type { Engine } from "../engine";
import s from "../Newsroom.module.css";
import { finish, Trouble, type Done } from "./film";
import type { Take } from "./take";
import { useAwake } from "./useAwake";

/** The files being made: the real picture, how far along, and a way out. */
export function Making({
  engine,
  take,
  wants,
  cam,
  stem,
  onDone,
}: {
  engine: Engine;
  take: Take;
  wants: Wants;
  cam: CamLook;
  stem: string;
  onDone: (files: Done[] | null) => void;
}) {
  const box = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const bar = useRef<HTMLElement>(null);
  const [say, setSay] = useState("Getting ready");
  const [err, setErr] = useState("");
  const stop = useRef<AbortController | null>(null);
  useAwake(!err);
  const run = useEffectEvent(async (signal: AbortSignal) => {
    try {
      const files = await finish({
        engine,
        shape: engine.shape,
        take,
        wants,
        cam,
        canvas: canvas.current!,
        stem,
        signal,
        onPart: (k, words) => {
          if (bar.current) bar.current.style.transform = `scaleX(${k})`;
          setSay(words);
        },
      });
      if (!signal.aborted) onDone(files);
    } catch (e) {
      if (signal.aborted) return;
      console.error(e);
      setErr(
        e instanceof Trouble
          ? e.message
          : "The video couldn't be finished on this device. Try the smaller size.",
      );
    }
  });
  useEffect(() => {
    const d = box.current;
    if (d && !d.open) d.showModal();
    const c = new AbortController();
    stop.current = c;
    // A moment for the dialog to appear before the work starts.
    const t = setTimeout(() => void run(c.signal), 60);
    return () => {
      clearTimeout(t);
      c.abort();
    };
  }, []);
  return (
    <dialog
      ref={box}
      className={s.making}
      aria-label="Making your files"
      onCancel={(e) => e.preventDefault()}
    >
      <h2>{err ? "That didn't work" : "Making your files"}</h2>
      <canvas ref={canvas} width={16} height={9} hidden={!!err} aria-hidden />
      {!err && (
        <i className={s.bar} aria-hidden>
          <u ref={bar} />
        </i>
      )}
      <p role={err ? "alert" : "status"}>{err || say}</p>
      {!err && (
        <p className={s.note}>
          Keep this page open. It takes about as long as the show itself.
        </p>
      )}
      <button
        type="button"
        className={s.small}
        onClick={() => {
          stop.current?.abort();
          onDone(null);
        }}
      >
        {err ? "Close" : "Stop"}
      </button>
    </dialog>
  );
}
