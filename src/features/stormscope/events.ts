/** StormScope History (docs/13 §13). Each event's volume lives under public/stormscope/<slug>/
 * until the pipeline (F13) publishes them to the scope/<event> branches. */
export type ScopeEvent = {
  slug: string;
  name: string;
  when: string;
  radar: string;
  rating: string;
  summary: string;
  base: string;
};

export const EVENTS: ScopeEvent[] = [
  {
    slug: "el-reno-2013",
    name: "El Reno, Oklahoma",
    when: "31 May 2013, 6:14 PM CDT",
    radar: "KTLX",
    rating: "EF3 (widest tornado on record, 2.6 miles)",
    summary:
      "The KTLX scan at 23:14:34 UTC, regridded at 300 m across and 250 m up. Rotation (azimuthal shear) shows the mesocyclone over the tornado's path; storm-relative velocity removes the storm's own motion so the spin stands out.",
    base: "/stormscope/el-reno-2013/",
  },
];
