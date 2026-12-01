import { coord } from "./atcf";

/**
 * Model Spaghetti Lab (Fix list #43 spec §16): every ensemble member's track from NHC's public
 * a-deck. GEFS sends 30 members (AP01 to AP30), its control (AC00) and mean (AEMN); ECMWF's
 * members (EE01… or EN01…) are read too whenever a deck carries them. Pure functions.
 */
export type Pt = [tau: number, lat: number, lon: number, kt: number];
export type Member = { id: string; pts: Pt[] };
export type Ensemble = { dtg: string; members: Member[]; mean: Member | null };
export type Spaghetti = { gefs: Ensemble | null; ecens: Ensemble | null };

const GEFS = /^(AP\d\d|AC00)$/;
// ECMWF's members come under one of two names: EE01 to EE50, or EN/EP pairs with an EC00 control.
const ECENS = /^(EE\d\d|E[NP]\d\d|EC00)$/;
const MEANS: Record<string, "gefs" | "ecens"> = {
  AEMN: "gefs",
  EEMN: "ecens",
  EMNN: "ecens",
};

/** Per family: cycle → member tech → its track. */
type Decks = Record<"gefs" | "ecens", Map<string, Map<string, Pt[]>>>;

function collect(text: string): Decks {
  const raw = {
    gefs: new Map<string, Map<string, Map<number, Pt>>>(),
    ecens: new Map<string, Map<string, Map<number, Pt>>>(),
  };
  for (const line of text.split("\n")) {
    const c = line.split(",").map((x) => x.trim());
    if (c.length < 9) continue;
    const tech = c[4];
    const fam = GEFS.test(tech)
      ? "gefs"
      : ECENS.test(tech)
        ? "ecens"
        : MEANS[tech];
    if (!fam) continue;
    const lat = coord(c[6]);
    const lon = coord(c[7]);
    const tau = Number(c[5]);
    if (lat == null || lon == null || !Number.isFinite(tau)) continue;
    const cyc = raw[fam].get(c[2]) ?? new Map<string, Map<number, Pt>>();
    raw[fam].set(c[2], cyc);
    const t = cyc.get(tech) ?? new Map<number, Pt>();
    cyc.set(tech, t);
    // Wind-radii repeats share the point.
    if (!t.has(tau)) t.set(tau, [tau, lat, lon, Number(c[8]) || 0]);
  }
  const out: Decks = { gefs: new Map(), ecens: new Map() };
  for (const fam of ["gefs", "ecens"] as const)
    for (const [dtg, techs] of raw[fam])
      out[fam].set(
        dtg,
        new Map(
          [...techs].map(([id, pts]) => [
            id,
            [...pts.values()].sort((a, b) => a[0] - b[0]),
          ]),
        ),
      );
  return out;
}

const isMember = (fam: "gefs" | "ecens", id: string) =>
  (fam === "gefs" ? GEFS : ECENS).test(id);

/** The family's ensemble at one cycle, or null when it has under 10 members then. */
function ensembleAt(
  d: Decks,
  fam: "gefs" | "ecens",
  dtg: string,
): Ensemble | null {
  const techs = d[fam].get(dtg);
  if (!techs) return null;
  const tracks = [...techs].map(([id, pts]) => ({ id, pts }));
  let members = tracks
    .filter((t) => isMember(fam, t.id) && t.pts.length > 1)
    .sort((a, b) => a.id.localeCompare(b.id));
  // One naming set per run, never both (they're the same ensemble from two trackers).
  if (fam === "ecens") {
    const ee = members.filter((t) => t.id.startsWith("EE"));
    members =
      ee.length >= 10 ? ee : members.filter((t) => !t.id.startsWith("EE"));
  }
  if (members.length < 10) return null;
  const mean = tracks.find((t) => !isMember(fam, t.id) && t.pts.length > 1);
  return { dtg, members, mean: mean ?? null };
}

/** Every cycle with a real GEFS ensemble, newest first. */
const cyclesOf = (d: Decks) =>
  [...d.gefs.keys()]
    .filter((k) => ensembleAt(d, "gefs", k))
    .sort((a, b) => b.localeCompare(a));

