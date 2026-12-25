/**
 * "Fri" for a forecast period. Not from its name: on a holiday the Weather Service calls the day
 * "Christmas Day" or "Labor Day". Its start is local time with the offset written after it.
 */
export const dayShort = (start: string) =>
  new Date(`${start.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-US", {
    weekday: "short",
    timeZone: "UTC",
  });
