"use client";

import { useState } from "react";
import s from "./Share.module.css";

const BASE = "https://weather.sswx.space/tv";
const SIZES = [
  ["wide", "Wide (16:9)", "16 / 9"],
  ["tall", "Tall (9:16)", "9 / 16"],
  ["square", "Square", "1 / 1"],
] as const;

/** Share the TV: the link, the embed code for any website, Facebook, a text message. */
export function ShareButton({
  scene,
  className,
}: {
  scene?: string;
  className: string;
}) {
  const [open, setOpen] = useState(false);
  const [size, setSize] = useState<(typeof SIZES)[number][0]>("wide");
  const [only, setOnly] = useState(false);
  const [copied, setCopied] = useState("");
  const url = only && scene ? `${BASE}?scene=${scene}` : BASE;
  const src = `${BASE}?embed=1${only && scene ? `&scene=${scene}` : ""}`;
  const ratio = SIZES.find((x) => x[0] === size)![2];
  const code = `<iframe src="${src}" title="SSWX Weather Center TV" style="width:100%;max-width:${size === "tall" ? "420px" : "100%"};aspect-ratio:${ratio};border:0;border-radius:16px" allow="fullscreen; screen-wake-lock" allowfullscreen loading="lazy"></iframe>`;
  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(""), 2000);
    } catch {
      setCopied("");
    }
  };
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
                The link&apos;s preview picture is made fresh every five
                minutes, so each new post shows the score and warnings at that
                moment.
              </p>
            </section>
            <section>
              <h4>Put it on a website</h4>
              <div className={s.btns}>
                {SIZES.map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={size === id}
                    onClick={() => setSize(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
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
                or Embed block). It plays live, on its own.
              </p>
            </section>
          </div>
        </div>
      )}
    </>
  );
}
