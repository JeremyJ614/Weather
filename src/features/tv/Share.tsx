"use client";

import { useState } from "react";
import { FITS, type FitId } from "@/lib/tv/settings";
import s from "./Share.module.css";

const BASE = "https://weather.sswx.space/tv";
type Where = FitId | "any";

/** What each choice is for, in a line. */
const FOR: Record<Where, string> = {
  any: "Fills whatever screen opens it. Best for texts and people watching on their own device.",
  facebook:
    "For a Facebook or Instagram post, or a phone recording you'll post: the feed shows 4:5 at most, so this keeps the title and both tickers inside it.",
  link: "Matches the card Facebook, X and messages draw for a link.",
  square: "For square posts and chat apps.",
  story:
    "For Stories, Reels, TikTok and Shorts: tall, with the tickers clear of the bottom buttons.",
  wide: "For websites, YouTube, Facebook Live (OBS) and televisions.",
};

/**
 * Share the TV (Fix list #44, 3rd round, 1B): pick where it's going and get a link and embed
 * code made for that shape, so nothing is cut off when it's posted, recorded or streamed.
 */
export function ShareButton({
  scene,
  className,
}: {
  scene?: string;
  className: string;
}) {
  const [open, setOpen] = useState(false);
  const [where, setWhere] = useState<Where>("facebook");
  const [only, setOnly] = useState(false);
  const [copied, setCopied] = useState("");
  const fit = FITS.find((f) => f.id === where);
  const q = (extra: string[]) => {
    const p = [...extra];
    if (fit) p.push(`fit=${fit.id}`);
    if (only && scene) p.push(`scene=${scene}`);
    return p.length ? `?${p.join("&")}` : "";
  };
  const url = `${BASE}${q([])}`;
  const src = `${BASE}${q(["embed=1"])}`;
  const ar = fit ? `${fit.w} / ${fit.h}` : "16 / 9";
  const maxW = !fit || fit.ar >= 1 ? "100%" : fit.ar < 0.7 ? "420px" : "560px";
  const code = `<iframe src="${src}" title="SSWX Weather Center TV" style="width:100%;max-width:${maxW};aspect-ratio:${ar};border:0;border-radius:16px;background:#04060c" allow="fullscreen; screen-wake-lock" allowfullscreen loading="lazy"></iframe>`;
  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(""), 2000);
    } catch {
      setCopied("");
    }
  };
  const choices: { id: Where; label: string; ar: number; tag: string }[] = [
    ...FITS.map((f) => ({
      id: f.id,
      label: f.label,
      ar: f.ar,
      tag: f.hint.split(",")[0],
    })),
    { id: "any", label: "Any screen", ar: 0, tag: "fills it" },
  ];
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        Share
      </button>
      {open && (
        <div
          className={s.back}
          role="dialog"
          aria-modal="true"
          aria-label="Share the TV"
          onClick={() => setOpen(false)}
        >
          <div className={s.sheet} onClick={(e) => e.stopPropagation()}>
            <div className={s.top}>
              <b>Share Weather Center TV</b>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close"
              >
                ✕
              </button>
            </div>
            <section>
              <h4>Where is it going?</h4>
              <div className={s.fits} role="radiogroup" aria-label="Shape">
                {choices.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    role="radio"
                    aria-checked={where === c.id}
                    onClick={() => setWhere(c.id)}
                  >
                    <i
                      aria-hidden
                      className={s.shape}
                      data-any={c.ar ? undefined : ""}
                      style={c.ar ? { ["--ar" as string]: c.ar } : undefined}
                    />
                    <b>{c.label}</b>
                    <small>{c.tag}</small>
                  </button>
                ))}
              </div>
              <p className={s.note}>{FOR[where]}</p>
            </section>
            {scene && (
              <label className={s.check}>
                <input
                  type="checkbox"
                  checked={only}
                  onChange={(e) => setOnly(e.target.checked)}
                />
                Only this screen (instead of the whole rotation)
              </label>
            )}
            <section>
              <h4>Link</h4>
              <div className={s.row}>
                <code>{url}</code>
                <button type="button" onClick={() => copy(url, "link")}>
                  {copied === "link" ? "Copied" : "Copy"}
                </button>
              </div>
              <div className={s.btns}>
                <a href={url} target="_blank" rel="noopener">
                  Open it
                </a>
                {typeof navigator !== "undefined" && "share" in navigator && (
                  <button
                    type="button"
                    onClick={() =>
                      navigator
                        .share({
                          title: "SSWX Weather Center TV",
                          text: "Live weather, around the clock",
                          url,
                        })
                        .catch(() => {})
                    }
                  >
                    Send…
                  </button>
                )}
                <a
                  href={`sms:?&body=${encodeURIComponent(`Live weather TV: ${url}`)}`}
                >
                  Text it
                </a>
                <a
                  href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`}
                  target="_blank"
                  rel="noopener"
                >
                  Post on Facebook
                </a>
                <a
                  href={`https://twitter.com/intent/tweet?url=${encodeURIComponent(url)}&text=${encodeURIComponent("SSWX Weather Center TV, live")}`}
                  target="_blank"
                  rel="noopener"
                >
                  Post on X
                </a>
              </div>
              <p className={s.note}>
                {fit
                  ? `Opened anywhere, this link holds the TV at ${fit.hint.split(",")[0]} with dark bars around it, so a recording or a stream of it crops nothing.`
                  : "The link's preview picture is made fresh every five minutes, so each new post shows the score and warnings at that moment."}
              </p>
            </section>
            <section>
              <h4>Put it on a website</h4>
              <textarea
                readOnly
                value={code}
                rows={4}
                onFocus={(e) => e.currentTarget.select()}
              />
              <button type="button" onClick={() => copy(code, "code")}>
                {copied === "code" ? "Copied" : "Copy embed code"}
              </button>
              <p className={s.note}>
                Paste it into any page (WordPress, Wix, Squarespace: use an HTML
                or Embed block). It plays live, on its own, at the shape you
                picked.
              </p>
            </section>
          </div>
        </div>
      )}
    </>
  );
}
