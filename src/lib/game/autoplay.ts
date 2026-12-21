import { supabaseAdmin } from "@/lib/supabase/admin";
import { labelPct, levelIndex } from "@/lib/colors/spc";
import { pointIn } from "@/lib/verify/severe";
import { gameDate } from "./score";

/**
 * Owner W13: the test accounts in app_config "game_autoplay" ({ on, users }) play every day,
 * so the whole Forecast Game and Daily Trivia pipeline (pins, scoring, ledger, boards) runs
 * end to end. Code only, no AI. Admin → Leaderboard turns it off.
 */
type Geom = Parameters<typeof pointIn>[2];
type Feat = { properties: { LABEL?: string }; geometry: Geom };
type Config = { on?: boolean; users?: string[] };

const SPC = "https://www.spc.noaa.gov/products/outlook";

/** Deterministic 0..1 from a string (so reruns of the same day pick the same things). */
export function seeded(key: string) {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 1_000_000) / 1_000_000;
}

async function outlook(kind: "cat" | "torn"): Promise<Feat[]> {
  const r = await fetch(`${SPC}/day1otlk_${kind}.nolyr.geojson`, {
    signal: AbortSignal.timeout(15000),
    cache: "no-store",
  }).catch(() => null);
  if (!r?.ok) return [];
  const j = (await r.json().catch(() => null)) as { features?: Feat[] } | null;
  return j?.features ?? [];
}

