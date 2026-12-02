"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { SCENES } from "@/features/tv/scenes";
import { myCaptures, queueCapture } from "./actions";
import s from "./Capture.module.css";

type Row = {
  id: string;
  path: string;
  kind: "png" | "gif" | "mp4";
  status: string;
  url: string | null;
  error: string | null;
  created_at: string;
};
const SHAPES = [
  ["phone", "Phone"],
  ["facebook", "Facebook feed 4:5"],
  ["link", "Link card 1.91:1"],
  ["story", "Story 9:16"],
  ["square", "Square"],
  ["wide", "Wide 16:9"],
] as const;
const KINDS = [
  ["png", "Picture"],
  ["gif", "GIF"],
  ["mp4", "Video"],
] as const;

export function CaptureForm({
  pages,
  initial,
}: {
  pages: { path: string; label: string }[];
  initial?: string;
}) {
  const [state, action, pending] = useActionState(queueCapture, null);
  const [path, setPath] = useState(initial ?? "/");
  const [find, setFind] = useState("");
  const [shape, setShape] = useState<(typeof SHAPES)[number][0]>("phone");
  const [kind, setKind] = useState<(typeof KINDS)[number][0]>("png");
  const [secs, setSecs] = useState(6);
  const [rows, setRows] = useState<Row[]>([]);
  const shown = useMemo(
    () =>
      [
        ...pages,
        // Each TV screen on its own (the screen list is client code: from the server page it
        // would pull every screen's component into this page's first load).
        ...SCENES.map((x) => ({
          path: `/tv?kiosk=1&scene=${x.id}&secs=600`,
          label: `TV screen: ${x.name}`,
        })),
      ]
        .filter(
          (p) =>
            !find ||
            `${p.label} ${p.path}`.toLowerCase().includes(find.toLowerCase()),
        )
        .slice(0, 60),
    [pages, find],
  );

  // My captures, refreshed every five seconds while any is still being made.
  useEffect(() => {
    let live = true;
    const pull = () =>
      myCaptures()
        .then((data) => live && setRows(data as Row[]))
        .catch(() => {});
    pull();
    const t = setInterval(pull, 5000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [state]);

  const share = async (r: Row) => {
    if (!r.url) return;
    try {
      const blob = await (await fetch(r.url)).blob();
      const file = new File(
        [blob],
        `sswx-${r.path.replace(/\W+/g, "-").slice(1, 40) || "home"}.${r.kind}`,
        { type: blob.type },
      );
      if (navigator.canShare?.({ files: [file] }))
        await navigator.share({ files: [file], title: "SSWX Weather Center" });
      else await navigator.share({ url: r.url, title: "SSWX Weather Center" });
    } catch {
      /* closed */
    }
  };

  return (
    <div className="grid gap-4">
      <form action={action} className="panel grid gap-3 p-4">
        <input type="hidden" name="path" value={path} />
        <input type="hidden" name="shape" value={shape} />
        <input type="hidden" name="kind" value={kind} />
        <input type="hidden" name="secs" value={secs} />
        <label className="grid gap-1 text-sm">
          <span className="text-muted">Page</span>
          <input
            className={s.input}
            placeholder="Find a page or TV screen"
            value={find}
            onChange={(e) => setFind(e.target.value)}
          />
        </label>
        <div className={s.list} role="listbox" aria-label="Pages">
          {shown.map((p) => (
            <button
              key={p.path}
              type="button"
              role="option"
              aria-selected={p.path === path}
              onClick={() => setPath(p.path)}
            >
              <b>{p.label}</b>
              <small>{p.path}</small>
            </button>
          ))}
        </div>
        <label className="grid gap-1 text-sm">
          <span className="text-muted">
            Or any address on the site (with its #tab, if it has one)
          </span>
          <input
            className={s.input}
            value={path}
            onChange={(e) => setPath(e.target.value)}
          />
        </label>
        <div className={s.pills} role="group" aria-label="Shape">
          {SHAPES.map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={shape === id}
              onClick={() => setShape(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className={s.pills} role="group" aria-label="Format">
          {KINDS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={kind === id}
              onClick={() => setKind(id)}
            >
              {label}
            </button>
          ))}
        </div>
        {kind !== "png" && (
          <label className="grid gap-1 text-sm">
            <span className="text-muted">Length: {secs} seconds</span>
            <input
              type="range"
              min={2}
              max={kind === "gif" ? 10 : 30}
              value={secs}
              onChange={(e) => setSecs(Number(e.target.value))}
            />
          </label>
        )}
        <Button type="submit" variant="primary" disabled={pending}>
          {pending
            ? "Queuing…"
            : `Make the ${kind === "png" ? "picture" : kind === "gif" ? "GIF" : "video"}`}
        </Button>
        {state?.ok && <p className="text-sm text-accent">{state.ok}</p>}
        {state?.error && <p className="text-sm text-red-400">{state.error}</p>}
      </form>

      <section className="panel grid gap-3 p-4">
        <h2 className="font-semibold text-accent">
          Your captures (kept two days)
        </h2>
        {rows.length === 0 && (
          <p className="text-sm text-muted">Nothing yet.</p>
        )}
        {rows.map((r) => (
          <div key={r.id} className={s.row}>
            <div className={s.thumb}>
              {r.status === "done" && r.url ? (
                r.kind === "mp4" ? (
                  <video src={r.url} muted playsInline loop autoPlay />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element -- the capture itself
                  <img src={r.url} alt="" />
                )
              ) : (
                <span>{r.status === "failed" ? "!" : "…"}</span>
              )}
            </div>
            <div className={s.meta}>
              <b>{r.path}</b>
              <small>
                {r.kind === "png"
                  ? "Picture"
                  : r.kind === "gif"
                    ? "GIF"
                    : "Video"}{" "}
                ·{" "}
                {r.status === "queued"
                  ? "waiting to start"
                  : r.status === "working"
                    ? "recording…"
                    : r.status === "failed"
                      ? `failed: ${r.error ?? ""}`
                      : "ready"}
              </small>
              {r.status === "done" && r.url && (
                <div className={s.pills}>
                  <a href={r.url} download target="_blank" rel="noopener">
                    Download
                  </a>
                  <button type="button" onClick={() => share(r)}>
                    Share
                  </button>
                </div>
              )}
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
