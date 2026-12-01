"use client";

import { useEffect, useState, type CSSProperties } from "react";
import {
  Clapperboard,
  Download,
  Film,
  Image as Picture,
  Share2,
  Sparkles,
} from "lucide-react";
import {
  HQ_KINDS,
  HQ_PRODUCTS,
  type HqKind,
  type HqProduct,
} from "@/lib/share/hq";
import s from "./MotionShare.module.css";

const ICON = { png: Picture, gif: Film, mp4: Clapperboard } as const;
const KEEP = "sswx-hq-pending";
type Job = {
  id: string;
  product: HqProduct;
  kind: HqKind;
  at: number;
  now?: boolean;
};
type State =
  | { s: "idle" }
  | { s: "wait"; job: Job; working?: boolean }
  | { s: "done"; job: Job; url: string }
  | { s: "error"; msg: string; job?: Job };

// Outside the component: a job is stamped when it's asked for, never during a render.
const jobOf = (
  id: string,
  product: HqProduct,
  kind: HqKind,
  now?: boolean,
): Job => ({
  id,
  product,
  kind,
  at: Date.now(),
  now,
});
const load = (product: HqProduct): Job | null => {
  try {
    const j = JSON.parse(localStorage.getItem(KEEP) ?? "null") as Job | null;
    return j && j.product === product && Date.now() - j.at < 864e5 ? j : null;
  } catch {
    return null;
  }
};
const keep = (j: Job | null) => {
  try {
    if (j) localStorage.setItem(KEEP, JSON.stringify(j));
    else localStorage.removeItem(KEEP);
    // The chip that follows the wait across pages (features/share/hqTray.ts).
    if (j) dispatchEvent(new Event("sswx-hq"));
  } catch {
    /* private mode */
  }
};

/**
 * High quality (slower), the share sheet's third choice (Fix list #43 spec §17): a print-grade
 * map made on our servers with vector borders and the app's colors. It keeps waiting if the
 * sheet is closed and reopened, and signed-in members get a notification when it's ready.
 */
