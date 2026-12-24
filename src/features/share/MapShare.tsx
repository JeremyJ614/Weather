"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { createPortal } from "react-dom";
import {
  Clapperboard,
  Download,
  Film,
  Image as Picture,
  Play,
  Send,
  Sparkles,
  Map as MapIcon,
  TriangleAlert,
  X,
} from "lucide-react";
import { reportError } from "@/features/replay/report";
import { OUTDATED, outdated, saveFile, shareFile } from "./only";
import {
  SHAPES,
  SPEEDS,
  shapeOf,
  type Cast,
  type CastFormat,
} from "./cast/types";
import type { Order, Studio } from "./cast/film";
import s from "./MapShare.module.css";

const KINDS: [CastFormat, string, typeof Film][] = [
  ["image", "Picture", Picture],
  ["gif", "GIF", Film],
  ["video", "Video", Clapperboard],
];
type Made = { blob: Blob; url: string; size: string };

const keyOf = (o: Order) =>
  [
    o.format,
    o.shape,
    o.plain,
    o.warnings,
    o.format === "image" ? "" : o.speed,
  ].join();

/**
 * Share and Download for a looping map (ZW1): two buttons that open a studio, where the live map
 * is filmed as it stands (./cast). The picture is made at once; a GIF or a video plays on the
 * sheet while it is being made. `onFilming` tells the page to leave its map alone meanwhile.
 */
