import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";

/**
 * OpenRouter's free models (Fix list #43 spec §9.1), the fallback when every Gemini key and
 * model is busy. Free models only: the list is read from OpenRouter and kept to ids ending
 * ":free" that cost nothing, so a paid model can never be called. Without OPENROUTER_API_KEY
 * this is off. Free accounts get 50 calls a day: this stops at 45 (counted in ai_usage as
 * "openrouter") and keeps 3.2 seconds between calls (20 a minute).
 */
type Free = { id: string; ctx: number };
let free: { at: number; list: Free[] } | null = null;

const PREFER = {
  reason: [
    "nvidia/nemotron-3-ultra-550b-a55b:free",
    "google/gemma-4-31b-it:free",
    "nvidia/nemotron-3.5-super-vl:free",
  ],
  fast: [
    "google/gemma-4-26b-a4b-it:free",
    "nvidia/nemotron-3.5-lightning:free",
    "baidu/ernie-5.5-flash-preview:free",
  ],
};
export type Task = keyof typeof PREFER;

async function listFree(): Promise<Free[]> {
  if (free && Date.now() - free.at < 864e5) return free.list;
  const r = await fetch("https://openrouter.ai/api/v1/models", {
    next: { revalidate: 86400 },
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) return free?.list ?? [];
  const j = (await r.json()) as {
    data?: {
      id: string;
      context_length?: number;
      pricing?: { prompt?: string; completion?: string };
    }[];
  };
  const list = (j.data ?? [])
    .filter(
      (m) =>
        m.id.endsWith(":free") &&
        Number(m.pricing?.prompt) === 0 &&
        Number(m.pricing?.completion) === 0,
    )
    .map((m) => ({ id: m.id, ctx: m.context_length ?? 0 }));
  free = { at: Date.now(), list };
  return list;
}

/** The free models to try for a task, best first. */
async function ladder(task: Task): Promise<string[]> {
  const list = await listFree();
  const have = new Set(list.map((m) => m.id));
  const big = list
    .filter((m) => m.ctx >= 64000)
    .sort((a, b) => b.ctx - a.ctx)
    .map((m) => m.id);
  const named =
    task === "fast" ? [...PREFER.fast, ...PREFER.reason] : PREFER.reason;
  return [...new Set([...named.filter((id) => have.has(id)), ...big])].slice(
    0,
    5,
  );
}

let last = 0;
const gap = async () => {
  const wait = last + 3200 - Date.now();
  last = Math.max(Date.now(), last + 3200);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
};

async function underBudget(): Promise<boolean> {
  try {
    const { data } = await supabaseAdmin()
      .from("ai_usage")
      .select("calls")
      .eq("day", new Date().toISOString().slice(0, 10))
      .eq("feature", "openrouter")
      .maybeSingle();
    return (data?.calls ?? 0) < 45;
  } catch {
    return false;
  }
}

/** One answer from a free model, or null (no key, over budget, or every model failed). */
export async function openrouter(c: {
  task: Task;
  prompt: string;
  system?: string;
  maxTokens: number;
  temperature?: number;
  json?: boolean;
  /** Seconds for the whole call. */
  budget?: number;
}): Promise<{ text: string; model: string } | null> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) return null;
  const end = Date.now() + (c.budget ?? 25) * 1000;
  for (const model of await ladder(c.task)) {
    if (end - Date.now() < 4000 || !(await underBudget())) return null;
    await gap();
    let ok = false;
    try {
      const r = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
          "HTTP-Referer": "https://weather.sswx.space",
          "X-Title": "StormSync Weather",
        },
        body: JSON.stringify({
          model,
          max_tokens: c.maxTokens,
          temperature: c.temperature ?? 0.4,
          messages: [
            ...(c.system ? [{ role: "system", content: c.system }] : []),
            { role: "user", content: c.prompt },
          ],
          ...(c.json ? { response_format: { type: "json_object" } } : {}),
        }),
        signal: AbortSignal.timeout(Math.min(25000, end - Date.now())),
      });
      if (!r.ok) continue;
      const j = (await r.json()) as {
        choices?: { message?: { content?: string } }[];
      };
      const text = j.choices?.[0]?.message?.content?.trim() ?? "";
      if (!text) continue;
      ok = true;
      return { text, model };
    } catch {
      /* timed out: the next model */
    } finally {
      await Promise.resolve(
        supabaseAdmin().rpc("count_ai_call", {
          p_feature: "openrouter",
          p_ok: ok,
        }),
      ).catch(() => undefined);
    }
  }
  return null;
}
