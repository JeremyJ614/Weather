/** The post calendar's day arithmetic (upgrade 11.2). A day is "2026-12-25", on this phone's clock. */
const pad = (n: number) => String(n).padStart(2, "0");
export const dayOf = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const noon = (day: string) => new Date(`${day}T12:00:00Z`);
export const plus = (day: string, n: number) =>
  new Date(noon(day).getTime() + n * 864e5).toISOString().slice(0, 10);
export const weekday = (day: string) => noon(day).getUTCDay();
export const mondayOf = (day: string) => plus(day, -((weekday(day) + 6) % 7));
export const plusMonth = (ym: string, n: number) => {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
};
/** The days a month's page shows, whole weeks from Sunday. */
export function monthDays(ym: string): string[] {
  const first = `${ym}-01`;
  const from = plus(first, -weekday(first));
  const end = plus(`${plusMonth(ym, 1)}-01`, -1);
  const to = plus(end, 6 - weekday(end));
  const out: string[] = [];
  for (let d = from; d <= to; d = plus(d, 1)) out.push(d);
  return out;
}
/** A day and a clock time ("09:00"), read on this phone's clock. */
export const moment = (day: string, time: string) =>
  new Date(`${day}T${time}:00`).toISOString();
export const timeOf = (iso: string) => {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
/** 9:00 in the morning, or the next full hour when that has passed. */
export function firstTime(day: string, now: Date) {
  if (day !== dayOf(now) || now.getHours() < 9) return "09:00";
  return now.getHours() < 23 ? `${pad(now.getHours() + 1)}:00` : "23:55";
}
export const say = (day: string, o: Intl.DateTimeFormatOptions) =>
  noon(day).toLocaleDateString("en-US", { timeZone: "UTC", ...o });
