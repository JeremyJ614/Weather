import "server-only";
import { ask } from "@/lib/ai/router";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { createHash } from "node:crypto";
import {
  cleanDraft,
  DEFAULT_POINTS,
  fingerprintText,
  isDuplicate,
  parseReply,
  type Draft,
  type Past,
} from "./shape";

const SHAPE = `Return ONLY JSON: {"question":string,"choices":[string,string,string,string],"answer_index":number,"explanation":string}. answer_index is the 0-based index of the correct choice.`;

// The VIP app's prompts, kept word for word: they were tuned there.
const PROMPTS = {
  weather: (
    seed: string,
  ) => `Write ONE multiple-choice trivia question about weather or meteorology.
Make it genuinely interesting to a severe-weather enthusiast - radar, storm structure, forecasting, records, or atmospheric physics.
Avoid the most obvious textbook facts. Exactly 4 choices, only one correct. Question under 190 characters.
The explanation should be one or two sentences and teach something.
Vary the subject; variation seed ${seed}.\n${SHAPE}`,
  random: (
    seed: string,
  ) => `Write ONE multiple-choice trivia question about ANY topic EXCEPT weather or meteorology.
It must be unique, fun and specific - a surprising piece of history, science, space, nature, food, language, sport or pop culture.
Do NOT ask a generic quiz-night question (no "capital of", no "how many continents").
Aim for something that makes the reader say "huh, I did not know that".
Exactly 4 choices, only one correct. Question under 190 characters.
The explanation should be one or two sentences and genuinely interesting.
Vary the subject; variation seed ${seed}.\n${SHAPE}`,
};

export type Category = keyof typeof PROMPTS;

export const fingerprint = (question: string) =>
  createHash("sha256")
    .update(fingerprintText(question))
    .digest("hex")
    .slice(0, 32);

/** The past year's questions with their correct answers, for the duplicate guard. */
export async function pastYear(): Promise<Past[]> {
  const since = new Date(Date.now() - 366 * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const { data } = await supabaseAdmin()
    .from("trivia_questions")
    .select("question, choices, answer_index")
    .gte("ask_date", since)
    .limit(5000);
  return (data ?? []).map((r) => ({
    question: r.question,
    answer: r.choices[r.answer_index] ?? "",
  }));
}

/**
 * One fresh question from Gemini, validated and checked against the past
 * year (`past`); throws when none could be made.
 */
export async function draftQuestion(
  category: Category,
  past: Past[] = [],
): Promise<Draft> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("GEMINI_API_KEY is not set");
  const db = supabaseAdmin();
  const avoid = past.length
    ? `\nDo NOT repeat or rephrase any of these recent questions:\n${past
        .slice(-40)
        .map((p) => `- ${p.question}`)
        .join("\n")}`
    : "";
  // Two passes: a duplicate or a malformed reply asks again, with a fresh seed each time.
  const draft = await ask({
    feature: "trivia",
    task: "fast",
    key,
    prompt: "",
    vary: () =>
      PROMPTS[category](`${Date.now()}-${Math.floor(Math.random() * 1e5)}`) +
      avoid,
    temperature: 1,
    maxOutputTokens: 1500,
    json: true,
    accept: (text) => {
      const d = cleanDraft(parseReply(text));
      return d && !isDuplicate(d, past) ? d : null;
    },
    passes: 2,
    budget: 50,
    counted: (ok) => db.rpc("count_ai_call", { p_feature: "trivia", p_ok: ok }),
  });
  if (!draft) throw new Error("Gemini didn't return a usable question");
  return draft;
}

/**
 * Makes a day's three questions (1 and 3: weather, 2: a random topic) when
 * missing (BuildPlan §6), each checked against the past year.
 * Never replaces a question that already exists, AI or admin.
 */
export async function ensureDay(day: string) {
  const db = supabaseAdmin();
  const { data } = await db
    .from("trivia_questions")
    .select("slot")
    .eq("ask_date", day);
  const have = new Set((data ?? []).map((r) => r.slot));
  const made: number[] = [];
  const failed: string[] = [];
  const past = have.size >= 3 ? [] : await pastYear();
  for (const [slot, category] of [
    [1, "weather"],
    [2, "random"],
    [3, "weather"],
  ] as const) {
    if (have.has(slot)) continue;
    try {
      const q = await draftQuestion(category, past);
      past.push({ question: q.question, answer: q.choices[q.answer_index] });
      const { error } = await db.from("trivia_questions").insert({
        ask_date: day,
        slot,
        category,
        ...q,
        fingerprint: fingerprint(q.question),
        points: DEFAULT_POINTS,
        source: "ai",
      });
      if (error && error.code !== "23505") throw new Error(error.message);
      made.push(slot);
    } catch (e) {
      failed.push(`${category}: ${(e as Error).message}`);
    }
  }
  return { day, made, failed };
}

const LIST_SHAPE = (n: number) =>
  `Return ONLY JSON: {"questions":[...]} with exactly ${n} items, each {"question":string,"choices":[string,string,string,string],"answer_index":number,"explanation":string}. answer_index is the 0-based index of the correct choice. Every question must be about a different subject.`;

/** Pulls a list of drafts out of a batch reply. */
function parseList(text: string): unknown[] {
  const v = parseReply(text);
  if (Array.isArray(v)) return v;
  if (
    v &&
    typeof v === "object" &&
    Array.isArray((v as { questions?: unknown }).questions)
  )
    return (v as { questions: unknown[] }).questions;
  const m = text.match(/\[[\s\S]*\]/);
  if (!m) return [];
  try {
    const a = JSON.parse(m[0]);
    return Array.isArray(a) ? a : [];
  } catch {
    return [];
  }
}

