"use client";

import PackCard, { type Item } from "@/features/social/panels/PackCard";
import type { Out, PackRec } from "@/features/social/tray";
import { minutesLeft, type RenderJob } from "@/lib/social/jobs";
import { FITS } from "@/lib/tv/fits";
import type { Busy, Task } from "./useMaker";

const fitFor = (id: string) => FITS.find((x) => x.id === id) ?? FITS[0];
const mb = (n: number) => `${(n / 1048576).toFixed(1)} MB`;
const KIND = { image: "Picture", gif: "GIF", video: "Video" } as const;

/** One shape (or the cover) of a pack, as a file to make. */
export const taskOf = (p: PackRec, it: PackRec["items"][number]): Task => ({
  id: it.id,
  recipe: { ...p.recipe, fit: it.fit, pack: [], cover: false },
  label: `${p.title} · ${it.cover ? "Cover" : fitFor(it.fit).label}`,
  pack: p.id,
  cover: it.cover,
});

/** Everything finished or on its way: posting packs with their words, then single files. */
export default function Results({
  packs,
  outs,
  jobs,
  busy,
  sending,
  clock,
  onFetch,
  onAgain,
  onKeep,
  onRemake,
  onDropPack,
  onDropOut,
}: {
  packs: PackRec[];
  outs: Out[];
  jobs: RenderJob[];
  busy: Busy | null;
  /** Clips are on their way to the server right now. */
  sending: boolean;
  clock: number;
  onFetch: (j: RenderJob) => Promise<File>;
  onAgain: (j: RenderJob) => void;
  onKeep: (j: RenderJob[], keep: boolean) => void;
  onRemake: (p: PackRec, t: Task) => void;
  onDropPack: (id: string, jobs: RenderJob[], outs: Out[]) => void;
  onDropOut: (id: string) => void;
}) {
  const ofOut = (o: Out, label: string): Item => ({
    id: o.id,
    label,
    size: `${o.w}×${o.h} · ${mb(o.file.size)}`,
    state: "ready",
    url: o.url,
    video: o.kind === "video",
    ar: o.w / o.h,
    get: async () => o.file,
  });
  const ofJob = (j: RenderJob, poster?: string): Item => {
    const f = fitFor(j.fit);
    return {
      id: j.id,
      label: f.label,
      size:
        j.w && j.h
          ? `${j.w}×${j.h}${j.bytes ? ` · ${mb(j.bytes)}` : ""}`
          : undefined,
      state:
        j.status === "done"
          ? "ready"
          : j.status === "queued" || j.status === "working"
            ? "making"
            : "failed",
      say: j.status === "expired" ? "Expired" : undefined,
      p: j.progress,
      poster,
      ar: f.w / f.h,
      get: () => onFetch(j),
      again: () => onAgain(j),
    };
  };
  const server = (js: RenderJob[]) => {
    const done = js.filter((j) => j.status === "done");
    const kept = done.length > 0 && done.every((j) => j.kept);
    const mins = done
      .filter((j) => !j.kept)
      .map((j) => minutesLeft(j, clock) ?? 0);
    const left = mins.length ? Math.min(...mins) : 0;
    return {
      hint: js.some((j) => j.status === "queued" || j.status === "working")
        ? "The server is making these. You can close the page and come back."
        : kept
          ? "Kept until you remove them."
          : left
            ? `The server holds these for ${left} more minute${left === 1 ? "" : "s"}.`
            : undefined,
      keep: done.length
        ? { on: kept, toggle: () => onKeep(done, !kept) }
        : undefined,
    };
  };

  const cards = packs.map((p) => {
    const js = jobs.filter((j) => j.pack === p.id);
    const own = outs.filter((o) => o.pack === p.id);
    const cover = own.find((o) => o.cover)?.url;
    const items = p.items.map((it): Item => {
      const f = fitFor(it.fit);
      const label = it.cover ? "Cover" : f.label;
      const o = own.find((x) => x.id === it.id);
      if (o) return ofOut(o, label);
      const j = it.cover ? undefined : js.find((x) => x.fit === it.fit);
      if (j) return ofJob(j, cover);
      const going =
        sending || busy?.id === it.id || !!busy?.line.includes(it.id);
      return {
        id: it.id,
        label,
        state: going ? "making" : "failed",
        p: busy?.id === it.id ? busy.p : 0,
        ar: f.w / f.h,
        get: () => Promise.reject(new Error("This one isn't made yet.")),
        again: () => onRemake(p, taskOf(p, it)),
      };
    });
    return {
      at: p.at,
      id: p.id,
      node: (
        <PackCard
          key={p.id}
          title={p.title}
          name={`sswx-${p.recipe.scene}-post`}
          caption={p.caption}
          items={items}
          {...server(js)}
          onDrop={() => onDropPack(p.id, js, own)}
        />
      ),
    };
  });
  // A pack started on another device: this one knows it from the server's list alone.
  const far = new Map<string, RenderJob[]>();
  for (const j of jobs)
    if (j.pack && !packs.some((p) => p.id === j.pack))
      far.set(j.pack, [...(far.get(j.pack) ?? []), j]);
  for (const [id, js] of far)
    cards.push({
      at: Date.parse(js[0].created_at),
      id,
      node: (
        <PackCard
          key={id}
          title={js[0].label.replace(/ · [^·]*$/, "")}
          name={`sswx-${js[0].scene}-post`}
          caption={js[0].caption}
          items={js.map((j) => ofJob(j))}
          {...server(js)}
          onDrop={() => onDropPack(id, js, [])}
        />
      ),
    });
  for (const o of outs)
    if (!o.pack || !packs.some((p) => p.id === o.pack))
      cards.push({
        at: o.at,
        id: o.id,
        node: (
          <PackCard
            key={o.id}
            title={o.label}
            name={o.file.name.replace(/\.\w+$/, "")}
            items={[ofOut(o, KIND[o.kind])]}
            onDrop={() => onDropOut(o.id)}
          />
        ),
      });
  return <>{cards.sort((a, b) => b.at - a.at).map((c) => c.node)}</>;
}
