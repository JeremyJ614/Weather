/** The U.S. time zone a longitude sits in, near enough for a clock on a clip's map. */
export const tzForLon = (lon: number) =>
  lon > -85
    ? "America/New_York"
    : lon > -102
      ? "America/Chicago"
      : lon > -114
        ? "America/Denver"
        : "America/Los_Angeles";
