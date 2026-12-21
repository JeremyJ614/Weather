import "server-only";
import { ask } from "@/lib/ai/router";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { readJson, writeJson } from "@/lib/ops/store";
import { reportPoints, reportsFor } from "@/lib/patterns/data";
import { liveExtremes, weekRecords } from "@/lib/extremes/data";
import { RECORD_LABEL } from "@/lib/extremes/records";
import { cleanEdition, type Edition, type Sections, type Story } from "./check";

const UA = { "User-Agent": "StormSync Weather (https://weather.sswx.space)" };
const iso = (t: number) => new Date(t).toISOString().slice(0, 16) + "Z";
/** Yesterday's convective day (12Z to 12Z) once today's has begun. */
export const yesterday = (now = Date.now()) =>
  new Date(now - 36 * 3600_000).toISOString().slice(0, 10);
const issue = (day: string) =>
  Math.round(
    (Date.parse(`${day}T00:00:00Z`) - Date.parse("2026-01-01T00:00:00Z")) /
      864e5,
  ) + 1;

async function warningsIssued(day: string) {
  const start = Date.parse(`${day}T12:00:00Z`);
  const r = await fetch(
    `https://mesonet.agron.iastate.edu/geojson/sbw.geojson?sts=${iso(start)}&ets=${iso(start + 864e5)}`,
    {
      headers: UA,
      next: { revalidate: 86400 },
      signal: AbortSignal.timeout(30000),
    },
  ).catch(() => null);
  if (!r?.ok) return null;
  const j = (await r.json()) as {
    features?: { properties: Record<string, unknown> }[];
  };
  const seen = new Set<string>();
  const n = { TO: 0, SV: 0, FF: 0 };
  for (const f of j.features ?? []) {
    const p = f.properties;
    const k = String(p.phenomena) as keyof typeof n;
    if (p.significance !== "W" || !(k in n)) continue;
    const id = `${p.wfo}-${p.eventid}-${k}`;
    if (seen.has(id)) continue;
    seen.add(id);
    n[k]++;
  }
  return n;
}

async function spcToday() {
  const r = await fetch(
    "https://www.spc.noaa.gov/products/outlook/day1otlk_cat.nolyr.geojson",
    {
      headers: UA,
      next: { revalidate: 1800 },
      signal: AbortSignal.timeout(15000),
    },
  ).catch(() => null);
  if (!r?.ok) return null;
  const j = (await r.json()) as {
    features?: { properties: { LABEL?: string; LABEL2?: string } }[];
  };
  const order = ["TSTM", "MRGL", "SLGT", "ENH", "MDT", "HIGH"];
  const top = (j.features ?? [])
    .map((f) => String(f.properties.LABEL))
    .sort((a, b) => order.indexOf(b) - order.indexOf(a))[0];
  return top && order.includes(top) ? top : null;
}
const RISK: Record<string, string> = {
  TSTM: "general thunderstorms",
  MRGL: "a Marginal severe risk",
  SLGT: "a Slight severe risk",
  ENH: "an Enhanced severe risk",
  MDT: "a Moderate severe risk",
  HIGH: "a High severe risk",
};

