import "server-only";
import { parseJson } from "@/lib/ai/gemini";
import { ask } from "@/lib/ai/router";
import { supabaseAdmin } from "@/lib/supabase/admin";
import {
  checkWord,
  joinHints,
  splitHints,
  WORDS,
  type WordPick,
} from "./words";

/**
 * Today's Weatherdle word: Gemini picks a weather or severe-weather word of any length (with
 * two hints: a brief free one and a better one) that hasn't been used in the past year; if it
 * can't, the next unused word from our own list. An admin's word for the day always stands.
 */

async function fromGemini(used: Set<string>): Promise<WordPick | null> {
  const key = process.env.GEMINI_WEATHERDLE_KEY ?? process.env.GEMINI_API_KEY;
  if (!key) return null;
  const recent = [...used].slice(-120).join(", ");
  const prompt = `Pick today's word for Weatherdle, a daily word-guessing game for weather fans (like Wordle, but the word can be any length). Choose ONE real word about weather, severe weather, storms, clouds, forecasting, the atmosphere or climate, between 4 and 12 letters, written as one word with no spaces or hyphens (for example TORNADO, MESOCYCLONE, HABOOB, GRAUPEL). Vary it: sometimes easy, sometimes a word a storm chaser would know. Do not use any of these recent words: ${recent || "none"}.
Also write two hints that never name the word or any form of it:
"brief": the free hint everyone starts with, 3 to 6 words and under 40 characters, that only says what kind of thing it is without defining it (for example "A shape on radar", "It falls in cold weather", "Part of a hurricane").
"hint": a better hint that costs points, one full sentence under 120 characters that describes the word clearly.
Answer with JSON only: {"word": string, "brief": string, "hint": string}`;
  return ask({
    feature: "weatherdle",
    task: "fast",
    key,
    prompt,
    temperature: 1,
    maxOutputTokens: 300,
    json: true,
    accept: (text) => {
      const j = parseJson<{
        word?: unknown;
        brief?: unknown;
        hint?: unknown;
      }>(text);
      const pick = j && checkWord(j.word, j.hint, j.brief);
      return pick &&
        pick.word.length >= 4 &&
        pick.word.length <= 12 &&
        !used.has(pick.word)
        ? pick
        : null;
    },
    budget: 40,
    counted: (ok) =>
      supabaseAdmin().rpc("count_ai_call", {
        p_feature: "weatherdle",
        p_ok: ok,
      }),
  });
}

/** The first word of our list not used in the past year, rotating by date. */
export function fromList(day: string, used: Set<string>): WordPick {
  const start =
    Math.floor(Date.parse(`${day}T12:00:00Z`) / 86400_000) % WORDS.length;
  for (let k = 0; k < WORDS.length; k++) {
    const w = WORDS[(start + k) % WORDS.length];
    if (!used.has(w.word)) return w;
  }
  return WORDS[start];
}

/** Makes the word for `day` (YYYY-MM-DD, Eastern) unless one is already set. */
export async function ensureWord(day: string) {
  const db = supabaseAdmin();
  const { data: have } = await db
    .from("weatherdle_words")
    .select("word, source")
    .eq("day", day)
    .maybeSingle();
  if (have) return { day, made: false, source: have.source as string };
  const since = new Date(Date.parse(`${day}T12:00:00Z`) - 366 * 86400_000)
    .toISOString()
    .slice(0, 10);
  const { data: past } = await db
    .from("weatherdle_words")
    .select("word")
    .gte("day", since)
    .order("day");
  const used = new Set((past ?? []).map((r: { word: string }) => r.word));
  const ai = await fromGemini(used);
  const pick = ai ?? fromList(day, used);
  // Ignore a race with the scheduler or an admin: whoever wrote first stands.
  const { error } = await db.from("weatherdle_words").upsert(
    {
      day,
      word: pick.word,
      hint: joinHints(pick),
      source: ai ? "ai" : "list",
    },
    { onConflict: "day", ignoreDuplicates: true },
  );
  if (error) throw new Error(error.message);
  return { day, made: true, source: ai ? "ai" : "list" };
}

let held: { day: string; at: number; brief: string } | null = null;
/**
 * The day's free hint. Read with the server's own key, because members can never read the word
 * list; only the hint leaves here. Held for a minute, so a busy game asks once.
 */
async function briefOf(day: string): Promise<string | null> {
  if (held?.day === day && Date.now() - held.at < 60_000) return held.brief;
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return null;
  try {
    const { data } = await supabaseAdmin()
      .from("weatherdle_words")
      .select("word, hint")
      .eq("day", day)
      .maybeSingle();
    if (!data) return null;
    held = {
      day,
      at: Date.now(),
      brief: splitHints(data.hint, data.word).brief,
    };
    return held.brief;
  } catch {
    return null;
  }
}

/** A member's game as the page shows it: the free hint from the start, the better one once paid. */
export async function withHints<
  T extends {
    day: string;
    length: number | null;
    hints: boolean;
    hint?: string | null;
    done?: boolean;
  },
>(st: T): Promise<T & { brief: string | null }> {
  return {
    ...st,
    brief: st.hints && st.length && !st.done ? await briefOf(st.day) : null,
    ...(st.hint ? { hint: splitHints(st.hint).hint } : {}),
  };
}

let lastTry = 0;
/** A page visit that finds no word today makes one (at most every few minutes). */
export async function healWord(day: string) {
  if (
    Date.now() - lastTry < 5 * 60_000 ||
    !process.env.SUPABASE_SERVICE_ROLE_KEY
  )
    return;
  lastTry = Date.now();
  try {
    await ensureWord(day);
  } catch (e) {
    console.error("weatherdle self-heal failed", e);
  }
}