export function HqPanel({
  products,
  file,
}: {
  /** The maps this sheet can make; more than one shows a chooser. */
  products: HqProduct[];
  file: string;
}) {
  const [st, setSt] = useState<State>({ s: "idle" });
  const [picked, setPicked] = useState(products[0]);
  const product = products.includes(picked) ? picked : products[0];
  const kinds = HQ_PRODUCTS[product].kinds as readonly HqKind[];

  // Pick up a map still being made from before the sheet was closed.
  const list = products.join();
  useEffect(() => {
    const j = list
      .split(",")
      .map((p) => load(p as HqProduct))
      .find(Boolean);
    if (j)
      queueMicrotask(() => {
        setPicked(j.product);
        setSt({ s: "wait", job: j });
      });
  }, [list]);

  const job = st.s === "wait" ? st.job : null;
  useEffect(() => {
    // Not asked for yet (no id) or nothing waiting.
    if (!job?.id) return;
    let live = true;
    const tick = async () => {
      try {
        const r = await fetch(`/api/share/hq?id=${job.id}`, {
          cache: "no-store",
        });
        const d = (await r.json()) as {
          status?: string;
          url?: string;
          error?: string;
        };
        if (!live) return;
        if (!r.ok) throw new Error(d.error);
        if (d.status === "done" && d.url) {
          keep(null);
          setSt({ s: "done", job, url: d.url });
        } else if (d.status === "failed") {
          keep(null);
          setSt({
            s: "error",
            msg: "It couldn't be made this time. Try again.",
            job,
          });
        } else setSt({ s: "wait", job, working: d.status === "working" });
      } catch {
        /* next tick */
      }
    };
    const t = setInterval(tick, 5000);
    void tick();
    // A request that never starts (Actions down) gives up after 20 minutes.
    const stop = setTimeout(
      () => {
        keep(null);
        live &&
          setSt({
            s: "error",
            msg: "It's taking too long. Try again in a while.",
            job,
          });
      },
      Math.max(0, job.at + 20 * 60_000 - Date.now()),
    );
    return () => {
      live = false;
      clearInterval(t);
      clearTimeout(stop);
    };
  }, [job]);

  const go = async (kind: HqKind) => {
    setSt({ s: "wait", job: jobOf("", product, kind) });
    try {
      const r = await fetch("/api/share/hq", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ product, kind }),
      });
      const d = (await r.json()) as {
        id?: string;
        now?: boolean;
        error?: string;
      };
      if (!r.ok || !d.id)
        throw new Error(d.error || "It couldn't be queued. Try again.");
      const j = jobOf(d.id, product, kind, d.now);
      keep(j);
      setSt({ s: "wait", job: j });
    } catch (e) {
      setSt({ s: "error", msg: e instanceof Error ? e.message : "Try again." });
    }
  };

  const deliver = async (share: boolean, url: string, kind: HqKind) => {
    const name = `${file}-hq.${kind}`;
    try {
      const blob = await (await fetch(url)).blob();
      const f = new File([blob], name, { type: blob.type });
      if (share && navigator.canShare?.({ files: [f] })) {
        await navigator.share({ files: [f] });
        return;
      }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    } catch {
      /* cancelled */
    }
  };

  const waiting = st.s === "wait";
  return (
    <div className={s.hq}>
      <p className={s.hqHead}>
        <Sparkles aria-hidden /> <b>High quality (slower)</b>
      </p>
      <p className={s.hqNote}>
        Made on our servers: print sharp text, vector borders, 2160 × 2700.
      </p>
      {products.length > 1 && (
        <div className={s.hqPick} role="group" aria-label="Which map">
          {products.map((p) => (
            <button
              key={p}
              type="button"
              disabled={waiting}
              aria-pressed={p === product}
              onClick={() => setPicked(p)}
            >
              {HQ_PRODUCTS[p].label}
            </button>
          ))}
        </div>
      )}
      <div className={s.kinds} style={{ "--n": kinds.length } as CSSProperties}>
        {kinds.map((k, i) => {
          const Icon = ICON[k];
          return (
            <button
              key={k}
              type="button"
              disabled={waiting}
              aria-pressed={(st.s === "done" || waiting) && st.job?.kind === k}
              onClick={() => go(k)}
              className={s.kind}
              style={{ "--i": i } as CSSProperties}
            >
              <span className={s.orb}>
                <Icon aria-hidden />
              </span>
              <b>{HQ_KINDS[k].name}</b>
              <small>{HQ_KINDS[k].size}</small>
            </button>
          );
        })}
      </div>
      {st.s === "wait" && (
        <div className={s.status} role="status">
          <span>
            {st.working
              ? `Making it now, ${HQ_KINDS[st.job.kind].wait}…`
              : st.job.now || !st.job.id
                ? "Starting…"
                : "Queued. You can leave this page: a note at the bottom of the screen tells you when it's ready."}
          </span>
          <i className={s.bar} data-busy>
            <b />
          </i>
        </div>
      )}
      {st.s === "error" && <p className="text-xs text-muted">{st.msg}</p>}
      {st.s === "done" && (
        <div className={s.out}>
          <div className={s.frame}>
            {st.job.kind === "mp4" ? (
              <video src={st.url} autoPlay muted loop playsInline />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- the finished file from storage
              <img src={st.url} alt="The high-quality map" />
            )}
          </div>
          <div className={s.acts}>
            <button
              type="button"
              className={s.act}
              onClick={() => deliver(true, st.url, st.job.kind)}
            >
              <Share2 aria-hidden /> Share
            </button>
            <button
              type="button"
              className={s.act}
              onClick={() => deliver(false, st.url, st.job.kind)}
            >
              <Download aria-hidden /> Save
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
