"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { askFrom } from "@/lib/ai/router";
import { supabaseAdmin } from "@/lib/supabase/admin";

/**
 * Admin Copilot (F9): answers the owner's questions about the site's last 24 hours from what the
 * admin pages already read (front-end errors, AI usage, storage, failed scheduled jobs). It only
 * reads and explains; it never changes anything.
 */
async function context() {
  const db = supabaseAdmin();
  const since = new Date(Date.now() - 864e5).toISOString();
  const [errors, ai, storage, runs] = await Promise.all([
    db
      .from("client_errors")
      .select("message, page, count, last_seen")
      .gte("last_seen", since)
      .order("count", { ascending: false })
      .limit(15)
      .then((r) => r.data ?? []),
    db
      .from("ai_usage")
      .select("day, feature, calls, failures")
      .gte("day", new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10))
      .then((r) => r.data ?? []),
    db
      .from("storage_snapshots")
      .select("*")
      .order("day", { ascending: false })
      .limit(1)
      .then((r) => r.data?.[0] ?? null),
    fetch(
      "https://api.github.com/repos/JeremyJ614/Weather/actions/runs?per_page=50&status=failure",
      {
        headers: { accept: "application/vnd.github+json" },
        signal: AbortSignal.timeout(8000),
      },
    )
      .then((r) => (r.ok ? r.json() : { workflow_runs: [] }))
      .then((j: { workflow_runs?: { name: string; created_at: string }[] }) =>
        (j.workflow_runs ?? [])
          .filter((w) => w.created_at >= since)
          .map((w) => `${w.name} at ${w.created_at}`),
      )
      .catch(() => [] as string[]),
  ]);
  return [
    `Front-end errors seen in the last 24 hours (top 15 by count):\n${
      errors.length
        ? errors
            .map(
              (e) =>
                `- ${e.count}× on ${e.page}: ${String(e.message).slice(0, 160)}`,
            )
            .join("\n")
        : "- none"
    }`,
    `AI calls (today and yesterday, calls/failures by feature):\n${
      ai.length
        ? ai
            .map((a) => `- ${a.day} ${a.feature}: ${a.calls}/${a.failures}`)
            .join("\n")
        : "- none"
    }`,
    `Newest storage snapshot: ${storage ? JSON.stringify(storage).slice(0, 600) : "none"}`,
    `Scheduled jobs on GitHub that failed in the last 24 hours:\n${runs.length ? runs.map((r) => `- ${r}`).join("\n") : "- none"}`,
  ].join("\n\n");
}

export async function askCopilot(q: string): Promise<{ error?: string }> {
  const { supabase, isFounder } = await requireAdmin("ops");
  if (!isFounder) return { error: "The Copilot is for the Founder." };
  const question = q.replace(/\s+/g, " ").trim().slice(0, 600);
  if (question.length < 3) return { error: "Ask a question." };
  const { data: past } = await supabase
    .from("copilot_messages")
    .select("role, body")
    .order("created_at", { ascending: false })
    .limit(6);
  const history = (past ?? [])
    .reverse()
    .map((m) => `${m.role === "user" ? "Owner" : "Copilot"}: ${m.body}`)
    .join("\n");
  const prompt = `You are the Admin Copilot for StormSync Weather (weather.sswx.space), a Next.js site on Vercel with Supabase and GitHub Actions jobs. Answer the owner plainly and briefly from the facts below. Say what looks wrong, how serious it is, and where in the admin panel to look. If the facts don't show something, say so. You can't change anything. No dashes between words, no headings.

${await context()}

${history ? `Earlier in this conversation:\n${history}\n\n` : ""}Owner: ${question}`;
  const db = supabaseAdmin();
  const { data: me } = await supabase.auth.getUser();
  const uid = me.user?.id;
  if (!uid) return { error: "Sign in again." };
  const got = await askFrom({
    feature: "copilot",
    task: "reason",
    prompt,
    temperature: 0.3,
    maxOutputTokens: 700,
    budget: 45,
    accept: (t) => (t.trim().length > 10 ? t.trim().slice(0, 5000) : null),
  });
  await db.from("copilot_messages").insert([
    { user_id: uid, role: "user", body: question },
    {
      user_id: uid,
      role: "assistant",
      body: got
        ? `${got.value}\n\n(${got.by})`
        : "I couldn't get an answer just now. Try again in a minute.",
    },
  ]);
  revalidatePath("/admin/copilot");
  return {};
}

export async function clearCopilot() {
  const { supabase } = await requireAdmin("ops");
  const { data: me } = await supabase.auth.getUser();
  if (me.user?.id)
    await supabase.from("copilot_messages").delete().eq("user_id", me.user.id);
  revalidatePath("/admin/copilot");
}
