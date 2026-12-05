import { askFrom } from "@/lib/ai/router";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { LIMITS, limited } from "@/lib/ratelimit";

export const maxDuration = 60;

/** The numbers a read is written from (rounded by the page so nearby hours share answers). */
const KEYS = {
  sbcape: "Surface-based CAPE (J/kg)",
  mlcape: "Mixed-layer CAPE (J/kg)",
  mucape: "Most-unstable CAPE (J/kg)",
  mlcin: "Mixed-layer CIN (J/kg)",
  lcl: "Mixed-layer LCL (m above ground)",
  s1: "0-1 km bulk shear (kt)",
  s6: "0-6 km bulk shear (kt)",
  srh1: "0-1 km storm-relative helicity (m2/s2)",
  srh3: "0-3 km storm-relative helicity (m2/s2)",
  stp: "Significant tornado parameter",
  scp: "Supercell composite parameter",
  pw: "Precipitable water (in)",
  lr03: "0-3 km lapse rate (C/km)",
  lr75: "700-500 mb lapse rate (C/km)",
  frz: "Freezing level (ft)",
  t: "Surface temperature (C)",
  td: "Surface dew point (C)",
  warm: "Warmest temperature aloft below 500 mb (C)",
  mv: "Storm motion (mph and heading)",
} as const;

const memo = new Map<string, { body: string; by: string }>();

/**
 * GET /api/soundings/read?k=v… → { body, by } a forecaster's plain-English read of what weather
 * a sounding points to (Fix list #44 B2). Gemini first, OpenRouter's free models after; the same
 * rounded numbers share one answer (memory here, the CDN for a day).
 */
export async function GET(req: Request) {
  const slow = limited(req, "soundings/read", LIMITS.normal);
  if (slow) return slow;
  const q = new URL(req.url).searchParams;
  const lines: string[] = [];
  for (const [k, label] of Object.entries(KEYS)) {
    const v = q.get(k);
    if (v == null || v === "") continue;
    const ok =
      k === "mv"
        ? /^[a-z0-9 ]{1,40}$/i.test(v)
        : /^-?\d{1,6}(\.\d{1,2})?$/.test(v);
    if (!ok)
      return Response.json({ error: "Bad sounding numbers." }, { status: 400 });
    lines.push(`${label}: ${v}`);
  }
  const where = (q.get("where") ?? "")
    .replace(/[^\w ,.()'-]/g, "")
    .slice(0, 80);
  const when = (q.get("when") ?? "").replace(/[^\w :,.-]/g, "").slice(0, 40);
  if (lines.length < 8)
    return Response.json(
      { error: "Not enough of the sounding." },
      { status: 400 },
    );
  const key = lines.join("|");
  const hit = memo.get(key);
  const headers = {
    "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=86400",
  };
  if (hit) return Response.json(hit, { headers });

  const prompt = `You are a severe weather forecaster explaining a single weather balloon or model sounding to storm chasers and the public.
Sounding${where ? ` at ${where}` : ""}${when ? `, valid ${when}` : ""}:
${lines.join("\n")}
In 4 to 6 short sentences say what weather this profile points to on the ground: whether storms can form and what holds them back, the storm type, each hazard that matters (tornadoes, hail size, damaging wind, flooding rain, or for cold profiles snow, sleet, freezing rain, fog) and how likely or bad, which way storms would move, and the one thing to watch that would change the outcome. Use only the numbers above, quoting a few as digits. Plain and direct: no greeting, no lists, no headings, no hyphens or dashes, no jokes, no safety boilerplate.`;
  const db = supabaseAdmin();
  const got = await askFrom({
    feature: "soundings",
    task: "reason",
    key: process.env.GEMINI_SOUNDINGS_KEY,
    prompt,
    temperature: 0.35,
    maxOutputTokens: 500,
    budget: 40,
    accept: (t) => {
      const body = t.replace(/\s+/g, " ").trim();
      return body.length > 80 ? body.slice(0, 1600) : null;
    },
    counted: (ok) =>
      db.rpc("count_ai_call", { p_feature: "soundings", p_ok: ok }),
  });
  if (!got)
    return Response.json(
      { error: "The forecaster's read isn't available right now." },
      { status: 503 },
    );
  const out = {
    body: got.value,
    by:
      got.by === "Gemini"
        ? "Gemini"
        : `OpenRouter (free)${got.model ? `: ${got.model}` : ""}`,
  };
  if (memo.size > 500) memo.clear();
  memo.set(key, out);
  return Response.json(out, { headers });
}
