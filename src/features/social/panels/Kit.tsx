"use client";

import { useEffect, useRef, useState } from "react";
import { ImageUp } from "lucide-react";
import { everyFrame } from "@/lib/motion/clock";
import { Sheet } from "@/features/admin/Sheet";
import {
  CORNERS,
  ENDS,
  END_SECS,
  MARKS,
  SHOWS,
  cleanTags,
  type BrandKit,
} from "@/lib/social/kit";
import { endCard, type EndCard } from "../endcard";
import { drawStrip, kitLogo } from "../mark";
import s from "./Panels.module.css";

const PALETTES: [string, string, string, string][] = [
  ["Gold", "#f5c86b", "#4aa8ff", "#060a14"],
  ["Ice", "#a9ecff", "#5b8cff", "#04101c"],
  ["Ember", "#ffb066", "#ff4d3d", "#140606"],
  ["Aurora", "#8dffc7", "#7a5cff", "#050f12"],
  ["Violet", "#d9b8ff", "#8a4dff", "#0c0618"],
  ["Silver", "#f2f5fa", "#8fa3bf", "#07090d"],
];

/** Pills that pick one of a few. */
function Pick<T extends string | number>({
  label,
  list,
  value,
  pick,
}: {
  label: string;
  list: readonly { id: T; label: string }[];
  value: T;
  pick: (v: T) => void;
}) {
  return (
    <div className={s.pick} role="radiogroup" aria-label={label}>
      {list.map((x) => (
        <button
          key={x.id}
          type="button"
          role="radio"
          aria-checked={value === x.id}
          onClick={() => pick(x.id)}
        >
          {x.label}
        </button>
      ))}
    </div>
  );
}