function bbox(g: Geom): [number, number, number, number] | null {
  const pts: number[][] = [];
  const walk = (c: unknown): void => {
    if (Array.isArray(c) && typeof c[0] === "number") pts.push(c as number[]);
    else if (Array.isArray(c)) c.forEach(walk);
  };
  const geoms =
    g?.type === "GeometryCollection" ? (g.geometries ?? []) : g ? [g] : [];
  for (const s of geoms) walk((s as { coordinates?: unknown }).coordinates);
  if (!pts.length) return null;
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** A random point inside one of the features (rejection sampling in its box). */
export function dotIn(feats: Feat[], key: string) {
  for (let f = 0; f < feats.length; f++) {
    const pick = feats[Math.floor(seeded(`${key}:f${f}`) * feats.length)];
    const b = bbox(pick.geometry);
    if (!b) continue;
    for (let i = 0; i < 400; i++) {
      const lon = b[0] + seeded(`${key}:${f}:x${i}`) * (b[2] - b[0]);
      const lat = b[1] + seeded(`${key}:${f}:y${i}`) * (b[3] - b[1]);
      if (pointIn(lon, lat, pick.geometry))
        return {
          lat: Math.round(lat * 1000) / 1000,
          lon: Math.round(lon * 1000) / 1000,
        };
    }
  }
  return null;
}

/** Two or three "full marks" weekdays per ISO week for each player, the rest half marks. */
export function fullDay(user: string, ymd: string) {
  const d = new Date(`${ymd}T12:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7;
  const monday = new Date(d.getTime() - dow * 864e5).toISOString().slice(0, 10);
  const n = seeded(`${user}:${monday}:n`) < 0.5 ? 2 : 3;
  const days = [0, 1, 2, 3, 4, 5, 6].sort(
    (a, b) =>
      seeded(`${user}:${monday}:${a}`) - seeded(`${user}:${monday}:${b}`),
  );
  return days.slice(0, n).includes(dow);
}

export async function autoplay(at = new Date()) {
  const db = supabaseAdmin();
  const { data: cfg } = await db
    .from("app_config")
    .select("value")
    .eq("key", "game_autoplay")
    .maybeSingle();
  const c = (cfg?.value ?? {}) as Config;
  const users = (c.users ?? []).filter((u) => /^[0-9a-f-]{36}$/.test(u));
  if (!c.on || !users.length) return { on: false };
  const ymd = gameDate(at);

  // Forecast Game: a dot in the Marginal-or-higher area (else general thunder), and a
  // tornado pin only when the tornado risk is real; otherwise the quiet-day call.
  const [cat, torn] = await Promise.all([outlook("cat"), outlook("torn")]);
  const severe = cat.filter(
    (f) =>
      (levelIndex("cat", false, String(f.properties.LABEL ?? "")) ?? 0) >= 1,
  );
  const area = severe.length
    ? severe
    : cat.filter((f) => /TSTM/i.test(String(f.properties.LABEL ?? "")));
  const tornPct = (f: Feat) => labelPct(String(f.properties.LABEL ?? "")) ?? 0;
  const topTorn = Math.max(0, ...torn.map(tornPct));
  const tornArea = torn.filter((f) => tornPct(f) >= Math.min(5, topTorn));
  let guesses = 0;
  if (area.length) {
    const { data: have } = await db
      .from("game_guesses")
      .select("user_id")
      .eq("guess_date", ymd)
      .in("user_id", users);
    const done = new Set((have ?? []).map((r) => r.user_id as string));
    const rows = users
      .filter((u) => !done.has(u))
      .map((u) => {
        const dot = dotIn(area, `${u}:${ymd}:sev`);
        const pinTor =
          topTorn >= 5 || (topTorn >= 2 && seeded(`${u}:${ymd}:t?`) < 0.35);
        const tor = pinTor ? dotIn(tornArea, `${u}:${ymd}:tor`) : null;
        return dot
          ? {
              user_id: u,
              guess_date: ymd,
              lat: dot.lat,
              lon: dot.lon,
              tor_lat: tor?.lat ?? null,
              tor_lon: tor?.lon ?? null,
            }
          : null;
      })
      .filter((r) => r !== null);
    if (rows.length) {
      const { error } = await db.from("game_guesses").insert(rows);
      if (!error) guesses = rows.length;
    }
  }

  // Daily Trivia: every question answered; full marks on the player's full days, about
  // half the day's points on the others.
  const { data: qs } = await db
    .from("trivia_questions")
    .select("id,choices,answer_index,points,bonus")
    .eq("ask_date", ymd)
    .eq("active", true)
    .order("slot");
  const { data: answered } = await db
    .from("trivia_answers")
    .select("user_id,question_id")
    .in("user_id", users)
    .in(
      "question_id",
      (qs ?? []).map((q) => q.id),
    );
  const seen = new Set(
    (answered ?? []).map((a) => `${a.user_id}:${a.question_id}`),
  );
  let answers = 0;
  for (const u of users) {
    const list = (qs ?? []).filter((q) => !seen.has(`${u}:${q.id}`));
    if (!list.length) continue;
    const full = fullDay(u, ymd);
    const total = (qs ?? []).reduce((s, q) => s + (q.points as number), 0);
    // Half days: questions in a seeded order, correct until half the day's points are reached.
    const order = [...list].sort(
      (a, b) => seeded(`${u}:${a.id}`) - seeded(`${u}:${b.id}`),
    );
    let earned = 0;
    const right = new Set<string>();
    for (const q of order) {
      const p = q.points as number;
      // Right until half the day's points; the question that would pass half is a coin flip.
      const ok =
        full ||
        (earned < total / 2 &&
          (earned + p <= total / 2 || seeded(`${u}:${q.id}:h`) < 0.5));
      if (ok) {
        right.add(q.id as string);
        earned += p;
      }
    }
    for (const q of list) {
      const ok = right.has(q.id as string);
      const n = (q.choices as string[]).length;
      const ans = q.answer_index as number;
      const choice = ok
        ? ans
        : (ans + 1 + Math.floor(seeded(`${u}:${q.id}:w`) * (n - 1))) % n;
      const pts = ok ? (q.points as number) : 0;
      const { error } = await db.from("trivia_answers").insert({
        question_id: q.id,
        user_id: u,
        choice_index: choice,
        correct: ok,
        points: pts,
      });
      if (error) continue;
      answers++;
      if (pts > 0)
        await db.from("game_points").insert({
          user_id: u,
          source: "trivia",
          points: pts,
          earned_on: ymd,
          detail: { question: q.id, bonus: q.bonus },
        });
    }
  }
  return { on: true, date: ymd, guesses, answers };
}
