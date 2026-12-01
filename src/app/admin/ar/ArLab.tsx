"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  Camera,
  Clock,
  Download,
  FolderOpen,
  Radar,
  Save,
  Trash2,
  Upload,
} from "lucide-react";
import type { Built } from "@/features/ar/volume";
import {
  ArControls,
  PRODUCTS,
  START,
  type ArSettings,
} from "@/features/ar/controls";
import { dropSave, recordSave, type ArSave } from "./actions";

const ArCamera = dynamic(() => import("@/features/ar/ArCamera"), {
  ssr: false,
});
const ArPreview = dynamic(() => import("@/features/ar/ArPreview"), {
  ssr: false,
});

type Ev = {
  slug: string;
  name: string;
  when: string;
  radar: string;
  base: string;
};
type Have = {
  b: Built;
  title: string;
  /** Where it came from: a live scan is placed where it is; the rest in front of you. */
  kind: "live" | "example" | "saved";
  base?: string;
  /** Already on the site (opened from Saved scans). */
  saved?: boolean;
};

const btn =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-line px-4 text-sm font-bold disabled:opacity-50";
const lit =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-[var(--lit-line)] bg-[var(--lit)] px-4 text-sm font-bold text-accent shadow-[var(--glow)] disabled:opacity-50";
const input =
  "min-h-11 w-full rounded-xl border border-line bg-bg px-3 text-sm";
const mb = (n: number) => `${(n / 1048576).toFixed(1)} MB`;
const ct = (iso: string) =>
  new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/Chicago",
  }) + " CT";

/** Where the phone is (high accuracy), or why not. */
const locate = () =>
  new Promise<{ lat: number; lon: number }>((ok, no) =>
    navigator.geolocation
      ? navigator.geolocation.getCurrentPosition(
          (p) => ok({ lat: p.coords.latitude, lon: p.coords.longitude }),
          () => no(new Error("Location is off. Turn it on for this site.")),
          { enableHighAccuracy: true, timeout: 20_000, maximumAge: 60_000 },
        )
      : no(new Error("This device can't share its location.")),
  );

/** The storms' motion near a place (NEXRAD storm tracks), for storm-relative velocity. */
async function motionNear(lat: number, lon: number) {
  try {
    const r = await fetch(
      `/api/ar/cells?lat=${lat.toFixed(2)}&lon=${lon.toFixed(2)}`,
    );
    const d = (await r.json()) as { cells?: { drct: number; mph: number }[] };
    const ms = (d.cells ?? []).filter((c) => c.mph > 0);
    if (!ms.length) return null;
    const mid = (xs: number[]) => xs.sort((a, b) => a - b)[xs.length >> 1];
    const u = mid(
      ms.map(
        (c) => c.mph * 0.44704 * Math.sin(((c.drct + 180) * Math.PI) / 180),
      ),
    );
    const v = mid(
      ms.map(
        (c) => c.mph * 0.44704 * Math.cos(((c.drct + 180) * Math.PI) / 180),
      ),
    );
    return { u, v };
  } catch {
    return null;
  }
}