/** Yesterday's facts as plain lines, every number they hold, and the weather box. */
async function gather(day: string) {
  const [rep, warn, ext, recs, risk, pts] = await Promise.all([
    reportsFor(day),
    warningsIssued(day),
    liveExtremes().catch(() => null),
    weekRecords(3).catch(() => []),
    spcToday(),
    reportPoints(day),
  ]);
  const lines: string[] = [];
  const nums: number[] = [];
  const box: Edition["box"] = [];
  const when = new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
  lines.push(
    `The day: ${when} (storm reports and warnings run from 12Z to 12Z, about 7 AM to 7 AM Eastern).`,
  );
  if (rep) {
    const states = Object.entries(rep.states)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3);
    lines.push(
      `Preliminary storm reports: ${rep.torn} tornado, ${rep.hail} hail, ${rep.wind} damaging wind.`,
    );
    nums.push(rep.torn, rep.hail, rep.wind, rep.torn + rep.hail + rep.wind);
    if (states.length) {
      lines.push(
        `States with the most reports: ${states.map(([s, n]) => `${s} (${n})`).join(", ")}.`,
      );
      nums.push(...states.map(([, n]) => n));
    }
    if (rep.bigHail) {
      lines.push(
        `Largest hail: ${rep.bigHail.in} inches at ${rep.bigHail.where}.`,
      );
      nums.push(rep.bigHail.in);
      box.push({
        label: "Largest hail",
        value: `${rep.bigHail.in}"`,
        where: rep.bigHail.where,
      });
    }
    if (rep.bigGust) {
      lines.push(
        `Strongest measured gust in a storm report: ${rep.bigGust.mph} mph at ${rep.bigGust.where}.`,
      );
      nums.push(rep.bigGust.mph);
      box.push({
        label: "Top storm gust",
        value: `${rep.bigGust.mph} mph`,
        where: rep.bigGust.where,
      });
    }
    box.push({
      label: "Storm reports",
      value: String(rep.torn + rep.hail + rep.wind),
    });
  }
  if (warn) {
    lines.push(
      `Warnings issued: ${warn.TO} tornado, ${warn.SV} severe thunderstorm, ${warn.FF} flash flood.`,
    );
    nums.push(warn.TO, warn.SV, warn.FF, warn.TO + warn.SV + warn.FF);
    box.push({
      label: "Warnings issued",
      value: String(warn.TO + warn.SV + warn.FF),
    });
  }
  const l48 = ext?.scopes.lower48;
  if (l48?.hot[0]) {
    const h = l48.hot[0];
    lines.push(
      `Warmest spot in the lower 48 as this edition went to press: ${Math.round(h.value)}°F at ${h.name}, ${h.st}.`,
    );
    nums.push(Math.round(h.value));
    box.push({
      label: "Warmest now",
      value: `${Math.round(h.value)}°`,
      where: `${h.name}, ${h.st}`,
    });
  }
  if (l48?.cold[0]) {
    const c = l48.cold[0];
    lines.push(
      `Coldest spot in the lower 48 as this edition went to press: ${Math.round(c.value)}°F at ${c.name}, ${c.st}.`,
    );
    nums.push(Math.round(c.value));
    box.push({
      label: "Coldest now",
      value: `${Math.round(c.value)}°`,
      where: `${c.name}, ${c.st}`,
    });
  }
  const mine = recs.filter((r) => r.day === day);
  if (mine.length) {
    lines.push(
      `Daily records set or tied: ${mine.length}. Examples: ${mine
        .slice(0, 4)
        .map(
          (r) =>
            `${RECORD_LABEL[r.type]} ${r.value}${r.unit} at ${r.place}, ${r.st}`,
        )
        .join("; ")}.`,
    );
    nums.push(
      mine.length,
      ...mine
        .slice(0, 4)
        .map((r) => Number(r.value))
        .filter(Number.isFinite),
    );
    box.push({ label: "Records", value: String(mine.length) });
  }
  if (risk)
    lines.push(
      `Today's Storm Prediction Center outlook tops out at ${RISK[risk]}.`,
    );
  const x: Sections = {
    reports: rep ? { torn: rep.torn, hail: rep.hail, wind: rep.wind } : null,
    states: rep
      ? Object.entries(rep.states)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 6)
      : [],
    hail: rep?.bigHail ?? null,
    gust: rep?.bigGust ?? null,
    warn,
    hot: (l48?.hot ?? []).slice(0, 5).map((h) => ({
      v: Math.round(h.value),
      where: `${h.name}, ${h.st}`,
    })),
    cold: (l48?.cold ?? []).slice(0, 5).map((h) => ({
      v: Math.round(h.value),
      where: `${h.name}, ${h.st}`,
    })),
    records: mine.slice(0, 8).map((r) => ({
      label: RECORD_LABEL[r.type],
      value: `${r.value}${r.unit}`,
      where: `${r.place}, ${r.st}`,
    })),
    recordCount: mine.length,
    risk,
    pts,
  };
  return { lines, nums, box, rep, warn, risk, when, x };
}