/**
 * The ensembles at `cycle` (or, without one, the newest cycle; for a storm whose last run is
 * days old, the run with the longest member tracks, which shows it at its most interesting).
 * ECMWF's is its newest run at or before the GEFS one.
 */
export function parseMembers(
  text: string,
  cycle?: string,
): Spaghetti & { cycles: string[] } {
  const d = collect(text);
  const cycles = cyclesOf(d);
  let dtg = cycle && cycles.includes(cycle) ? cycle : cycles[0];
  if (!cycle && dtg) {
    const age =
      Date.now() -
      Date.UTC(
        +dtg.slice(0, 4),
        +dtg.slice(4, 6) - 1,
        +dtg.slice(6, 8),
        +dtg.slice(8, 10),
      );
    if (age > 3 * 864e5) {
      const len = (k: string) =>
        ensembleAt(d, "gefs", k)!.members.reduce(
          (a, m) => a + m.pts.at(-1)![0],
          0,
        );
      dtg = cycles.reduce((a, k) => (len(k) > len(a) ? k : a), dtg);
    }
  }
  const ec = [...d.ecens.keys()]
    .filter((k) => !dtg || k <= dtg)
    .sort((a, b) => b.localeCompare(a))
    .map((k) => ensembleAt(d, "ecens", k))
    .find(Boolean);
  return {
    gefs: dtg ? ensembleAt(d, "gefs", dtg) : null,
    ecens: ec ?? null,
    cycles,
  };
}

export type Archived = {
  id: string;
  name: string;
  basin: "AL" | "EP" | "CP";
  year: number;
  /** First and last advisory times, "2026082812". */
  from: string;
  to: string;
};

/** Named storms from NHC's storm list (`atcf/index/storm_list.txt`), newest first. */
export function parseStormList(text: string, since: number): Archived[] {
  const out: Archived[] = [];
  for (const line of text.split("\n")) {
    const c = line.split(",").map((x) => x.trim());
    if (c.length < 21) continue;
    const year = Number(c[8]);
    const basin = c[1] as Archived["basin"];
    const name = c[0];
    if (!(year >= since) || !["AL", "EP", "CP"].includes(basin)) continue;
    if (!name || /^(INVEST|GENESIS|TEST|UNNAMED)/.test(name)) continue;
    if (Number(c[7]) >= 80) continue;
    const id = c[20].toLowerCase();
    if (!/^(al|ep|cp)\d{6}$/.test(id)) continue;
    out.push({
      id,
      name:
        name.length > 3 && /^[A-Z-]+$/.test(name)
          ? name[0] + name.slice(1).toLowerCase()
          : name,
      basin,
      year,
      from: c[11],
      to: c[12] === "9999999999" ? "" : c[12],
    });
  }
  return out.sort((a, b) => b.year - a.year || b.from.localeCompare(a.from));
}

/** Line colors (Admin → Map & data colors → Model spaghetti). */
export const SPAG_FAMS = [
  {
    fam: "gefs",
    key: "trop:spag:gefs",
    def: "#6fb7ff",
    label: "GEFS",
    long: "American ensemble (GEFS)",
  },
  {
    fam: "ecens",
    key: "trop:spag:ecens",
    def: "#ff9b5c",
    label: "ECMWF",
    long: "European ensemble (ECMWF)",
  },
] as const;

/** Track probability ramp: the share of members passing within 75 miles. */
export const PROB_RAMP = [
  { v: 5, key: "trop:prob:5", def: "#2a2350", a: 0.25 },
  { v: 20, key: "trop:prob:20", def: "#5b3fa8", a: 0.45 },
  { v: 40, key: "trop:prob:40", def: "#c27bff", a: 0.55 },
  { v: 60, key: "trop:prob:60", def: "#ff4fa3", a: 0.65 },
  { v: 80, key: "trop:prob:80", def: "#ffe08a", a: 0.75 },
] as const;
