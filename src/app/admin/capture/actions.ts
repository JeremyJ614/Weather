"use server";

import { requireAdmin } from "@/lib/auth/admin-guard";

export type CaptureState = { ok?: string; error?: string } | null;

const SHAPES: Record<string, [number, number]> = {
  phone: [1080, 2400],
  story: [1080, 1920],
  square: [1080, 1080],
  wide: [1920, 1080],
};

/** Queues a capture; starts the workflow at once when Vercel has GITHUB_DISPATCH_TOKEN. */
export async function queueCapture(
  _: CaptureState,
  fd: FormData,
): Promise<CaptureState> {
  const { supabase } = await requireAdmin("capture");
  const path = String(fd.get("path") ?? "").trim();
  const kind = String(fd.get("kind") ?? "png");
  const shape = SHAPES[String(fd.get("shape"))] ?? SHAPES.phone;
  const secs = Math.min(
    kind === "gif" ? 10 : 30,
    Math.max(2, Number(fd.get("secs")) || 6),
  );
  if (!/^\/[A-Za-z0-9/_.?=&%#:,-]*$/.test(path) || path.length > 300)
    return {
      error: "Pick a page of this site (an address that starts with /).",
    };
  if (!["png", "gif", "mp4"].includes(kind))
    return { error: "Pick picture, GIF or video." };
  // Phone pictures are taller than the screen shape so the page reads; videos use the frame.
  const [w, h] = kind === "png" ? shape : shape[1] > 1920 ? [720, 1600] : shape;
  const { error } = await supabase
    .from("page_captures")
    .insert({ path, kind, w, h, secs });
  if (error) return { error: "It couldn't be queued. Try again." };
  const token = process.env.GITHUB_DISPATCH_TOKEN;
  if (token)
    await fetch("https://api.github.com/repos/JeremyJ614/Weather/dispatches", {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/vnd.github+json",
      },
      body: JSON.stringify({ event_type: "capture" }),
      signal: AbortSignal.timeout(8000),
    }).catch(() => {});
  return {
    ok: token
      ? "Queued. It's being recorded now (about a minute)."
      : "Queued. It starts within five minutes and takes about a minute.",
  };
}

/** This admin's newest captures (the form refreshes them while any is being made). */
export async function myCaptures() {
  const { supabase } = await requireAdmin("capture");
  const { data } = await supabase
    .from("page_captures")
    .select("id,path,kind,status,url,error,created_at")
    .order("created_at", { ascending: false })
    .limit(20);
  return data ?? [];
}
