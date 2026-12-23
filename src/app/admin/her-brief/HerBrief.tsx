"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import type { HerCard, HerConfig } from "@/lib/brief/her";
import { CLIP_SECS, drawHer, H, W } from "./herArt";
import { download, longDate, make, STILL } from "./herExport";
import {
  deleteHerMessage,
  saveHerMessage,
  saveHerSettings,
  type HerSaved,
} from "./actions";
import s from "./HerBrief.module.css";

type Hit = { name: string; st: string; lat: number; lon: number };
type Pal = Record<string, string>;
export function HerBrief({
  cfg,
  card,
  text: t0,
  palette,
  error,
  log,
}: {
  cfg: HerConfig;
  card: HerCard | null;
  text: string;
  palette: Pal;
  error: string | null;
  log: HerSaved[];
}) {
  const [text, setText] = useState(t0);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState<null | { kind: string; p: number }>(null);
  const [pending, start] = useTransition();
  const [set, setSet] = useState(cfg);
  const [q, setQ] = useState(cfg.place);
  const [hits, setHits] = useState<Hit[]>([]);
  const [open, setOpen] = useState(cfg.lat == null);
  const cv = useRef<HTMLCanvasElement>(null);
  const flash = (n: string) => {
    setNote(n);
    setTimeout(() => setNote(null), 3200);
  };

  // The live preview: the clip on a loop (a still where motion is reduced).
  useEffect(() => {
    const c = cv.current;
    if (!c || !card) return;
    const x = c.getContext("2d")!;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      drawHer(x, card, STILL, palette);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const loop = (now: number) => {
      const sec = ((now - t0) / 1000) % (CLIP_SECS + 1.5);
      x.setTransform(1, 0, 0, 1, 0, 0);
      drawHer(x, card, sec, palette);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [card, palette]);

  const searchT = useRef<ReturnType<typeof setTimeout>>(undefined);
  const onQ = (v: string) => {
    setQ(v);
    clearTimeout(searchT.current);
    if (v.trim().length < 2) {
      setHits([]);
      return;
    }
    searchT.current = setTimeout(
      () =>
        fetch(`/api/geo/search?q=${encodeURIComponent(v)}`)
          .then((r) => r.json())
          .then((j) => setHits((j.places ?? []).slice(0, 6)))
          .catch(() => setHits([])),
      250,
    );
  };

  const build = async (kind: "png" | "gif" | "video") => {
    if (!card || busy) return;
    setBusy({ kind, p: 0 });
    try {
      const [blob, name] = await make(kind, card, palette, (p) =>
        setBusy({ kind, p }),
      );
      const file = new File([blob], name, { type: blob.type });
      // On a phone, hand it straight to the share sheet (Messages); elsewhere, download it.
      let shared = false;
      try {
        if (navigator.canShare?.({ files: [file] })) {
          await navigator.share({ files: [file] });
          shared = true;
        }
      } catch (e) {
        if ((e as Error).name === "AbortError") shared = true;
      }
      if (!shared) {
        download(blob, name);
        flash(
          `${kind === "png" ? "Picture" : kind === "gif" ? "GIF" : "Video"} downloaded (${(blob.size / 1e6).toFixed(1)} MB).`,
        );
      }
    } catch (e) {
      flash((e as Error).message || "That didn't work. Try again.");
    } finally {
      setBusy(null);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      flash("Copied. Paste it into your message to her.");
    } catch {
      flash("Couldn't copy here. Select the text and copy it.");
    }
  };
  const keep = () =>
    card &&
    start(async () => {
      await saveHerMessage(card.date, text);
      flash("Kept in Saved messages.");
    });
  const saveSet = () =>
    start(async () => {
      await saveHerSettings(set);
      setOpen(false);
      flash("Saved. Her brief now uses these.");
    });
  const label = (k: string, idle: string) =>
    busy?.kind === k ? `Making… ${Math.round(busy.p * 100)}%` : idle;

  return (
    <div className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Admin · Founder</p>
        <h1 className={s.title}>Her Daily Brief</h1>
        <p className={s.sub}>
          {cfg.name ? `${cfg.name}'s` : "Her"} morning weather for{" "}
          {cfg.place || "her place"}: today&apos;s temperatures, rain, storm,
          tornado and hail chances, and the week ahead. Send it as a picture, a
          GIF or a video.
        </p>
      </header>

      {error && (
        <p className={s.warn} role="alert">
          {error}
        </p>
      )}
      {!card && !error && (
        <p className={s.warn}>
          Pick her place in Her settings and her brief makes itself.
        </p>
      )}

      {card && (
        <section className={s.stage} aria-label="Today's brief">
          <div className={s.frame}>
            <canvas
              ref={cv}
              width={W}
              height={H}
              className={s.canvas}
              role="img"
              aria-label={`Weather for ${card.place}, ${longDate(card.date)}: high ${card.today.hi}°, low ${card.today.lo}°, rain ${card.today.rain}%, storms ${card.today.storm}%, tornado ${card.spc.torn}%, hail ${card.spc.hail}%.`}
            />
          </div>
          <div className={s.make}>
            <button
              type="button"
              className={s.primary}
              disabled={!!busy}
              onClick={() => build("png")}
            >
              {label("png", "Picture")}
              <small>PNG · sharpest</small>
            </button>
            <button
              type="button"
              className={s.primary}
              disabled={!!busy}
              onClick={() => build("gif")}
            >
              {label("gif", "GIF")}
              <small>Plays in any text</small>
            </button>
            <button
              type="button"
              className={s.primary}
              disabled={!!busy}
              onClick={() => build("video")}
            >
              {label("video", "Video")}
              <small>Smoothest · MP4</small>
            </button>
          </div>
          {busy && (
            <div className={s.bar} aria-hidden>
              <i style={{ transform: `scaleX(${busy.p})` }} />
            </div>
          )}
          <p className={s.note} role="status" aria-live="polite">
            {note ?? ""}
          </p>
        </section>
      )}

      {card && (
        <section className={s.panel}>
          <h2 className={s.h2}>As a text</h2>
          <textarea
            className={s.edit}
            value={text}
            rows={Math.min(18, text.split("\n").length + 1)}
            maxLength={4000}
            onChange={(e) => setText(e.target.value)}
            aria-label="Message text"
          />
          <div className={s.actions}>
            <button type="button" className={s.btn} onClick={copy}>
              Copy text
            </button>
            {text !== t0 && (
              <button
                type="button"
                className={s.btn}
                onClick={() => setText(t0)}
              >
                Undo edits
              </button>
            )}
            <button
              type="button"
              className={s.btn}
              onClick={keep}
              disabled={pending}
            >
              Keep
            </button>
          </div>
        </section>
      )}

      <section className={s.panel}>
        <button
          type="button"
          className={s.panelHead}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <b>Her settings</b>
          <span>
            {cfg.name || "No name yet"} · {cfg.place || "No place yet"}
          </span>
        </button>
        {open && (
          <div className={s.form}>
            <label className={s.field}>
              <span>Her name</span>
              <input
                value={set.name}
                maxLength={40}
                placeholder="Shown in the greeting"
                onChange={(e) => setSet({ ...set, name: e.target.value })}
              />
            </label>
            <label className={s.field}>
              <span>Signed</span>
              <input
                value={set.signoff}
                maxLength={40}
                placeholder="Your Weather man"
                onChange={(e) => setSet({ ...set, signoff: e.target.value })}
              />
            </label>
            <label className={s.field}>
              <span>Her place</span>
              <input
                value={q}
                maxLength={80}
                placeholder="City, state"
                autoComplete="off"
                onChange={(e) => onQ(e.target.value)}
              />
            </label>
            {hits.length > 0 && (
              <ul className={s.hits} aria-label="Places">
                {hits.map((h) => (
                  <li key={`${h.name}${h.st}${h.lat}`}>
                    <button
                      type="button"
                      onClick={() => {
                        const place = `${h.name}, ${h.st}`;
                        setSet({ ...set, place, lat: h.lat, lon: h.lon });
                        setQ(place);
                        setHits([]);
                      }}
                    >
                      {h.name}, {h.st}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <button
              type="button"
              className={s.btn}
              disabled={pending || set.lat == null}
              onClick={saveSet}
            >
              Save settings
            </button>
          </div>
        )}
      </section>

      <section className={s.panel}>
        <h2 className={s.h2}>Saved messages</h2>
        {log.length === 0 ? (
          <p className={s.muted}>
            Texts you Keep land here, one per day, for the last 30 days.
          </p>
        ) : (
          <ul className={s.saved}>
            {log.map((m) => (
              <li key={m.date}>
                <details>
                  <summary>
                    <b>{longDate(m.date)}</b>
                  </summary>
                  <pre>{m.text}</pre>
                  <div className={s.actions}>
                    <button
                      type="button"
                      className={s.btn}
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(m.text);
                          flash("Copied.");
                        } catch {
                          flash("Couldn't copy here.");
                        }
                      }}
                    >
                      Copy
                    </button>
                    <button
                      type="button"
                      className={s.btn}
                      onClick={() => start(() => deleteHerMessage(m.date))}
                    >
                      Delete
                    </button>
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