export default function MapShare({
  cast,
  file,
  onFilming,
  ask,
}: {
  cast: () => Promise<Cast>;
  file: string;
  onFilming?: (on: boolean) => void;
  /** Opens it from elsewhere on the page: a new `n` each time. */
  ask?: { n: number; as: "share" | "save" };
}) {
  const [open, setOpen] = useState<false | "share" | "save">(false);
  const [n, as] = [ask?.n ?? 0, ask?.as ?? "share"];
  useEffect(() => {
    if (!n) return;
    const t = setTimeout(() => setOpen(as), 0);
    return () => clearTimeout(t);
  }, [n, as]);
  return (
    <>
      <div className={s.console}>
        <button type="button" onClick={() => setOpen("share")}>
          <span className={s.lens}>
            <Send aria-hidden />
          </span>
          <span className={s.words}>
            <b>Share</b>
            <small>This map, live</small>
          </span>
        </button>
        <button type="button" onClick={() => setOpen("save")}>
          <span className={s.lens}>
            <Download aria-hidden />
          </span>
          <span className={s.words}>
            <b>Download</b>
            <small>Photo or video</small>
          </span>
        </button>
      </div>
      {open && (
        <Sheet
          cast={cast}
          file={file}
          first={open}
          onFilming={onFilming}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

function Sheet({
  cast,
  file,
  first,
  onFilming,
  onClose,
}: {
  cast: () => Promise<Cast>;
  file: string;
  first: "share" | "save";
  onFilming?: (on: boolean) => void;
  onClose: () => void;
}) {
  const box = useRef<HTMLDialogElement>(null);
  const screen = useRef<HTMLDivElement>(null);
  const studio = useRef<Studio | null>(null);
  const ctl = useRef<AbortController | null>(null);
  const line = useRef<Promise<unknown>>(Promise.resolve());
  const [order, setOrder] = useState<Order>({
    format: "image",
    shape: "feed",
    plain: false,
    speed: "normal",
    warnings: true,
  });
  const [made, setMade] = useState<Record<string, Made>>({});
  const [job, setJob] = useState<{
    f: CastFormat;
    done: number;
    total: number;
  } | null>(null);
  const [err, setErr] = useState("");
  const [old, setOld] = useState(false);
  const [note, setNote] = useState("");
  const [seconds, setSeconds] = useState(0);
  const [warned, setWarned] = useState(0);
  const shape = shapeOf(order.shape);
  const out = made[keyOf(order)];
  const urls = useRef<string[]>([]);
  const make = useRef(cast);
  const filming = useRef(onFilming);

  const run = useCallback((o: Order) => {
    ctl.current?.abort();
    const c = new AbortController();
    ctl.current = c;
    setErr("");
    setNote("");
    setJob({ f: o.format, done: 0, total: 0 });
    line.current = line.current.then(async () => {
      if (c.signal.aborted) return;
      try {
        if (!studio.current) {
          const [{ openStudio }, reel] = await Promise.all([
            import("./cast/film"),
            make.current(),
          ]);
          if (c.signal.aborted && !box.current) return reel.restore();
          studio.current = await openStudio(reel);
        }
        const st = studio.current;
        let size = "";
        const blob = await st.make(o, {
          signal: c.signal,
          screen: (x) => {
            size = `${x.width} × ${x.height}`;
            screen.current?.replaceChildren(x);
          },
          progress: (done, total) =>
            !c.signal.aborted && setJob({ f: o.format, done, total }),
        });
        if (c.signal.aborted) return;
        const url = URL.createObjectURL(blob);
        urls.current.push(url);
        setMade((m) => ({ ...m, [keyOf(o)]: { blob, url, size } }));
        setSeconds(st.runs({ ...o, format: "video" }));
        setWarned(st.inView() ?? 0);
      } catch (e) {
        if (c.signal.aborted || (e as Error).name === "AbortError") return;
        const stale = outdated(e);
        setOld(stale);
        if (!stale) reportError(e, { source: `share map ${o.format}` });
        setErr(
          stale
            ? OUTDATED
            : o.format === "video"
              ? "This device couldn't make a video. Try the GIF."
              : "The map didn't come through that time. Try again.",
        );
      } finally {
        if (ctl.current === c) setJob(null);
      }
    });
  }, []);

  useEffect(() => {
    const d = box.current!;
    const page = document.documentElement;
    const was = page.style.overflow;
    d.showModal();
    page.style.overflow = "hidden";
    const hold = filming.current;
    hold?.(true);
    const files = urls.current;
    return () => {
      page.style.overflow = was;
      ctl.current?.abort();
      // The file being made stops at its next frame; the map goes back after it.
      void line.current.then(() => {
        studio.current?.close();
        studio.current = null;
        hold?.(false);
      });
      setTimeout(() => files.forEach((u) => URL.revokeObjectURL(u)), 30_000);
    };
  }, []);

  // The picture is made at once, and again when its shape or its look changes: on the GIF and
  // Video tabs it stands in as the preview.
  const { shape: sh, plain, warnings } = order;
  const still = keyOf({ ...order, format: "image" });
  const has = !!made[still];
  useEffect(() => {
    if (has) return;
    // A beat later, so tapping through the shapes only draws the one landed on.
    const t = setTimeout(
      () =>
        run({
          format: "image",
          shape: sh,
          plain,
          warnings,
          speed: "normal",
        }),
      60,
    );
    return () => clearTimeout(t);
  }, [sh, plain, warnings, has, run]);

  const set = (o: Partial<Order>) => {
    // A change stops a film that no longer matches it; the picture carries on.
    if (job && job.f !== "image") {
      ctl.current?.abort();
      setJob(null);
    }
    setErr("");
    setNote("");
    setOrder((x) => ({ ...x, ...o }));
  };
  const deliver = async (share: boolean) => {
    if (!out) return;
    const ext = out.blob.type.split("/")[1] ?? "png";
    const f = new File(
      [out.blob],
      `${file}-${order.shape}${plain ? "-map" : ""}.${ext}`,
      { type: out.blob.type },
    );
    if (share)
      return setNote(
        await shareFile(f, plain ? {} : { title: "SSWX Weather Center" }),
      );
    saveFile(f);
    setNote("Saved to your device.");
  };
  const wants = order.format === "video" ? "video" : "GIF";
  const busy = job && (job.f === order.format || order.format === "image");
  const part = job?.total ? job.done / job.total : 0;
  const preview = out ?? made[still];
  const close = () => {
    box.current?.close();
  };
  return createPortal(
    <dialog
      ref={box}
      className={s.sheet}
      aria-label="Share this map"
      onClose={onClose}
      onClick={(e) => e.target === box.current && close()}
    >
      <div className={s.body}>
        <div className={s.top}>
          <span>
            <b>{first === "save" ? "Download" : "Share"}</b>
            <small>The map on your screen, at full quality</small>
          </span>
          <button
            type="button"
            className={s.close}
            aria-label="Close"
            onClick={close}
          >
            <X aria-hidden />
          </button>
        </div>

        <div className={s.room}>
          <div
            className={s.frame}
            data-shape={order.shape}
            style={
              {
                "--ratio": `${shape.w} / ${shape.h}`,
                "--r": shape.w / shape.h,
              } as CSSProperties
            }
          >
            <div ref={screen} className={s.live} aria-hidden />
            {preview && !(busy && job.f !== "image") && (
              <div key={preview.url} className={s.done}>
                {out && order.format === "video" ? (
                  <video src={out.url} autoPlay muted loop playsInline />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element -- a local preview of the file just made
                  <img src={preview.url} alt="The file to share" />
                )}
              </div>
            )}
            {!preview && <span className={s.haze} aria-hidden />}
            {order.format !== "image" && !out && !busy && preview && (
              <button
                type="button"
                className={s.play}
                aria-label={`Make the ${wants}`}
                onClick={() => run(order)}
              >
                <Play aria-hidden />
              </button>
            )}
            {busy && (
              <div className={s.work} role="status">
                <span
                  className={s.ring}
                  data-still={job.f === "image"}
                  style={{ "--p": part } as CSSProperties}
                  aria-hidden
                >
                  <svg viewBox="0 0 44 44">
                    <circle cx="22" cy="22" r="19" />
                    <circle
                      cx="22"
                      cy="22"
                      r="19"
                      pathLength={1}
                      style={{ strokeDashoffset: 1 - Math.max(0.04, part) }}
                    />
                  </svg>
                </span>
                <span>
                  {job.f === "image"
                    ? "Framing your map…"
                    : `Filming frame ${Math.min(Math.floor(job.done) + 1, job.total || 1)} of ${job.total || "…"}`}
                </span>
              </div>
            )}
          </div>
        </div>

        <div className={s.panel}>
          <div
            className={s.kinds}
            role="group"
            aria-label="What to make"
            style={
              {
                "--at": KINDS.findIndex(([f]) => f === order.format),
              } as CSSProperties
            }
          >
            <i className={s.thumb} aria-hidden />
            {KINDS.map(([f, name, Icon]) => (
              <button
                key={f}
                type="button"
                aria-pressed={order.format === f}
                onClick={() => order.format !== f && set({ format: f })}
              >
                <Icon aria-hidden /> {name}
              </button>
            ))}
          </div>
          <div className={s.row} role="group" aria-label="Shape">
            {SHAPES.map((x) => (
              <button
                key={x.id}
                type="button"
                className={s.chip}
                aria-pressed={order.shape === x.id}
                onClick={() => order.shape !== x.id && set({ shape: x.id })}
              >
                <i
                  className={s.outline}
                  style={{ aspectRatio: `${x.w} / ${x.h}` }}
                  aria-hidden
                />
                <span>
                  <b>{x.name}</b>
                  <small>{x.ratio}</small>
                </span>
              </button>
            ))}
          </div>
          <div className={s.row} role="group" aria-label="Design">
            {[false, true].map((p) => (
              <button
                key={String(p)}
                type="button"
                className={s.chip}
                aria-pressed={plain === p}
                onClick={() => plain !== p && set({ plain: p })}
              >
                {p ? <MapIcon aria-hidden /> : <Sparkles aria-hidden />}
                <b>{p ? "Map only" : "Full design"}</b>
              </button>
            ))}
            {(warned > 0 || !warnings) && (
              <button
                type="button"
                className={s.chip}
                aria-pressed={warnings}
                onClick={() => set({ warnings: !warnings })}
              >
                <TriangleAlert aria-hidden />
                <b>Warnings</b>
              </button>
            )}
          </div>
          {order.format !== "image" && (
            <div className={s.row} role="group" aria-label="Speed">
              {SPEEDS.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  className={s.chip}
                  aria-pressed={order.speed === x.id}
                  onClick={() => order.speed !== x.id && set({ speed: x.id })}
                >
                  <b>{x.name}</b>
                </button>
              ))}
            </div>
          )}
          <p className={s.line} role="status">
            {err ? (
              <>
                {err}{" "}
                <button
                  type="button"
                  onClick={() => (old ? location.reload() : run(order))}
                >
                  {old ? "Reload the page" : "Try again"}
                </button>
              </>
            ) : (
              note ||
              (out
                ? `${out.size} · ${(out.blob.size / 1048576).toFixed(1)} MB${order.format === "image" ? "" : ` · ${order.speed} speed`}`
                : order.format === "image"
                  ? "Taking the picture from the map on your screen."
                  : seconds
                    ? "It plays here when it's done. Keep this open."
                    : "")
            )}
          </p>
          <div className={s.acts}>
            {out || order.format === "image" ? (
              (["share", "save"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  className={s.act}
                  data-main={first === k}
                  disabled={!out}
                  onClick={() => deliver(k === "share")}
                >
                  <span className={s.lens}>
                    {k === "share" ? (
                      <Send aria-hidden />
                    ) : (
                      <Download aria-hidden />
                    )}
                  </span>
                  <b>{k === "share" ? "Share it" : "Save it"}</b>
                </button>
              ))
            ) : (
              <button
                type="button"
                className={s.act}
                data-main
                data-wide
                disabled={!!busy}
                onClick={() => run(order)}
              >
                <span className={s.lens}>
                  <Clapperboard aria-hidden />
                </span>
                <b>{busy ? `Making the ${wants}…` : `Make the ${wants}`}</b>
              </button>
            )}
          </div>
        </div>
      </div>
    </dialog>,
    document.body,
  );
}
