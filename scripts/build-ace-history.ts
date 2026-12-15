/**
 * Rebuilds src/lib/tropical/ace-history.json: every finished Atlantic season since 2004 from
 * NHC's best-track archive, as daily cumulative ACE. Run once a year after the season ends:
 *   npx tsx scripts/build-ace-history.ts
 */
import { writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { buildSeason, type AceSeason } from "../src/lib/tropical/aceRace";
import { deckIds, FIRST_SEASON } from "../src/lib/tropical/season";

const ATCF = "https://ftp.nhc.noaa.gov/atcf/archive";
async function main() {
  const last = new Date().getUTCFullYear() - 1;
  const years: Record<string, AceSeason> = {};
  for (let y = FIRST_SEASON; y <= last; y++) {
    const list = await (await fetch(`${ATCF}/${y}/`)).text();
    const decks = (
      await Promise.all(
        deckIds(list, "al", y).map(async (id) => {
          const r = await fetch(`${ATCF}/${y}/b${id}.dat.gz`);
          if (!r.ok) return null;
          return {
            id,
            text: gunzipSync(Buffer.from(await r.arrayBuffer())).toString(
              "utf8",
            ),
          };
        }),
      )
    ).filter((d) => d !== null);
    years[y] = buildSeason(y, decks);
    console.log(y, years[y].total, years[y].storms.length);
  }
  writeFileSync(
    "src/lib/tropical/ace-history.json",
    JSON.stringify({ built: new Date().toISOString().slice(0, 10), years }),
  );
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
