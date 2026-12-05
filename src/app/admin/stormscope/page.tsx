import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { DropButton, ScanForm } from "./ScanForm";
import { LazyLoopBuilder } from "./LazyLoopBuilder";

export const metadata: Metadata = {
  title: "StormScope scans · Admin · StormSync Media",
};
export const dynamic = "force-dynamic";

const RAW = "https://raw.githubusercontent.com/JeremyJ614/Weather/scope-live";
type Req = {
  id: string;
  action: string;
  radar: string | null;
  at: string;
  name: string | null;
  keep: boolean;
  volume: string | null;
  status: string;
  error: string | null;
  created_at: string;
};
type Vol = {
  id: string;
  radar: string;
  time: string;
  name: string;
  keep?: boolean;
  /** Scans in a loop (Fix list #44 item 6); one when missing. */
  frames?: number;
};
const STATUS: Record<string, string> = {
  queued: "Waiting to start",
  working: "Building",
  done: "Ready",
  failed: "Didn't build",
};

/**
 * Admin → StormScope scans: build a 3D scan of any storm from NOAA's free Level II archive (the
 * newest scan, or any since 1991) on GitHub Actions, and choose which stay in History.
 */
export default async function ScopeAdmin() {
  const { supabase } = await requireAdmin("stormscope");
  const [{ data }, idx] = await Promise.all([
    supabase
      .from("scope_requests")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(15),
    fetch(`${RAW}/index.json`, { cache: "no-store" })
      .then(async (r): Promise<{ volumes?: Vol[] }> => (r.ok ? r.json() : {}))
      .catch((): { volumes?: Vol[] } => ({})),
  ]);
  const reqs = (data ?? []) as Req[];
  const all = idx.volumes ?? [];
  // About 1.2 MB a scan; the branch holding them stays comfortable under about 500 MB.
  const scansSaved = all.reduce((n, v) => n + (v.frames ?? 1), 0);
  const mb = Math.round(scansSaved * 1.2);
  return (
    <main className="mx-auto grid max-w-2xl grid-cols-[minmax(0,1fr)] gap-4 px-4 pt-6 pb-24">
      <section className="grid gap-2">
        <h1 className="display text-3xl text-accent">StormScope scans</h1>
        <p className="text-sm text-muted">
          Turn any storm into a 3D scan: the newest scan from its radar, or any
          scan since 1991. It&apos;s built on GitHub from NOAA&apos;s free radar
          archive, so it costs nothing. The tornado&apos;s couplet is found and
          marked by itself.
        </p>
      </section>
      <ScanForm />
      <LazyLoopBuilder />
      <section className="panel grid gap-2 p-4">
        <h2 className="text-lg font-semibold text-accent">Recent requests</h2>
        {reqs.length ? (
          <ul className="grid gap-2">
            {reqs.map((r) => (
              <li
                key={r.id}
                className="grid gap-0.5 border-b border-line pb-2 text-sm last:border-0"
              >
                <span>
                  <b>
                    {r.action === "drop"
                      ? `Remove ${r.volume}`
                      : r.name || `${r.radar ?? "Nearest radar"} scan`}
                  </b>{" "}
                  ·{" "}
                  {r.at === "latest"
                    ? "newest scan"
                    : `${r.at.replace("T", " ")} UTC`}
                  {r.keep ? " · History" : ""}
                </span>
                <span className="text-xs text-muted">
                  {STATUS[r.status] ?? r.status}
                  {r.error ? `: ${r.error}` : ""}
                  {r.status === "done" && r.volume && r.action === "build" && (
                    <>
                      {" · "}
                      <Link
                        href={`/stormscope?scan=${r.volume}`}
                        className="text-accent underline"
                      >
                        Open it
                      </Link>
                    </>
                  )}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">Nothing loaded yet.</p>
        )}
      </section>
      <section className="panel grid gap-2 p-4">
        <h2 className="text-lg font-semibold text-accent">Saved scans</h2>
        <p className="text-xs text-muted">
          {scansSaved} scan{scansSaved === 1 ? "" : "s"} saved, about {mb} MB of
          a comfortable 500 MB ({Math.max(0, Math.floor((500 - mb) / 1.2))} more
          scans fit). Delete what you don&apos;t need; History ones show in
          StormScope after the famous tornadoes.
        </p>
        <div
          className="h-2 overflow-hidden rounded-full bg-[var(--line)]"
          role="img"
          aria-label={`${mb} of 500 MB used`}
        >
          <i
            className="block h-full rounded-full bg-[var(--accent)]"
            style={{ width: `${Math.min(100, (mb / 500) * 100)}%` }}
          />
        </div>
        {all.length ? (
          <ul className="grid gap-2">
            {all.map((v) => (
              <li
                key={v.id}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 text-sm"
              >
                <span>
                  <b>{v.name}</b>
                  <span className="block text-xs text-muted">
                    {v.radar} · {v.time}
                    {(v.frames ?? 1) > 1 ? ` · ${v.frames} scans` : ""}
                    {v.keep ? " · History" : ""}
                  </span>
                </span>
                <DropButton volume={v.id} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">None yet.</p>
        )}
      </section>
    </main>
  );
}