/** Admin → AR: build or open a 3D scan, look at it, take it into the camera, and save it if wanted. */
export function ArLab({ saves, events }: { saves: ArSave[]; events: Ev[] }) {
  const [tab, setTab] = useState<"live" | "example" | "saved">("live");
  const [have, setHave] = useState<Have | null>(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [set, setSet] = useState<ArSettings>(START);
  const [pick, setPick] = useState(events[0]?.slug ?? "");
  const [ar, setAr] = useState(false);
  const [me, setMe] = useState<{ lat: number; lon: number } | null>(null);
  const ctl = useRef<AbortController | null>(null);
  useEffect(() => () => ctl.current?.abort(), []);

  const run = async (label: string, job: (s: AbortSignal) => Promise<Have>) => {
    ctl.current?.abort();
    const c = new AbortController();
    ctl.current = c;
    setErr("");
    setBusy(label);
    try {
      const h = await job(c.signal);
      if (c.signal.aborted) return;
      setHave(h);
      const has = Object.keys(h.b.man.frames[0].fields);
      // Open on rotation inside a faint storm when the scan has it.
      setSet((s) => ({ ...s, product: has.includes("azshear") ? 4 : 0 }));
    } catch (e) {
      if (!c.signal.aborted)
        setErr(e instanceof Error ? e.message : "That didn't work. Try again.");
    } finally {
      if (!c.signal.aborted) setBusy("");
    }
  };

  const buildLive = () =>
    run("Finding you…", async (signal) => {
      const at = await locate();
      setMe(at);
      const [
        { nearestSites },
        { newestVolume },
        { readWholeVolume },
        { gridVolume },
      ] = await Promise.all([
        import("@/features/replay/radar/level2/sites"),
        import("@/features/replay/radar/level2/volumes"),
        import("@/features/replay/radar/level2/scan"),
        import("@/features/ar/volume"),
      ]);
      const near = nearestSites(at.lat, at.lon, 3).filter((s) => s.km < 230);
      if (!near.length)
        throw new Error("No NEXRAD radar is within 140 miles of you.");
      let last: unknown = null;
      for (const site of near) {
        try {
          setBusy(`Asking ${site.id} for its newest scan…`);
          const vol = await newestVolume(site.id, signal);
          if (!vol || Date.now() / 1000 - vol.time > 1800) continue;
          const whole = await readWholeVolume(vol, {
            signal,
            onProgress: (p) =>
              setBusy(`Reading ${site.id}'s whole scan: ${mb(p.bytes)}`),
          });
          setBusy("Working out the storms' motion…");
          const motion = (await motionNear(at.lat, at.lon)) ?? { u: 0, v: 0 };
          const tier = document.documentElement.dataset.tier;
          const b = await gridVolume(
            whole,
            {
              lat: at.lat,
              lon: at.lon,
              km: 120,
              n: tier === "low" ? 180 : 240,
              nz: 48,
              top: 16000,
              motion,
              name: `${site.id} newest`,
            },
            (d) => setBusy(`Building the 3D scan: ${Math.round(d * 100)}%`),
          );
          const when = ct(new Date(vol.time * 1000).toISOString());
          return {
            b,
            title: `${site.id} · ${when} · ${Math.round(site.km * 0.621)} mi from you`,
            kind: "live",
          };
        } catch (e) {
          if (signal.aborted) throw e;
          last = e;
        }
      }
      throw last instanceof Error
        ? last
        : new Error(
            "None of the radars near you has a scan from the last half hour.",
          );
    });

  const openExample = () => {
    const ev = events.find((e) => e.slug === pick);
    if (!ev) return;
    return run(`Opening ${ev.name}…`, async () => {
      const { loadEvent } = await import("@/features/ar/volume");
      return {
        b: await loadEvent(ev.base),
        title: `${ev.name} · ${ev.when} · ${ev.radar}`,
        kind: "example",
        base: ev.base,
      };
    });
  };

  const openSaved = (s: ArSave) =>
    run(`Opening ${s.name}…`, async () => {
      const [{ supabaseBrowser }, { unpack }] = await Promise.all([
        import("@/lib/supabase/browser"),
        import("@/features/ar/volume"),
      ]);
      const { data, error } = await supabaseBrowser()
        .storage.from("ar-scans")
        .download(s.path);
      if (error || !data) throw new Error("That file couldn't be read.");
      return {
        b: await unpack(data),
        title: `${s.name}${s.scan_at ? ` · ${ct(s.scan_at)}` : ""}`,
        kind: "saved",
        saved: true,
      };
    });

  const openFile = (f: File) =>
    run(`Opening ${f.name}…`, async () => {
      const { unpack } = await import("@/features/ar/volume");
      const b = await unpack(f);
      return { b, title: f.name.replace(/\.sswx3d$/, ""), kind: "saved" };
    });

  const startAr = async () => {
    // iPhone asks for motion and compass on a tap.
    const DOE = (
      window as unknown as {
        DeviceOrientationEvent?: { requestPermission?: () => Promise<string> };
      }
    ).DeviceOrientationEvent;
    if (DOE?.requestPermission)
      await DOE.requestPermission().catch(() => "denied");
    if (!me && have?.kind !== "example")
      await locate().then(setMe, () => undefined);
    setAr(true);
  };

  const has = have ? Object.keys(have.b.man.frames[0].fields) : [];
  return (
    <div className="grid gap-4">
      <section className="panel grid gap-3 p-4">
        <div className="grid grid-cols-3 gap-1.5" role="tablist">
          {(
            [
              ["live", "Newest near me", Radar],
              ["example", "Example storm", Camera],
              ["saved", "Saved scans", FolderOpen],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className="grid min-h-14 place-items-center gap-0.5 rounded-2xl border border-line px-2 py-1.5 text-xs font-bold aria-selected:border-[var(--lit-line)] aria-selected:bg-[var(--lit)] aria-selected:text-accent"
            >
              <Icon className="size-4" aria-hidden />
              {label}
            </button>
          ))}
        </div>
        {tab === "live" && (
          <div className="grid gap-2">
            <p className="text-sm text-muted">
              Reads the newest full scan (every tilt) from the radar nearest
              you, straight from NOAA, and builds it in 3D on this phone: about
              10 to 20 MB and 10 to 30 seconds.
            </p>
            <button
              type="button"
              className={lit}
              disabled={!!busy}
              onClick={buildLive}
            >
              <Radar className="size-4" aria-hidden /> Build the newest scan
            </button>
          </div>
        )}
        {tab === "example" && (
          <div className="grid gap-2">
            <p className="text-sm text-muted">
              A famous tornado from StormScope History, placed in front of you
              wherever you are.
            </p>
            <select
              className={input}
              value={pick}
              onChange={(e) => setPick(e.target.value)}
              aria-label="Example storm"
            >
              {events.map((e) => (
                <option key={e.slug} value={e.slug}>
                  {e.name} · {e.when.split(",")[0]}
                </option>
              ))}
            </select>
            <button
              type="button"
              className={lit}
              disabled={!!busy}
              onClick={openExample}
            >
              <Camera className="size-4" aria-hidden /> Open this storm
            </button>
          </div>
        )}
        {tab === "saved" && (
          <div className="grid gap-2">
            {saves.length === 0 && (
              <p className="text-sm text-muted">
                Nothing saved on the site yet.
              </p>
            )}
            <ul className="grid gap-1.5">
              {saves.map((s) => (
                <SavedRow
                  key={s.id}
                  s={s}
                  open={() => openSaved(s)}
                  busy={!!busy}
                />
              ))}
            </ul>
            <label className={`${btn} cursor-pointer`}>
              <Upload className="size-4" aria-hidden /> Open a scan saved on
              your phone
              <input
                type="file"
                accept=".sswx3d,application/octet-stream"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void openFile(f);
                  e.target.value = "";
                }}
              />
            </label>
          </div>
        )}
        {busy && (
          <p className="text-sm text-accent" role="status">
            {busy}
          </p>
        )}
        {err && <p className="text-sm text-[var(--danger,#ff6b6b)]">{err}</p>}
      </section>

      {have && (
        <section className="panel grid gap-3 p-4">
          <h2 className="font-semibold text-accent">{have.title}</h2>
          <ArPreview built={have.b} base={have.base} set={set} />
          <ArControls
            set={set}
            change={(p) => setSet((s) => ({ ...s, ...p }))}
            has={has}
            front={have.kind !== "live"}
          />
          <button type="button" className={lit} onClick={startAr}>
            <Camera className="size-4" aria-hidden /> Start camera AR
          </button>
          {have.b.man.couplet && (
            <p className="text-xs text-muted">
              Rotation found: the pink line marks its column up to{" "}
              {have.b.man.couplet.top_km.toFixed(1)} km.
            </p>
          )}
        </section>
      )}

      {have && !have.saved && <SaveBox have={have} />}

      {ar && have && (
        <ArCamera
          built={have.b}
          set={set}
          change={(p) => setSet((s) => ({ ...s, ...p }))}
          has={has}
          me={have.kind === "example" ? null : me}
          close={() => setAr(false)}
        />
      )}
      <p className="text-xs text-muted">
        Products: {PRODUCTS.map((p) => p.label).join(", ")}. Phone compasses are
        often 10 to 20 degrees off; use Turn in the camera view to line a storm
        up with what you see.
      </p>
    </div>
  );
}

