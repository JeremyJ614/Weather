/** StormScope History (docs/13 §13): famous tornadoes at their peak scan, each a NEXRAD Level II
 * volume built by scripts/stormscope/build_volume.py (list: scripts/stormscope/events.json) and
 * served from public/stormscope/<slug>/. Scans the owner keeps from Admin → StormScope scans join
 * these from the scope-live branch. */
export type ScopeEvent = {
  slug: string;
  name: string;
  when: string;
  radar: string;
  rating: string;
  summary: string;
  base: string;
  /** Reflectivity only (MRMS) hides the rotation and velocity fields. */
  reflOnly?: boolean;
};

const ev = (e: Omit<ScopeEvent, "base">): ScopeEvent => ({
  ...e,
  base: `/stormscope/${e.slug}/`,
});

export const EVENTS: ScopeEvent[] = [
  ev({
    slug: "el-reno-2013",
    name: "El Reno, Oklahoma",
    when: "31 May 2013, 6:14 PM CDT",
    radar: "KTLX",
    rating: "EF3, the widest tornado on record (2.6 miles)",
    summary:
      "KTLX's scan as the tornado grew south of El Reno. The rotation climbs through the whole storm, and the low correlation at its base is debris lofted from the ground.",
  }),
  ev({
    slug: "moore-2013",
    name: "Moore, Oklahoma",
    when: "20 May 2013, 3:12 PM CDT",
    radar: "KTLX",
    rating: "EF5",
    summary:
      "KTLX, about 15 miles away, as the tornado tracked east toward Moore. A radar this close sees the couplet right down near the ground, with debris already lofted.",
  }),
  ev({
    slug: "joplin-2011",
    name: "Joplin, Missouri",
    when: "22 May 2011, 5:38 PM CDT",
    radar: "KSGF",
    rating: "EF5",
    summary:
      "KSGF's scan as the tornado entered Joplin. The radar is about 60 miles away, so its lowest beam passes over a mile up: the couplet shows the storm's rotation above the tornado. Before dual polarization, so no correlation coefficient.",
  }),
  ev({
    slug: "tuscaloosa-2011",
    name: "Tuscaloosa, Alabama",
    when: "27 April 2011, 5:10 PM CDT",
    radar: "KBMX",
    rating: "EF4",
    summary:
      "KBMX's scan as the tornado crossed Tuscaloosa during the 27 April 2011 outbreak. Before dual polarization, so no correlation coefficient.",
  }),
  ev({
    slug: "andover-2022",
    name: "Andover, Kansas",
    when: "29 April 2022, 8:03 PM CDT",
    radar: "KICT",
    rating: "EF3",
    summary:
      "KICT, about 15 miles away, as the tornado tracked northeast from south Wichita toward Andover.",
  }),
  ev({
    slug: "rolling-fork-2023",
    name: "Rolling Fork, Mississippi",
    when: "24 March 2023, 8:06 PM CDT",
    radar: "KDGX",
    rating: "EF4",
    summary:
      "KDGX's scan as the tornado struck Rolling Fork after dark. The debris signature sits right on the town.",
  }),
  ev({
    slug: "greenfield-2024",
    name: "Greenfield, Iowa",
    when: "21 May 2024, 3:37 PM CDT",
    radar: "KDMX",
    rating: "EF4",
    summary:
      "KDMX's scan as the tornado reached Greenfield, with debris lofted. The radar is about 50 miles away, so the couplet is sampled from roughly half a mile up.",
  }),
];
