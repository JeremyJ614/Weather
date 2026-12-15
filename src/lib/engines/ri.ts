/**
 * Rapid Intensification (W2-22), the pure part: reads NHC's SHIPS text guidance (the
 * statistical intensity model forecasters use), which carries the environment along the
 * forecast track (shear, sea temperature, ocean heat, mid level humidity) and the RI odds from
 * SHIPS-RII, a logistic model, a Bayesian model and their consensus.
 */
export type RiStep = {
  h: number;
  kt: number | null;
  shear: number | null;
  sst: number | null;
  ohc: number | null;
  rh: number | null;
  pot: number | null;
  lat: number | null;
  lon: number | null;
};
export type RiOdds = {
  kt: number;
  h: number;
  ships: number;
  logistic: number;
  bayes: number;
  consensus: number;
};
export type RiPart = { name: string; value: number; pct: number };
export type Ships = {
  id: string;
  name: string;
  basin: string;
  at: string;
  kt: number;
  steps: RiStep[];
  odds: RiOdds[];
  parts: RiPart[];
};

const num = (s: string | undefined) => {
  if (!s || /x|LOST|DIS|N\/A/i.test(s)) return null;
  const v = parseFloat(s);
  return Number.isFinite(v) ? v : null;
};

function row(lines: string[], label: string): (number | null)[] {
  const l = lines.find((x) => x.startsWith(label));
  if (!l) return [];
  return l.slice(16).trim().split(/\s+/).map(num);
}

export function parseShips(text: string, file: string): Ships | null {
  const lines = text.split("\n");
  const head = lines.find(
    (l) => /\b(AL|EP|CP)\d{6}\b/.test(l) && /UTC/.test(l),
  );
  const m = head?.match(
    /\*\s+(.+?)\s+((AL|EP|CP)\d{6})\s+(\d\d)\/(\d\d)\/(\d\d)\s+(\d\d) UTC/,
  );
  if (!m) return null;
  const times = row(lines, "TIME (HR)");
  if (!times.length) return null;
  const pick = (label: string) => row(lines, label);
  const land = pick("V (KT) LAND");
  const shear = pick("SHEAR (KT)");
  const sst = pick("SST (C)");
  const pot = pick("POT. INT. (KT)");
  const rh = pick("700-500 MB RH");
  const lat = pick("LAT (DEG N)");
  const lon = pick("LONG(DEG W)");
  const ohc = pick("HEAT CONTENT");
  const steps: RiStep[] = times.map((h, i) => ({
    h: h ?? i * 6,
    kt: land[i] ?? null,
    shear: shear[i] ?? null,
    sst: sst[i] ?? null,
    ohc: ohc[i] ?? null,
    rh: rh[i] ?? null,
    pot: pot[i] ?? null,
    lat: lat[i] ?? null,
    lon: lon[i] != null ? -(lon[i] as number) : null,
  }));
  // The RI matrix: "RI (kt / h) | 20/12 | 25/24 | ..." then one row per model.
  const mi = lines.findIndex((l) => l.includes("RI (kt / h)"));
  const odds: RiOdds[] = [];
  if (mi >= 0) {
    const heads = lines[mi]
      .split("|")
      .slice(1)
      .map((s) => s.trim().split("/").map(Number));
    const get = (name: string) => {
      const l = lines.slice(mi, mi + 12).find((x) => x.trim().startsWith(name));
      return l
        ? (l.split(":")[1] ?? "")
            .trim()
            .split(/\s+/)
            .map((s) => parseFloat(s))
        : [];
    };
    const [a, b, c, d] = [
      get("SHIPS-RII"),
      get("Logistic"),
      get("Bayesian"),
      get("Consensus"),
    ];
    heads.forEach(([kt, h], i) =>
      odds.push({
        kt,
        h,
        ships: a[i] ?? 0,
        logistic: b[i] ?? 0,
        bayes: c[i] ?? 0,
        consensus: d[i] ?? 0,
      }),
    );
  }
  const parts: RiPart[] = [];
  const pi = lines.findIndex(
    (l) => l.includes("Predictor") && l.includes("Contribution"),
  );
  if (pi >= 0)
    for (const l of lines.slice(pi + 1, pi + 14)) {
      const p = l.match(/^\s*(.+?)\s*:\s*(-?[\d.]+)\s+.*\s(-?[\d.]+)\s*$/);
      if (p) parts.push({ name: p[1].trim(), value: +p[2], pct: +p[3] });
    }
  const cur = lines.find((l) => l.includes("CURRENT MAX WIND (KT)"));
  return {
    id: m[2].toLowerCase(),
    name: m[1].trim(),
    basin: m[3],
    at: `20${m[6]}-${m[4]}-${m[5]}T${m[7]}:00Z`,
    kt: num(cur?.match(/\(KT\):\s*([\d.]+)/)?.[1]) ?? steps[0]?.kt ?? 0,
    steps: steps.filter((s) => s.h <= 120),
    odds,
    parts,
  };
  void file;
}

