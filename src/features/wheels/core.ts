/** The date and time wheels' arithmetic. All in plain numbers, so no time zone can move a day. */
export type Kind = "date" | "time" | "datetime-local" | "month";
export const KINDS: readonly string[] = [
  "date",
  "time",
  "datetime-local",
  "month",
];
export type When = { y: number; mo: number; d: number; h: number; mi: number };

const two = (n: number) => String(n).padStart(2, "0");
export const daysIn = (y: number, mo: number) =>
  new Date(Date.UTC(y, mo + 1, 0)).getUTCDate();
const DAY = 86_400_000;
export const dayNo = (w: When) => Date.UTC(w.y, w.mo, w.d) / DAY;
export const ofDay = (n: number): Pick<When, "y" | "mo" | "d"> => {
  const t = new Date(n * DAY);
  return { y: t.getUTCFullYear(), mo: t.getUTCMonth(), d: t.getUTCDate() };
};

export function read(kind: Kind, v: string): When | null {
  const day = /^(\d{4})-(\d\d)(?:-(\d\d))?/.exec(v);
  const at = /(?:^|T)(\d\d):(\d\d)/.exec(v);
  if (kind === "time" ? !at : !day) return null;
  return {
    y: Number(day?.[1] ?? 2000),
    mo: Number(day?.[2] ?? 1) - 1,
    d: Number(day?.[3] ?? 1),
    h: Number(at?.[1] ?? 0),
    mi: Number(at?.[2] ?? 0),
  };
}

export function write(kind: Kind, w: When) {
  const month = `${String(w.y).padStart(4, "0")}-${two(w.mo + 1)}`;
  const day = `${month}-${two(Math.min(w.d, daysIn(w.y, w.mo)))}`;
  const at = `${two(w.h)}:${two(w.mi)}`;
  return kind === "month"
    ? month
    : kind === "date"
      ? day
      : kind === "time"
        ? at
        : `${day}T${at}`;
}

/** Inside the field's own limits; `why` says which one was hit. */
export function within(
  kind: Kind,
  w: When,
  min: string,
  max: string,
): { w: When; why: "min" | "max" | null } {
  const fixed = { ...w, d: Math.min(w.d, daysIn(w.y, w.mo)) };
  const v = write(kind, fixed);
  const n = v.length;
  if (min && v < min.slice(0, n))
    return { w: { ...fixed, ...read(kind, min) }, why: "min" };
  if (max && v > max.slice(0, n))
    return { w: { ...fixed, ...read(kind, max) }, why: "max" };
  return { w: fixed, why: null };
}

const fmt = (o: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-US", { ...o, timeZone: "UTC" });
const LONG = fmt({ weekday: "long", month: "long", day: "numeric" });
const MONTH = fmt({ month: "long", year: "numeric" });
const SHORT = fmt({ weekday: "short", month: "short", day: "numeric" });
export const MONTHS = Array.from({ length: 12 }, (_, i) =>
  fmt({ month: "long" }).format(Date.UTC(2024, i, 15)),
);
export const dayName = (n: number) => SHORT.format(n * DAY).replace(",", "");
export const clock = (h: number, mi: number) =>
  `${h % 12 || 12}:${two(mi)} ${h < 12 ? "AM" : "PM"}`;

/** What the top of the sheet says: the day, and the time under it. */
export function say(kind: Kind, w: When): [string, string] {
  const t = Date.UTC(w.y, w.mo, Math.min(w.d, daysIn(w.y, w.mo)));
  if (kind === "time") return [clock(w.h, w.mi), ""];
  if (kind === "month") return [MONTH.format(t), ""];
  return [
    LONG.format(t),
    kind === "date" ? String(w.y) : `${w.y} · ${clock(w.h, w.mi)}`,
  ];
}

export type Column = {
  label: string;
  rows: string[];
  /** The row a date sits on. */
  find: (w: When) => number;
  /** The date with this wheel on row `i`. */
  put: (w: When, i: number) => When;
};

/** The wheels a field needs. `now` is where an empty field starts. */
export function columnsFor(
  kind: Kind,
  w: When,
  o: { min: string; max: string; step: number; birthday: boolean; now: When },
): Column[] {
  const [lo, hi] = [read(kind, o.min), read(kind, o.max)];
  const out: Column[] = [];
  const month: Column = {
    label: "Month",
    rows: MONTHS,
    find: (x) => x.mo,
    put: (x, i) => ({ ...x, mo: i }),
  };
  const y0 = lo?.y ?? Math.min(w.y, o.now.y) - (o.birthday ? 110 : 80);
  const y1 = Math.max(
    y0,
    hi?.y ?? (o.birthday ? o.now.y : Math.max(w.y, o.now.y) + 10),
  );
  const year: Column = {
    label: "Year",
    rows: Array.from({ length: y1 - y0 + 1 }, (_, i) => String(y0 + i)),
    find: (x) => x.y - y0,
    put: (x, i) => ({ ...x, y: y0 + i }),
  };
  if (kind === "month") out.push(month, year);
  if (kind === "date")
    out.push(
      month,
      {
        label: "Day",
        rows: Array.from({ length: 31 }, (_, i) => String(i + 1)),
        find: (x) => x.d - 1,
        put: (x, i) => ({ ...x, d: i + 1 }),
      },
      year,
    );
  if (kind === "datetime-local") {
    const here = dayNo(w);
    const from = Math.max(lo ? dayNo(lo) : -1e9, here - 370);
    const to = Math.max(from, Math.min(hi ? dayNo(hi) : 1e9, here + 370));
    out.push({
      label: "Day",
      rows: Array.from({ length: to - from + 1 }, (_, i) => dayName(from + i)),
      find: (x) => dayNo(x) - from,
      put: (x, i) => ({ ...x, ...ofDay(from + i) }),
    });
  }
  if (kind === "time" || kind === "datetime-local") {
    const by = Math.min(30, Math.max(1, Math.round(o.step / 60)));
    out.push(
      {
        label: "Hour",
        rows: Array.from({ length: 12 }, (_, i) => String(i || 12)),
        find: (x) => x.h % 12,
        put: (x, i) => ({ ...x, h: i + (x.h >= 12 ? 12 : 0) }),
      },
      {
        label: "Min",
        rows: Array.from({ length: Math.floor(60 / by) }, (_, i) =>
          two(i * by),
        ),
        find: (x) => Math.round(x.mi / by) % Math.floor(60 / by),
        put: (x, i) => ({ ...x, mi: i * by }),
      },
      {
        label: "",
        rows: ["AM", "PM"],
        find: (x) => (x.h < 12 ? 0 : 1),
        put: (x, i) => ({ ...x, h: (x.h % 12) + i * 12 }),
      },
    );
  }
  return out;
}
