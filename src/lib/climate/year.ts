/**
 * One station's last 365 days, asked of NOAA's regional climate centers (ACIS) straight from the
 * phone, and the days worth pointing at (One Year of Weather, upgrade 12.4). The arithmetic is
 * pure, so it is tested.
 */
export type Day = {
  ymd: string;
  hi: number;
  lo: number;
  rain: number;
  snow: number;
};
export type Moment = {
  i: number;
  kind: "hot" | "cold" | "wet" | "snow" | "freeze" | "warm" | "swing";
  title: string;
  note: string;
};
export type Year = {
  station: string;
  days: Day[];
  moments: Moment[];
  wet: number;
  rain: number;
  snow: number;
  hot: number;
  cold: number;
};

const num = (v: string | undefined) => {
  if (v === undefined) return null;
  if (v.startsWith("T")) return 0;
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : null;
};

/** Rows as ACIS sends them ([day, high, low, rain, snow], "M" missing, "T" a trace) as whole days. */
export function daysOf(rows: string[][]): { days: Day[]; missing: number } {
  let missing = 0;
  const hi = rows.map((r) => num(r[1]));
  const lo = rows.map((r) => num(r[2]));
  // A gap takes the days on either side of it.
  const fill = (l: (number | null)[]) =>
    l.map((v, i) => {
      if (v !== null) return v;
      let a = i;
      let b = i;
      while (a >= 0 && l[a] === null) a--;
      while (b < l.length && l[b] === null) b++;
      const x = l[a] ?? null;
      const y = l[b] ?? null;
      if (x === null) return y ?? 0;
      if (y === null) return x;
      return x + ((y - x) * (i - a)) / (b - a);
    });
  hi.forEach((v, i) => (v === null || lo[i] === null) && missing++);
  const H = fill(hi);
  const L = fill(lo);
  return {
    missing,
    days: rows.map((r, i) => ({
      ymd: r[0],
      hi: Math.max(H[i], L[i]),
      lo: Math.min(H[i], L[i]),
      rain: num(r[3]) ?? 0,
      snow: num(r[4]) ?? 0,
    })),
  };
}

const say = (ymd: string) =>
  new Date(`${ymd}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
const best = (d: Day[], f: (d: Day) => number) =>
  d.reduce((k, x, i) => (f(x) > f(d[k]) ? i : k), 0);

export function yearOf(station: string, days: Day[]): Year {
  const hot = best(days, (d) => d.hi);
  const cold = best(days, (d) => -d.lo);
  const wet = best(days, (d) => d.rain);
  const snowy = best(days, (d) => d.snow);
  const all: Moment[] = [
    {
      i: hot,
      kind: "hot",
      title: `${Math.round(days[hot].hi)}°`,
      note: `Hottest day, ${say(days[hot].ymd)}`,
    },
    {
      i: cold,
      kind: "cold",
      title: `${Math.round(days[cold].lo)}°`,
      note: `Coldest morning, ${say(days[cold].ymd)}`,
    },
  ];
  if (days[wet].rain >= 0.25)
    all.push({
      i: wet,
      kind: "wet",
      title: `${days[wet].rain.toFixed(2)} in`,
      note: `Wettest day, ${say(days[wet].ymd)}`,
    });
  if (days[snowy].snow >= 0.5)
    all.push({
      i: snowy,
      kind: "snow",
      title: `${days[snowy].snow.toFixed(1)} in`,
      note: `Biggest snow, ${say(days[snowy].ymd)}`,
    });
  // The first freeze after a summer: the first freezing night with the 45 before it all above.
  const fall = days.findIndex(
    (d, i) =>
      i > 45 && d.lo <= 32 && days.slice(i - 45, i).every((x) => x.lo > 32),
  );
  if (fall > 0)
    all.push({
      i: fall,
      kind: "freeze",
      title: `${Math.round(days[fall].lo)}°`,
      note: `First freeze, ${say(days[fall].ymd)}`,
    });
  const warm = days.findIndex(
    (d, i) =>
      i > 30 && d.hi >= 80 && days.slice(i - 30, i).every((x) => x.hi < 80),
  );
  if (warm > 0)
    all.push({
      i: warm,
      kind: "warm",
      title: `${Math.round(days[warm].hi)}°`,
      note: `First 80s in a while, ${say(days[warm].ymd)}`,
    });
  const swing =
    best(
      days.slice(1).map((d, i) => ({ ...d, hi: Math.abs(d.hi - days[i].hi) })),
      (d) => d.hi,
    ) + 1;
  const jump = Math.round(days[swing].hi - days[swing - 1].hi);
  if (Math.abs(jump) >= 25)
    all.push({
      i: swing,
      kind: "swing",
      title: `${Math.abs(jump)}° ${jump < 0 ? "drop" : "jump"}`,
      note: `In one day, ${say(days[swing].ymd)}`,
    });
  // Room to read each one: the first kinds win a crowded week.
  const moments: Moment[] = [];
  for (const m of all)
    if (moments.every((x) => Math.abs(x.i - m.i) >= 24)) moments.push(m);
  return {
    station,
    days,
    moments: moments.sort((a, b) => a.i - b.i),
    wet: days.filter((d) => d.rain >= 0.01).length,
    rain: days.reduce((a, d) => a + d.rain, 0),
    snow: days.reduce((a, d) => a + d.snow, 0),
    hot: days[hot].hi,
    cold: days[cold].lo,
  };
}

const ask = async <T>(
  path: string,
  params: object,
  signal: AbortSignal,
): Promise<T> => {
  const r = await fetch(
    `https://data.rcc-acis.org/${path}?params=${encodeURIComponent(JSON.stringify(params))}`,
    { signal },
  );
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
};
const kept = new Map<string, Year>();
/** The nearest station with nearly every day of the past year, or null. */
export async function readYear(
  lat: number,
  lon: number,
  today: Date,
  signal: AbortSignal,
): Promise<Year | null> {
  const iso = (d: number) =>
    new Date(today.getTime() + d * 86_400_000).toISOString().slice(0, 10);
  const key = `${lat.toFixed(2)},${lon.toFixed(2)},${iso(0)}`;
  const had = kept.get(key);
  if (had) return had;
  const { meta } = await ask<{
    meta: { name: string; ll: [number, number]; sids: string[] }[];
  }>(
    "StnMeta",
    {
      bbox: [lon - 1.1, lat - 0.9, lon + 1.1, lat + 0.9]
        .map((x) => x.toFixed(2))
        .join(","),
      elems: "maxt,mint,pcpn",
      sdate: iso(-365),
      edate: iso(-1),
      meta: "name,sids,ll",
    },
    signal,
  );
  const near = meta
    .map((m) => ({
      ...m,
      sid:
        m.sids.find((x) => x.endsWith(" 3")) ??
        m.sids.find((x) => x.endsWith(" 1")),
      far: Math.hypot(
        (m.ll[0] - lon) * Math.cos((lat * Math.PI) / 180),
        m.ll[1] - lat,
      ),
    }))
    .filter((m) => m.sid)
    .sort((a, b) => a.far - b.far)
    .slice(0, 5);
  for (const m of near) {
    const r = await ask<{ data?: string[][] }>(
      "StnData",
      {
        sid: m.sid,
        sdate: iso(-365),
        edate: iso(-1),
        elems: "maxt,mint,pcpn,snow",
      },
      signal,
    ).catch(() => null);
    if (!r?.data || r.data.length < 360) continue;
    const { days, missing } = daysOf(r.data);
    if (missing > 25) continue;
    const y = yearOf(m.name, days);
    kept.set(key, y);
    return y;
  }
  return null;
}
