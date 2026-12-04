import "server-only";
import { gemini, type GeminiCall } from "./gemini";
import { openrouter, type Task } from "./openrouter";

/**
 * Every AI call on the site (Fix list #43 spec §9.2): Gemini first (its own ladder of models
 * and spare keys), then OpenRouter's free models when the whole Gemini chain is busy or out of
 * its free limits. Prompts and the caller's `accept` check are the same for both.
 */
export type Ask<T> = GeminiCall<T> & {
  /** Which feature asks (the AI usage counter's name). */
  feature: string;
  /** OpenRouter's model family: "fast" for short text, "reason" for analysis. */
  task?: Task;
};

/** The answer and who gave it ("Gemini" or "OpenRouter (free)"), or null. */
export async function askFrom<T>(c: Ask<T>): Promise<{
  value: T;
  by: "Gemini" | "OpenRouter (free)";
  model?: string;
} | null> {
  const total = c.budget ?? 50;
  const spare = process.env.OPENROUTER_API_KEY ? Math.round(total * 0.35) : 0;
  const g = await gemini({ ...c, budget: total - spare });
  if (g !== null) return { value: g, by: "Gemini" };
  if (!spare) return null;
  const o = await openrouter({
    task: c.task ?? (c.maxOutputTokens > 700 ? "reason" : "fast"),
    prompt: c.prompt,
    maxTokens: c.maxOutputTokens,
    temperature: c.temperature,
    json: c.json,
    budget: spare,
  });
  if (!o) return null;
  const v = c.accept(o.text);
  return v === null
    ? null
    : { value: v, by: "OpenRouter (free)", model: o.model };
}

/** Just the answer (drop-in for gemini()). */
export async function ask<T>(c: Ask<T>): Promise<T | null> {
  return (await askFrom(c))?.value ?? null;
}