/** The brand kit: every choice shows at once on a real frame of the page on the stage. */
export default function Kit({
  kit,
  shape,
  still,
  upload,
  onSave,
  onClose,
}: {
  kit: BrandKit;
  shape: { w: number; h: number };
  /** A small picture of the live page, to draw on. */
  still: () => Promise<HTMLCanvasElement | null>;
  upload: (f: File) => Promise<string>;
  /** Saves it; says what went wrong, or nothing. */
  onSave: (k: BrandKit) => Promise<string>;
  onClose: () => void;
}) {
  const [d, setD] = useState(kit);
  const [tags, setTags] = useState(kit.tags);
  const [view, setView] = useState<"end" | "strip">("end");
  const [pic, setPic] = useState<HTMLCanvasElement | null>(null);
  const [say, setSay] = useState("");
  const [busy, setBusy] = useState(false);
  const cv = useRef<HTMLCanvasElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const set = (x: Partial<BrandKit>) => setD((k) => ({ ...k, ...x }));
  const end = (x: Partial<BrandKit["end"]>) =>
    setD((k) => ({ ...k, end: { ...k.end, ...x } }));
  const W = shape.w >= shape.h ? 640 : 480;
  const H = Math.round((W * shape.h) / shape.w);

  const ask = useRef(still);
  useEffect(() => {
    let on = true;
    void ask
      .current()
      .then((c) => on && setPic(c))
      .catch(() => {});
    return () => {
      on = false;
    };
  }, []);

  useEffect(() => {
    const c = cv.current;
    if (!c) return;
    const g = c.getContext("2d")!;
    let on = true;
    let leave = () => {};
    const back = () => {
      g.fillStyle = d.ink;
      g.fillRect(0, 0, W, H);
      if (pic) g.drawImage(pic, 0, 0, W, H);
    };
    // A moment after the last change, so typing a line doesn't redraw it at every letter.
    const t = setTimeout(async () => {
      if (view === "strip" || !d.end.on) {
        const logo = await kitLogo(d);
        if (!on) return;
        back();
        drawStrip(c, d, logo, { credits: true });
        return;
      }
      const card: EndCard = await endCard(d, W, H, pic);
      if (!on) return;
      const T = d.end.secs;
      const show = (at: number) => g.drawImage(card.draw(at, T), 0, 0);
      if (matchMedia("(prefers-reduced-motion: reduce)").matches)
        return show(T * 0.8);
      let t0 = 0;
      leave = everyFrame(c, (now) => {
        t0 ||= now;
        show(Math.min(T, ((now - t0) / 1000) % (T + 0.9)));
      });
    }, 220);
    return () => {
      on = false;
      clearTimeout(t);
      leave();
    };
  }, [d, pic, view, W, H]);

  const save = async () => {
    setBusy(true);
    const bad = await onSave({ ...d, tags: cleanTags(tags) });
    setBusy(false);
    if (bad) setSay(bad);
    else onClose();
  };

  return (
    <Sheet title="Brand kit" onClose={onClose}>
      <div className={s.body}>
        <div className={s.see}>
          <canvas
            ref={cv}
            width={W}
            height={H}
            style={{ aspectRatio: `${W} / ${H}` }}
          />
          <Pick
            label="What to look at"
            list={[
              { id: "end", label: "End card" },
              { id: "strip", label: "Every frame" },
            ]}
            value={view}
            pick={setView}
          />
        </div>

        <fieldset>
          <legend>Logo</legend>
          <label className={s.tick}>
            <input
              type="checkbox"
              checked={d.logoOn}
              onChange={(e) => set({ logoOn: e.target.checked })}
            />
            Show the logo
          </label>
          {d.logoOn && (
            <>
              <div className={s.pick}>
                <button
                  type="button"
                  aria-pressed={!d.logo}
                  onClick={() => set({ logo: "" })}
                >
                  StormSync logo
                </button>
                <button
                  type="button"
                  aria-pressed={!!d.logo}
                  disabled={busy}
                  onClick={() => file.current?.click()}
                >
                  <ImageUp size={15} aria-hidden />
                  {d.logo ? "Change the picture" : "Use another picture"}
                </button>
                <input
                  ref={file}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (!f) return;
                    setBusy(true);
                    setSay("");
                    try {
                      set({ logo: await upload(f) });
                    } catch (x) {
                      setSay((x as Error).message);
                    }
                    setBusy(false);
                  }}
                />
              </div>
              <Pick
                label="Logo size"
                list={MARKS}
                value={d.size}
                pick={(size) => set({ size })}
              />
            </>
          )}
          <Pick
            label="Corner"
            list={CORNERS}
            value={d.corner}
            pick={(corner) => set({ corner })}
          />
        </fieldset>

        <fieldset>
          <legend>Names</legend>
          <label className={s.field}>
            <span>Website</span>
            <input
              value={d.site}
              maxLength={40}
              onChange={(e) => set({ site: e.target.value })}
            />
          </label>
          <label className={s.field}>
            <span>Handle</span>
            <input
              value={d.handle}
              maxLength={40}
              placeholder="@yourpage"
              onChange={(e) => set({ handle: e.target.value })}
            />
          </label>
          <span className={s.sub}>On every frame, show</span>
          <Pick
            label="Names on every frame"
            list={SHOWS}
            value={d.show}
            pick={(show) => set({ show })}
          />
        </fieldset>

        <fieldset>
          <legend>Colors</legend>
          <div className={s.swatches}>
            {PALETTES.map(([name, accent, glow, ink]) => (
              <button
                key={name}
                type="button"
                aria-pressed={
                  d.accent === accent && d.glow === glow && d.ink === ink
                }
                onClick={() => set({ accent, glow, ink })}
              >
                <i
                  style={{
                    background: `linear-gradient(135deg, ${accent} 0 40%, ${glow} 40% 70%, ${ink} 70%)`,
                  }}
                />
                {name}
              </button>
            ))}
          </div>
          <div className={s.colors}>
            {(
              [
                ["accent", "Main"],
                ["glow", "Light"],
                ["ink", "Dark"],
              ] as const
            ).map(([k, label]) => (
              <label key={k}>
                <input
                  type="color"
                  value={d[k]}
                  onChange={(e) => set({ [k]: e.target.value })}
                />
                {label}
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend>End card</legend>
          <label className={s.tick}>
            <input
              type="checkbox"
              checked={d.end.on}
              onChange={(e) => {
                end({ on: e.target.checked });
                setView("end");
              }}
            />
            Finish every video with it
          </label>
          {d.end.on && (
            <>
              <div className={s.ends} role="radiogroup" aria-label="End card">
                {ENDS.map((x) => (
                  <button
                    key={x.id}
                    type="button"
                    role="radio"
                    aria-checked={d.end.style === x.id}
                    onClick={() => {
                      end({ style: x.id });
                      setView("end");
                    }}
                  >
                    <b>{x.label}</b>
                    <small>{x.hint}</small>
                  </button>
                ))}
              </div>
              <label className={s.field}>
                <span>Big line</span>
                <input
                  value={d.end.line}
                  maxLength={44}
                  onChange={(e) => end({ line: e.target.value })}
                />
              </label>
              <label className={s.field}>
                <span>Small line</span>
                <input
                  value={d.end.sub}
                  maxLength={70}
                  onChange={(e) => end({ sub: e.target.value })}
                />
              </label>
              <span className={s.sub}>How long</span>
              <Pick
                label="End card length"
                list={END_SECS.map((x) => ({ id: x, label: `${x} s` }))}
                value={d.end.secs}
                pick={(secs) => end({ secs })}
              />
            </>
          )}
        </fieldset>

        <fieldset>
          <legend>Hashtags</legend>
          <label className={s.field}>
            <span>On every caption, up to eight</span>
            <input
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              onBlur={() => setTags(cleanTags(tags))}
            />
          </label>
        </fieldset>
      </div>
      <footer className={s.foot}>
        {say && <p role="alert">{say}</p>}
        <button type="button" className={s.lit} disabled={busy} onClick={save}>
          {busy ? "Saving…" : "Save the kit"}
        </button>
      </footer>
    </Sheet>
  );
}