/** The engine's level from the consensus RI odds and the forecast change. */
export function riLevel(s: Ships): {
  level: "Steady" | "Strengthening" | "Rapid" | "Explosive";
  idx: number;
} {
  const o = (kt: number, h: number) =>
    s.odds.find((x) => x.kt === kt && x.h === h)?.consensus ?? 0;
  const k0 = s.steps[0]?.kt ?? s.kt;
  const k24 = s.steps.find((x) => x.h === 24)?.kt ?? k0;
  if (o(40, 24) >= 20 || o(35, 24) >= 35) return { level: "Explosive", idx: 3 };
  if (o(30, 24) >= 25 || o(35, 24) >= 15) return { level: "Rapid", idx: 2 };
  if ((k24 ?? 0) - (k0 ?? 0) >= 10 || o(25, 24) >= 20)
    return { level: "Strengthening", idx: 1 };
  return { level: "Steady", idx: 0 };
}

/** 0 to 1: how much a track point's environment favors rapid strengthening. */
export function envScore(p: RiStep) {
  const f = (v: number | null, lo: number, hi: number) =>
    v == null ? 0.5 : Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
  const shear = 1 - f(p.shear, 8, 25);
  const ohc = f(p.ohc, 20, 80);
  const rh = f(p.rh, 45, 75);
  const sst = f(p.sst, 26, 29.5);
  return 0.35 * shear + 0.25 * ohc + 0.2 * rh + 0.2 * sst;
}

const PLAIN: [string, string][] = [
  ["12 HR PERSISTENCE", "how fast it strengthened in the last 12 hours"],
  ["MULTI-LAYER SHEAR", "the wind shear"],
  ["OCEAN HEAT", "the ocean heat under it"],
  ["MAXIMUM WIND", "its current strength"],
  ["STD DEV OF IR", "how tightly organized its cloud tops are"],
  ["BL DRY-AIR", "dry air near the sea surface"],
  ["POT = MPI", "how much room it has left to strengthen"],
  ["AVG. IR BT", "how cold its cloud tops are"],
  ["D200", "the outflow high above it"],
  ["%AREA OF TPW", "the moisture wrapped around it"],
];

/** The plain words recipe: what helps and what holds the storm back right now. */
export function riWhy(s: Ships): string[] {
  const p = s.steps[0];
  const out: string[] = [];
  if (!p) return out;
  if (p.shear != null)
    out.push(
      p.shear <= 10
        ? `Wind shear is low (${p.shear} kt), so the storm can stack up straight.`
        : p.shear >= 20
          ? `Strong wind shear (${p.shear} kt) is tilting the storm, which holds it back.`
          : `Wind shear is moderate (${p.shear} kt).`,
    );
  if (p.ohc != null)
    out.push(
      p.ohc >= 60
        ? `Deep warm water under it (ocean heat ${p.ohc} kJ/cm²) is fuel that won't churn cold.`
        : p.ohc < 30
          ? `Warm water is shallow (ocean heat ${p.ohc} kJ/cm²), so the storm can stir up cooler water.`
          : `Ocean heat is moderate (${p.ohc} kJ/cm²).`,
    );
  if (p.rh != null)
    out.push(
      p.rh >= 65
        ? `The middle of the atmosphere is moist (${p.rh}% humidity), so dry air can't choke it.`
        : p.rh < 50
          ? `Dry air in the middle levels (${p.rh}% humidity) can choke off storms near the center.`
          : `Mid level humidity is middling (${p.rh}%).`,
    );
  if (p.sst != null && p.pot != null)
    out.push(
      `The sea is ${p.sst} °C; in this setup the strongest a storm could get is about ${Math.round(p.pot * 1.15078)} mph.`,
    );
  const top = [...s.parts].sort((a, b) => b.pct - a.pct)[0];
  const say =
    top && PLAIN.find(([k]) => top.name.toUpperCase().startsWith(k))?.[1];
  if (top && top.pct > 0 && say)
    out.push(
      `The biggest push toward rapid strengthening in NHC's guidance: ${say}.`,
    );
  return out;
}
