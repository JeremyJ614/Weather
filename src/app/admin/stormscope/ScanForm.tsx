"use client";

import { useActionState, useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { PlaceSearch } from "@/features/location/PlaceSearch";
import { dropScan, queueScan, type ScanState } from "./actions";

const field =
  "min-h-10 w-full rounded-xl border border-line bg-bg px-3 text-sm text-text";

/** The form: where, which radar, which scan, and whether it joins History. */
export function ScanForm() {
  const [state, action, pending] = useActionState(queueScan, null);
  const [place, setPlace] = useState<{
    label: string;
    lat: number;
    lon: number;
  } | null>(null);
  const [when, setWhen] = useState<"latest" | "past">("latest");
  const [local, setLocal] = useState("");
  // The picker gives this device's local time; the archive is in UTC.
  const at =
    when === "latest" || !local
      ? "latest"
      : new Date(local).toISOString().slice(0, 16);
  return (
    <form action={action} className="panel grid gap-3 p-4">
      <h2 className="text-lg font-semibold text-accent">Load a scan</h2>
      <div className="grid gap-1 text-sm">
        <span className="text-muted">Where the storm is</span>
        <PlaceSearch
          placeholder="Town, state or ZIP"
          onPick={(p) => setPlace(p)}
        />
        {place && (
          <span className="text-xs">
            {place.label} ({place.lat.toFixed(3)}, {place.lon.toFixed(3)})
          </span>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="grid gap-1 text-sm">
          <span className="text-muted">Latitude</span>
          <input
            name="lat"
            inputMode="decimal"
            className={field}
            value={place?.lat ?? ""}
            onChange={(e) =>
              setPlace({
                label: "Typed in",
                lat: Number(e.target.value),
                lon: place?.lon ?? 0,
              })
            }
          />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="text-muted">Longitude</span>
          <input
            name="lon"
            inputMode="decimal"
            className={field}
            value={place?.lon ?? ""}
            onChange={(e) =>
              setPlace({
                label: "Typed in",
                lat: place?.lat ?? 0,
                lon: Number(e.target.value),
              })
            }
          />
        </label>
      </div>
      <label className="grid gap-1 text-sm">
        <span className="text-muted">Radar (blank picks the nearest)</span>
        <input
          name="radar"
          placeholder="KTLX"
          maxLength={4}
          autoCapitalize="characters"
          className={field}
        />
      </label>
      <div className="grid gap-2 text-sm">
        <span className="text-muted">Which scan</span>
        <div className="flex flex-wrap gap-3">
          {(
            [
              ["latest", "The newest (live)"],
              ["past", "A past scan"],
            ] as const
          ).map(([v, l]) => (
            <label key={v} className="flex min-h-9 items-center gap-2">
              <input
                type="radio"
                checked={when === v}
                onChange={() => setWhen(v)}
                className="size-4"
              />
              {l}
            </label>
          ))}
        </div>
        {when === "past" && (
          <input
            type="datetime-local"
            value={local}
            onChange={(e) => setLocal(e.target.value)}
            className={field}
            aria-label="Scan date and time (your time)"
          />
        )}
        <input type="hidden" name="at" value={at} />
        {when === "past" && (
          <span className="text-xs text-muted">
            Your local time; the nearest scan is used. Any date since June 1991.
          </span>
        )}
      </div>
      <label className="grid gap-1 text-sm">
        <span className="text-muted">Name (shown in StormScope)</span>
        <input
          name="name"
          maxLength={80}
          placeholder="Moore, Oklahoma"
          className={field}
        />
      </label>
      <label className="flex min-h-10 items-center gap-2 text-sm">
        <input type="checkbox" name="keep" className="size-4" />
        Keep it in StormScope&apos;s History (otherwise it shows under Live
        until 12 newer scans replace it)
      </label>
      <Button type="submit" variant="primary" disabled={pending}>
        {pending ? "Queueing…" : "Build the 3D scan"}
      </Button>
      {state?.ok && <p className="text-sm text-accent">{state.ok}</p>}
      {state?.error && <p className="text-sm text-red-400">{state.error}</p>}
    </form>
  );
}

/** "Remove from History" for one kept scan. */
export function DropButton({ volume }: { volume: string }) {
  const [msg, setMsg] = useState<ScanState>(null);
  const [pending, start] = useTransition();
  return (
    <span className="grid gap-1">
      <Button
        type="button"
        disabled={pending || !!msg?.ok}
        onClick={() => start(async () => setMsg(await dropScan(volume)))}
      >
        {msg?.ok ? "Removing" : "Remove from History"}
      </Button>
      {(msg?.ok || msg?.error) && (
        <span className="text-xs text-muted">{msg.ok ?? msg.error}</span>
      )}
    </span>
  );
}
