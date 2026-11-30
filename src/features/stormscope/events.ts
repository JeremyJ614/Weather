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
  /** Reflectivity only (MRMS) hides the rotation and velocity fields. */
  reflOnly?: boolean;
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
  {
    slug: "mrms-2025-03-15",
    name: "Mississippi, Alabama and Tennessee (national 3D mosaic)",
    when: "15 March 2025, 4:00 PM CDT",
    radar: "NOAA MRMS (all radars)",
    rating: "SPC High Risk outbreak",
    summary:
      "NOAA's MRMS 3D mosaic merges every radar into one grid every 2 minutes: 33 heights, about 2 km across. Coarser than one radar's Level II scan, but it covers 1,300 km at once.",
    base: "/stormscope/mrms-2025-03-15/",
    reflOnly: true,
  },
];
