"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import type { StyleId } from "@/features/map/styles/types";
import type { FitId } from "@/lib/tv/fits";
import { SCREEN_BASE, type ScreenTab } from "@/lib/screenPages";
import { addScreenTab, listScreenPages } from "../screen-pages/actions";
import s from "./Social.module.css";

const NEW = "__new";

/** Add to a page: the screen exactly as set up here (options, map, shape) joins a screen page. */
export default function AddToPage({
  src,
  name,
  fit,
  style,
  onClose,
}: {
  src: string;
  name: string;
  fit: FitId;
  style: StyleId | "";
  onClose: () => void;
}) {
  const [pages, setPages] = useState<{ slug: string; title: string }[] | null>(
    null,
  );
  const [to, setTo] = useState(NEW);
  const [title, setTitle] = useState("");
  const [label, setLabel] = useState(name.slice(0, 40));
  const [note, setNote] = useState("");
  const [done, setDone] = useState("");
  const [busy, start] = useTransition();

  useEffect(() => {
    listScreenPages()
      .then((p) => {
        setPages(p);
        if (p.length) setTo(p[0].slug);
      })
      .catch(() => setPages([]));
  }, []);

  const add = () =>
    start(async () => {
      setNote("");
      const q = new URL(src, location.origin).searchParams;
      const opts: Record<string, string> = {};
      for (const [k, v] of q) if (k.startsWith("o.")) opts[k.slice(2)] = v;
      const tab: ScreenTab = {
        label: label.trim() || name,
        scene: q.get("scene") ?? "",
        base: style,
        fit,
        opts,
      };
      const r = await addScreenTab(
        to === NEW ? "" : to,
        to === NEW ? title || name : "",
        tab,
      );
      if (r.error || !r.slug) return setNote(r.error ?? "Try again.");
      setDone(r.slug);
    });

  return (
    <div
      className={`panel ${s.controls}`}
      role="dialog"
      aria-label="Add to a page"
    >
      <fieldset>
        <legend>Add to a page</legend>
        {done ? (
          <>
            <p className={s.note}>
              Added. It&apos;s live on the page and in the menus under Screens.
            </p>
            <div className={s.go}>
              <a
                className={s.link}
                href={`${SCREEN_BASE}/${done}`}
                target="_blank"
                rel="noopener"
              >
                Open the page
              </a>
              <Link className={s.link} href="/admin/screen-pages">
                Arrange its subtabs
              </Link>
              <button type="button" className={s.link} onClick={onClose}>
                Close
              </button>
            </div>
          </>
        ) : (
          <>
            <div className={s.row}>
              <label>
                Page
                <select
                  className={s.input}
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                  disabled={!pages}
                >
                  {(pages ?? []).map((p) => (
                    <option key={p.slug} value={p.slug}>
                      {p.title}
                    </option>
                  ))}
                  <option value={NEW}>A new page</option>
                </select>
              </label>
              {to === NEW && (
                <label>
                  New page title
                  <input
                    className={s.input}
                    value={title}
                    maxLength={60}
                    placeholder={name}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </label>
              )}
              <label>
                Subtab name
                <input
                  className={s.input}
                  value={label}
                  maxLength={40}
                  onChange={(e) => setLabel(e.target.value)}
                />
              </label>
            </div>
            <p className={s.hint}>
              It keeps this page&apos;s options, map and shape. Several screens
              on one page show as subtabs.
            </p>
            <div className={s.go}>
              <button
                type="button"
                className={s.make}
                onClick={add}
                disabled={busy || !pages}
              >
                {busy ? "Adding…" : "Add it"}
              </button>
              <button type="button" className={s.link} onClick={onClose}>
                Cancel
              </button>
            </div>
            {note && <p className={s.note}>{note}</p>}
          </>
        )}
      </fieldset>
    </div>
  );
}
