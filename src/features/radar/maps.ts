import { NOAA_MAPS, SHELVES } from "@/lib/radar/noaa";
import { PRODUCTS, type Product } from "@/lib/radar/products";
import { SITE_MAPS } from "@/lib/radar/site";

/** One line per map from before, for the picker. */
const TAG: Record<string, string> = {
  n0q: "Where it's raining, how hard",
  nexrcomp: "The strongest part of each storm",
  nexrdhr: "The lowest beam, every radar",
  mrmsrot: "Paths of spin near the ground",
  mrmsmesh: "Falling right now",
  mrmsrate: "Right now, in mm an hour",
  nexr1hpcp: "What just fell",
  nexrphase: "Rain, snow, hail or storms",
  band13: "Cloud tops, day and night",
  truecolor: "What you'd see from space",
  wv: "Dry air and moisture plumes",
};
/** Clearer names beside the new maps (the products themselves keep theirs). */
const NAME: Record<string, string> = {
  nexrcomp: "Composite radar",
  nexrdhr: "Low-level radar",
  mrmsrot: "Rotation tracks, 1 hour",
  mrmsmesh: "Hail size now",
  mrmsrate: "Rain rate",
  nexr1hpcp: "Rain, last hour",
  nexrphase: "Precipitation type",
  n0q: "Base reflectivity",
  truecolor: "True color",
  wv: "Water vapor",
};

export type MapCard = {
  id: string;
  label: string;
  tag: string;
  loops: boolean;
  product: Product;
};
const CARDS = new Map<string, MapCard>([
  ...PRODUCTS.map((p): [string, MapCard] => [
    p.id,
    {
      id: p.id,
      label: NAME[p.id] ?? p.label,
      tag: TAG[p.id] ?? "",
      loops: true,
      product: p,
    },
  ]),
  ...NOAA_MAPS.map((m): [string, MapCard] => [
    m.id,
    {
      id: m.id,
      label: m.label,
      tag: m.tag,
      loops: !!m.every,
      product: {
        id: m.id,
        label: m.label,
        group: "MRMS",
        source: "noaa",
        code: m.dir,
        desc: m.desc,
        legend: [],
      },
    },
  ]),
]);

for (const m of SITE_MAPS)
  CARDS.set(m.id, {
    id: m.id,
    label: m.label,
    tag: m.tag,
    loops: true,
    product: {
      id: m.id,
      label: m.label,
      group: "Radar",
      source: "site",
      code: m.moment,
      desc: m.desc,
      legend: [],
    },
  });

/** The shelves with their maps on them; one radar's own come second. */
export const RADAR_SHELVES = [
  SHELVES[0],
  {
    id: "site",
    label: "One radar, live",
    maps: SITE_MAPS.map((m) => m.id),
  },
  ...SHELVES.slice(1),
].map((x) => ({
  ...x,
  cards: x.maps.map((id) => CARDS.get(id)!),
}));
export const MAP_COUNT = CARDS.size;
export const cardOf = (id: string) => CARDS.get(id)!;
export const shelfOf = (id: string) =>
  RADAR_SHELVES.find((x) => x.maps.includes(id))!;