/**
 * Several fresh questions in ONE AI call (W7: the month is made in a few calls
 * instead of three a day), each validated and checked against the past year
 * and against each other. Empty when the AI gave nothing usable.
 */
export async function draftBatch(
  category: Category,
  n: number,
  past: Past[],
): Promise<Draft[]> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("GEMINI_API_KEY is not set");
  const db = supabaseAdmin();
  const avoid = past.length
    ? `\nDo NOT repeat or rephrase any of these questions:\n${past
        .slice(-60)
        .map((p) => `- ${p.question}`)
        .join("\n")}`
    : "";
  const out = await ask({
    feature: "trivia",
    task: "fast",
    key,
    prompt: "",
    vary: () =>
      PROMPTS[category](`${Date.now()}-${Math.floor(Math.random() * 1e5)}`)
        .replace(
          "Write ONE multiple-choice trivia question",
          `Write ${n} multiple-choice trivia questions`,
        )
        .replace(/\nReturn ONLY JSON[\s\S]*$/, "") +
      `\n${LIST_SHAPE(n)}` +
      avoid,
    temperature: 1,
    maxOutputTokens: 600 * n,
    json: true,
    accept: (text) => {
      const seen = [...past];
      const kept: Draft[] = [];
      for (const raw of parseList(text)) {
        const d = cleanDraft(raw);
        if (!d || isDuplicate(d, seen)) continue;
        kept.push(d);
        seen.push({ question: d.question, answer: d.choices[d.answer_index] });
      }
      return kept.length ? kept : null;
    },
    passes: 2,
    budget: 40,
    counted: (ok) => db.rpc("count_ai_call", { p_feature: "trivia", p_ok: ok }),
  });
  return out ?? [];
}

const SLOTS = [
  [1, "weather"],
  [2, "random"],
  [3, "weather"],
] as const;

const addDays = (day: string, n: number) =>
  new Date(Date.parse(`${day}T12:00:00Z`) + n * 86_400_000)
    .toISOString()
    .slice(0, 10);

/**
 * W7: fills every missing question from `today` to the end of the month (and
 * all of next month in the month's last 5 days) in batches, today first. Each
 * day's questions go live at midnight Eastern (gameDate). Stops before the
 * cron's time limit; the next run picks up the rest, so it also self-repairs.
 */
export async function ensureMonth(today: string, budgetMs = 48_000) {
  const t0 = Date.now();
  const db = supabaseAdmin();
  const [y, m] = today.split("-").map(Number);
  const monthEnd = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  const last =
    Number(monthEnd.slice(8)) - Number(today.slice(8)) < 5
      ? new Date(Date.UTC(y, m + 1, 0)).toISOString().slice(0, 10)
      : monthEnd;
  const { data } = await db
    .from("trivia_questions")
    .select("ask_date, slot")
    .gte("ask_date", today)
    .lte("ask_date", last);
  const have = new Set((data ?? []).map((r) => `${r.ask_date}|${r.slot}`));
  const need: Record<Category, { day: string; slot: number }[]> = {
    weather: [],
    random: [],
  };
  for (let d = today; d <= last; d = addDays(d, 1))
    for (const [slot, cat] of SLOTS)
      if (!have.has(`${d}|${slot}`)) need[cat].push({ day: d, slot });
  const made: string[] = [];
  const failed: string[] = [];
  if (!need.weather.length && !need.random.length)
    return { today, last, made, failed, left: 0 };
  const past = await pastYear();
  let misses = 0;
  while (Date.now() - t0 < budgetMs && misses < 3) {
    // Whichever category's earliest gap comes first; ties go to the longer list.
    const cat: Category =
      !need.random.length ||
      (need.weather.length &&
        (need.weather[0].day < need.random[0].day ||
          (need.weather[0].day === need.random[0].day &&
            need.weather.length >= need.random.length)))
        ? "weather"
        : "random";
    if (!need[cat].length) break;
    let got: Draft[] = [];
    try {
      got = await draftBatch(cat, Math.min(8, need[cat].length), past);
    } catch (e) {
      failed.push(`${cat}: ${(e as Error).message}`);
      break;
    }
    if (!got.length) {
      misses++;
      failed.push(`${cat}: no usable batch`);
      continue;
    }
    const rows = got.slice(0, need[cat].length).map((q, i) => {
      const at = need[cat][i];
      past.push({ question: q.question, answer: q.choices[q.answer_index] });
      return {
        ask_date: at.day,
        slot: at.slot,
        category: cat,
        ...q,
        fingerprint: fingerprint(q.question),
        points: DEFAULT_POINTS,
        source: "ai",
      };
    });
    // One at a time so a fingerprint clash skips only that question.
    let used = 0;
    for (const r of rows) {
      const { error } = await db.from("trivia_questions").insert(r);
      if (!error) {
        made.push(`${r.ask_date}#${r.slot}`);
        used++;
      } else if (error.code !== "23505") failed.push(error.message);
    }
    // Slots that got a row (or clashed with one made meanwhile) are done.
    need[cat] = need[cat].slice(rows.length);
    if (!used) misses++;
  }
  return {
    today,
    last,
    made,
    failed,
    left: need.weather.length + need.random.length,
  };
}

let lastTry = 0;

/** Self-heal for a missed midnight run: at most every 10 minutes per instance. */
export async function healDay(day: string) {
  if (
    Date.now() - lastTry < 10 * 60_000 ||
    !process.env.SUPABASE_SERVICE_ROLE_KEY
  )
    return;
  lastTry = Date.now();
  try {
    await ensureMonth(day, 25_000);
  } catch (e) {
    console.error("trivia self-heal failed", e);
  }
}
