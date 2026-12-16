import "server-only";
import { gunzipSync } from "node:zlib";
import { parseA, parseB, type Best, type Row } from "./atcf";

const ATCF = "https://ftp.nhc.noaa.gov/atcf";
/** JTWC's basins (West Pacific, Indian Ocean, Southern Hemisphere) via NCAR RAL's open mirror. */
const RAL = "https://hurricanes.ral.ucar.edu/repository/data";
const WORLD = /^(sh|wp|io)\d{6}$/;

async function worldDeck(id: string, kind: "a" | "b"): Promise<string | null> {
  const year = id.slice(-4);
  const dir = `${RAL}/${kind}decks_open`;
  for (const url of [
    `${dir}/${kind}${id}.dat`,
    `${dir}/${year}/${kind}${id}.dat`,
  ]) {
    const r = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(25000),
    }).catch(() => null);
    if (r?.ok) return r.text();
  }
  return null;
}

/** This season's decks sit in `aid_public` and `btk`; past seasons move to `archive/<year>/`. */
async function deckText(id: string, kind: "a" | "b"): Promise<string | null> {
  if (WORLD.test(id)) return worldDeck(id, kind);
  const year = id.slice(-4);
  const live =
    kind === "a"
      ? `${ATCF}/aid_public/a${id}.dat.gz`
      : `${ATCF}/btk/b${id}.dat`;
  const old = `${ATCF}/archive/${year}/${kind}${id}.dat.gz`;
  for (const url of [live, old]) {
    const r = await fetch(url, { cache: "no-store" }).catch(() => null);
    if (!r?.ok) continue;
    const buf = Buffer.from(await r.arrayBuffer());
    // NHC answers some missing files with a small HTML page and 200.
    if (url.endsWith(".gz")) {
      if (buf[0] !== 0x1f || buf[1] !== 0x8b) continue;
      return gunzipSync(buf).toString("utf8");
    }
    return buf.toString("utf8");
  }
  return null;
}

/** A storm's raw a-deck text (every model and ensemble member). */
export async function loadADeck(id: string): Promise<string> {
  const a = await deckText(id, "a");
  if (a == null) throw new Error("a-deck");
  return a;
}

/** A storm's raw b-deck text (its best track so far), or empty when NHC has none. */
export async function loadBestText(id: string): Promise<string> {
  return (await deckText(id, "b")) ?? "";
}

/** A storm's best track so far (b-deck): where it has been and how strong it was. */
export async function loadBest(id: string): Promise<Map<string, Best>> {
  return parseB((await deckText(id, "b")) ?? "");
}

/** A storm's roster rows (a-deck) and best track (b-deck). Callers cache their small results. */
export async function loadDecks(
  id: string,
): Promise<{ rows: Row[]; best: Map<string, Best> }> {
  const [a, b] = await Promise.all([deckText(id, "a"), deckText(id, "b")]);
  if (a == null) throw new Error("a-deck");
  return { rows: parseA(a), best: parseB(b ?? "") };
}
