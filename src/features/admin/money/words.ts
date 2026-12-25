/** "Dec", or "Jan 2027" when the year turns. */
export const monthName = (key: string, year = false) =>
  new Date(`${key}-15T12:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "short",
    ...(year ? { year: "numeric" } : {}),
  });
/** "$1,240", with cents only when they are there. */
export const usd = (cents: number) =>
  (cents / 100).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: cents % 100 ? 2 : 0,
    maximumFractionDigits: cents % 100 ? 2 : 0,
  });