function SavedRow({
  s,
  open,
  busy,
}: {
  s: ArSave;
  open: () => void;
  busy: boolean;
}) {
  const [msg, setMsg] = useState("");
  return (
    <li className="flex flex-wrap items-center gap-2 rounded-2xl border border-line p-2.5">
      <div className="grid min-w-0 flex-1 gap-0.5">
        <b className="truncate text-sm">{s.name}</b>
        <small className="text-xs text-muted">
          {s.radar ? `${s.radar} · ` : ""}
          {s.scan_at ? `${ct(s.scan_at)} · ` : ""}
          {mb(s.bytes)}
          {s.expires_at ? ` · deletes ${ct(s.expires_at)}` : " · kept"}
        </small>
        {msg && <small className="text-xs text-accent">{msg}</small>}
      </div>
      <button type="button" className={btn} onClick={open} disabled={busy}>
        Open
      </button>
      <button
        type="button"
        className={btn}
        aria-label={`Delete ${s.name}`}
        onClick={async () => {
          if (!confirm(`Delete "${s.name}"?`)) return;
          const r = await dropSave(s.id);
          setMsg(r?.error ?? r?.ok ?? "");
        }}
      >
        <Trash2 className="size-4" aria-hidden />
      </button>
    </li>
  );
}

/** Three ways to keep a scan, none automatic: on the phone, on the site, or on the site until a set time. */
function SaveBox({ have }: { have: Have }) {
  const [name, setName] = useState(
    have.title.split(" · ").slice(0, 2).join(" "),
  );
  const [until, setUntil] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const file = async () => (await import("@/features/ar/volume")).pack(have.b);
  const slug =
    name
      .replace(/[^\w-]+/g, "-")
      .replace(/-+/g, "-")
      .slice(0, 60) || "ar-scan";

  const toPhone = async () => {
    setBusy(true);
    setMsg("Packing the scan…");
    try {
      const blob = await file();
      const f = new File([blob], `${slug}.sswx3d`, { type: blob.type });
      if (navigator.canShare?.({ files: [f] })) {
        await navigator
          .share({ files: [f], title: name })
          .catch(() => undefined);
      } else {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = f.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
      }
      setMsg(
        `Saved to your phone (${mb(blob.size)}). Open it any time from Saved scans.`,
      );
    } catch {
      setMsg("It couldn't be packed on this phone.");
    } finally {
      setBusy(false);
    }
  };

  const toSite = async (timed: boolean) => {
    if (timed && !until)
      return setMsg("Pick the date and time it deletes itself.");
    setBusy(true);
    setMsg("Uploading…");
    try {
      const blob = await file();
      const { supabaseBrowser } = await import("@/lib/supabase/browser");
      const path = `${crypto.randomUUID()}.sswx3d`;
      const { error } = await supabaseBrowser()
        .storage.from("ar-scans")
        .upload(path, blob, { contentType: "application/octet-stream" });
      if (error) throw error;
      const m = have.b.man;
      const r = await recordSave({
        path,
        name,
        radar: m.radar?.id ?? null,
        scanAt: m.frames[0].time ?? null,
        bytes: blob.size,
        expires: timed ? new Date(until).toISOString() : null,
      });
      setMsg(r?.error ?? r?.ok ?? "");
    } catch {
      setMsg("The upload didn't go through. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel grid gap-3 p-4">
      <h2 className="font-semibold text-accent">Save this scan</h2>
      <p className="text-sm text-muted">
        Nothing is saved unless you pick one.
      </p>
      <label className="grid gap-1 text-sm">
        Name
        <input
          className={input}
          value={name}
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <div className="grid gap-2 sm:grid-cols-2">
        <button type="button" className={btn} disabled={busy} onClick={toPhone}>
          <Download className="size-4" aria-hidden /> Save to my phone
        </button>
        <button
          type="button"
          className={btn}
          disabled={busy}
          onClick={() => toSite(false)}
        >
          <Save className="size-4" aria-hidden /> Save on the site
        </button>
      </div>
      <div className="grid gap-2 rounded-2xl border border-line p-3">
        <label className="grid gap-1 text-sm">
          Timed save: deletes itself after
          <input
            className={input}
            type="datetime-local"
            value={until}
            onChange={(e) => setUntil(e.target.value)}
          />
        </label>
        <button
          type="button"
          className={btn}
          disabled={busy}
          onClick={() => toSite(true)}
        >
          <Clock className="size-4" aria-hidden /> Timed save
        </button>
      </div>
      {msg && (
        <p className="text-sm text-accent" role="status">
          {msg}
        </p>
      )}
    </section>
  );
}