function deskEdition(
  g: Awaited<ReturnType<typeof gather>>,
): Pick<Edition, "headline" | "deck" | "stories"> {
  const r = g.rep;
  const total = r ? r.torn + r.hail + r.wind : 0;
  const stories: Story[] = [
    {
      kicker: "Storms",
      title:
        r && total
          ? `${total} storm reports across the country`
          : "A quiet day for severe storms",
      body:
        r && total
          ? `Spotters and officials sent in ${r.torn} tornado, ${r.hail} hail and ${r.wind} wind reports.${r.bigHail ? ` The largest hail was ${r.bigHail.in} inches at ${r.bigHail.where}.` : ""}${r.bigGust ? ` The strongest storm gust was ${r.bigGust.mph} mph at ${r.bigGust.where}.` : ""}`
          : "No severe storm reports came in, a calm day on the storm front.",
    },
    {
      kicker: "Extremes",
      title: "Hot and cold corners",
      body:
        g.box
          .filter((b) => /now/.test(b.label))
          .map((b) => `${b.label}: ${b.value} at ${b.where}.`)
          .join(" ") || "The station network was quiet this morning.",
    },
    {
      kicker: "What's next",
      title: g.risk ? `Today: ${RISK[g.risk]}` : "Today's outlook",
      body: g.risk
        ? `The Storm Prediction Center's outlook for today tops out at ${RISK[g.risk]}. Check the SPC & Probability page for the details.`
        : "The Storm Prediction Center's outlook for today was not available when this edition went to press.",
    },
  ];
  return {
    headline:
      r && r.torn
        ? `${r.torn} tornado reports lead the day`
        : total
          ? `${total} storm reports nationwide`
          : "A calm day across the country",
    deck: g.warn
      ? `${g.warn.TO + g.warn.SV + g.warn.FF} warnings went out from the Weather Service.`
      : "",
    stories,
  };
}

/** The edition for yesterday: built once (AI writer first, the desk's template when it's busy) and kept. */
export async function edition(now = Date.now()): Promise<Edition> {
  const day = yesterday(now);
  const path = `times/${day}.json`;
  const had = await readJson<(Edition & { retry?: number }) | null>(path, null);
  if (had && (had.by === "ai" || (had.retry ?? 0) > now)) {
    if (had.x?.pts) return had;
    // Editions printed before the inside pages (or the bulletin's map) existed gain them once.
    const more = { ...had, x: (await gather(day)).x };
    await writeJson(path, more).catch(() => undefined);
    return more;
  }
  const g = await gather(day);
  const prompt = `You are the front page editor of The SSWX Times, a weather newspaper. Write yesterday's front page from these facts.

Answer with JSON only: {"headline": at most 9 words, punchy, newspaper style, "deck": one sentence under 30 words, "stories": exactly 3 objects {"kicker": one or two words, "title": at most 10 words, "body": 2 to 4 sentences}}. Story 1: the biggest storm news. Story 2: temperature extremes and records. Story 3: what's next today.

Rules: use ONLY the numbers, places and facts below; never invent numbers, names, damage, injuries or forecasts. Storm reports are preliminary, so say "reports". Write numbers as digits. Never join words with dashes or hyphens. If a fact is missing, leave that part out.

${g.lines.join("\n")}`;
  const db = supabaseAdmin();
  const ai = await ask({
    feature: "times",
    task: "reason",
    prompt,
    temperature: 0.6,
    maxOutputTokens: 1400,
    json: true,
    schema: {
      type: "OBJECT",
      properties: {
        headline: { type: "STRING" },
        deck: { type: "STRING" },
        stories: {
          type: "ARRAY",
          items: {
            type: "OBJECT",
            properties: {
              kicker: { type: "STRING" },
              title: { type: "STRING" },
              body: { type: "STRING" },
            },
            required: ["kicker", "title", "body"],
          },
        },
      },
      required: ["headline", "deck", "stories"],
    },
    accept: (t) => cleanEdition(t, g.nums),
    passes: 2,
    budget: 40,
    counted: (ok) => db.rpc("count_ai_call", { p_feature: "times", p_ok: ok }),
  }).catch(() => null);
  const text = ai ?? deskEdition(g);
  const peak = Date.parse(`${day}T23:00:00Z`);
  const out: Edition & { retry?: number } = {
    day,
    no: issue(day),
    ...text,
    box: g.box.slice(0, 6),
    image: {
      ts: iso(peak)
        .replace(/[-:TZ]/g, "")
        .slice(0, 12),
      caption: `The national radar at 6 PM Central on ${g.when}.`,
    },
    by: ai ? "ai" : "desk",
    x: g.x,
    built: new Date(now).toISOString(),
    ...(ai ? {} : { retry: now + 3600_000 }),
  };
  await writeJson(path, out).catch(() => undefined);
  return out;
}
