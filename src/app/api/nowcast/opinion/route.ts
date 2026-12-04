import { askFrom } from "@/lib/ai/router";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { LIMITS, limited } from "@/lib/ratelimit";
import {
  confidence,
  line,
  ncUrl,
  parseNc,
  summarize,
} from "@/lib/nowcast/compare";

export const maxDuration = 60;

/**
 * GET /api/nowcast/opinion?lat=&lon= → { body, by, cached } a short plain-English read of why
 * the HRRR, NBM, GFS and ECMWF disagree here, which to lean on, and what to watch. One answer
 * per 0.25° cell and model hour, kept in nowcast_opinions and shared by everyone there. Gemini
 * first, OpenRouter's free models after (lib/ai/router.ts).
 */
export async function GET(req: Request) {
  const slow = limited(req, "nowcast/opinion", LIMITS.normal);
  if (slow) return slow;
  const q = new URL(req.url).searchParams;
  const lat = Number(q.get("lat"));
  const lon = Number(q.get("lon"));
  if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180))
    return Response.json({ error: "Pick a place" }, { status: 400 });
  const cell = `${(Math.round(lat * 4) / 4).toFixed(2)},${(Math.round(lon * 4) / 4).toFixed(2)}`;
  // The newest HRRR hour (runs land about an hour after their start).
  const run = new Date(
    Math.floor((Date.now() - 3600_000) / 3600_000) * 3600_000,
  ).toISOString();
  const db = supabaseAdmin();
  const { data: hit } = await db
    .from("nowcast_opinions")
    .select("body, model")
    .eq("cell", cell)
    .eq("run", run)
    .maybeSingle()
    .then(
      (r) => r,
      () => ({ data: null }),
    );
  if (hit)
    return Response.json({ body: hit.body, by: hit.model, cached: true });

  const [la, lo] = cell.split(",").map(Number);
  const r = await fetch(ncUrl(la, lo), {
    next: { revalidate: 900 },
    signal: AbortSignal.timeout(12000),
  }).catch(() => null);
  if (!r?.ok)
    return Response.json(
      { error: "The models aren't answering right now." },
      { status: 502 },
    );
  const s = parseNc(await r.json());
  const sums = summarize(s);
  const c = confidence(s, sums);
  const prompt = `You are a broadcast meteorologist explaining a forecast to the public in plain English.
Four weather models disagree about the next 48 hours at one place (hours are from now):
${sums.map(line).join("\n")}
Average temperature spread between them: ${c.temp}°F. Rain start times differ by ${c.timing} h.${c.split ? " Some models are wet and others dry." : ""}
The HRRR is a 3 km model updated hourly, best for the next 18 hours and for storms; the NBM is the National Weather Service's blend of many models; the GFS and ECMWF are global models, better for timing big systems beyond a day.
In 3 to 5 short sentences: say what they agree on, where they differ, which to lean on for this case and why, and what to watch for. Plain and calm: no greeting, no sign-off, no jokes or idioms. Write numbers as digits. No lists, no headings, no hyphens or dashes, no numbers you can't see above.`;
  const got = await askFrom({
    feature: "nowcast",
    task: "reason",
    key: process.env.GEMINI_NOWCAST_KEY,
    prompt,
    temperature: 0.4,
    maxOutputTokens: 400,
    budget: 45,
    accept: (t) => {
      const body = t.replace(/\s+/g, " ").trim();
      return body.length > 60 ? body.slice(0, 1800) : null;
    },
    counted: (ok) =>
      db.rpc("count_ai_call", { p_feature: "nowcast", p_ok: ok }),
  });
  if (!got)
    return Response.json(
      {
        error:
          "The explanation isn't available right now. Try again in a few minutes.",
      },
      { status: 503 },
    );
  const by =
    got.by === "Gemini"
      ? "Gemini"
      : `OpenRouter (free)${got.model ? `: ${got.model}` : ""}`;
  await Promise.resolve(
    db
      .from("nowcast_opinions")
      .upsert({ cell, run, body: got.value, model: by.slice(0, 120) }),
  ).catch(() => undefined);
  return Response.json({ body: got.value, by, cached: false });
}
