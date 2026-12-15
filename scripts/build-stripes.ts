/**
 * Rebuilds src/lib/climo/stripes.json: the annual average temperature of 49 big U.S. cities,
 * 1895 to last year, from NOAA's regional climate centers (ACIS, "threaded" station records
 * that join a city's old and new stations into one series). Run once a year in January:
 *   npx tsx scripts/build-stripes.ts
 */
import { writeFileSync } from "node:fs";
import { PLACES } from "../src/lib/geo/places.data";
import { parsePlaces, searchPlaces } from "../src/lib/geo/search";

const CITIES: [string, string, string][] = [
  ["NYC", "New York", "NY"],
  ["ORD", "Chicago", "IL"],
  ["IAH", "Houston", "TX"],
  ["PHX", "Phoenix", "AZ"],
  ["PHL", "Philadelphia", "PA"],
  ["SAT", "San Antonio", "TX"],
  ["SAN", "San Diego", "CA"],
  ["DFW", "Dallas", "TX"],
  ["JAX", "Jacksonville", "FL"],
  ["CMH", "Columbus", "OH"],
  ["CLT", "Charlotte", "NC"],
  ["IND", "Indianapolis", "IN"],
  ["DEN", "Denver", "CO"],
  ["DCA", "Washington", "DC"],
  ["BOS", "Boston", "MA"],
  ["ELP", "El Paso", "TX"],
  ["DTW", "Detroit", "MI"],
  ["BNA", "Nashville", "TN"],
  ["OKC", "Oklahoma City", "OK"],
  ["MEM", "Memphis", "TN"],
  ["SDF", "Louisville", "KY"],
  ["BWI", "Baltimore", "MD"],
  ["MKE", "Milwaukee", "WI"],
  ["ABQ", "Albuquerque", "NM"],
  ["TUS", "Tucson", "AZ"],
  ["FAT", "Fresno", "CA"],
  ["MCI", "Kansas City", "MO"],
  ["ATL", "Atlanta", "GA"],
  ["OMA", "Omaha", "NE"],
  ["RDU", "Raleigh", "NC"],
  ["MIA", "Miami", "FL"],
  ["MSP", "Minneapolis", "MN"],
  ["TPA", "Tampa", "FL"],
  ["STL", "St. Louis", "MO"],
  ["CLE", "Cleveland", "OH"],
  ["PIT", "Pittsburgh", "PA"],
  ["CVG", "Cincinnati", "OH"],
  ["SLC", "Salt Lake City", "UT"],
  ["BUF", "Buffalo", "NY"],
  ["RIC", "Richmond", "VA"],
  ["ORF", "Norfolk", "VA"],
  ["DSM", "Des Moines", "IA"],
  ["BOI", "Boise", "ID"],
  ["GEG", "Spokane", "WA"],
  ["BIS", "Bismarck", "ND"],
  ["FAR", "Fargo", "ND"],
  ["LIT", "Little Rock", "AR"],
  ["BHM", "Birmingham", "AL"],
  ["ALB", "Albany", "NY"],
];
const FIRST = 1895;

async function main() {
  const last = new Date().getUTCFullYear() - 1;
  const rows = parsePlaces(PLACES);
  const cities = [];
  for (const [id, name, st] of CITIES) {
    const hit = searchPlaces(rows, `${name}, ${st}`, 1)[0];
    if (!hit) throw new Error(`No place for ${name}, ${st}`);
    const r = await fetch("https://data.rcc-acis.org/StnData", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sid: `${id}thr`,
        sdate: `${FIRST}-01-01`,
        edate: `${last}-12-31`,
        elems: [
          {
            name: "avgt",
            interval: "yly",
            duration: "yly",
            reduce: "mean",
            maxmissing: 30,
          },
        ],
      }),
    });
    const { data } = (await r.json()) as { data: [string, string][] };
    const t = data.map(([, v]) =>
      v === "M" || v === "" ? null : Math.round(Number(v) * 10) / 10,
    );
    if (t.filter((v) => v != null).length < 120)
      throw new Error(`${id} has too few years`);
    cities.push({ id, name, st, lat: hit.lat, lon: hit.lon, pop: hit.pop, t });
    console.log(id, name, t.length);
  }
  writeFileSync(
    "src/lib/climo/stripes.json",
    JSON.stringify({
      built: new Date().toISOString().slice(0, 10),
      first: FIRST,
      last,
      cities,
    }),
  );
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
