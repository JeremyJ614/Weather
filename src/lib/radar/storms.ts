/**
 * The storm tracker's sums (upgrade 7.1): every storm the NEXRAD radars' own computers are
 * following, where each one is heading, and when it gets to a town. The list is IEM's copy of
 * NOAA's storm attributes, open to browsers and renewed every minute, so nothing runs on our
 * server.
 */
export const STORM_FEED =
  "https://mesonet.agron.iastate.edu/geojson/nexrad_attr.geojson";

/** Ring colors, by how much a storm needs watching (Admin → Map & data colors → Storm tracker). */
export const STORM_RAMP = [
  { key: "storms:1", def: "#dfe7f5", label: "Storm" },
  { key: "storms:2", def: "#ffc24b", label: "Strong" },
  { key: "storms:3", def: "#ff6a5e", label: "Large hail or rotation" },
  { key: "storms:4", def: "#ff4df0", label: "Strong rotation" },
];

type Attr = {
  nexrad: string;
  storm_id: string;
  /** Kilometers from the radar. */
  range: number;
  tvs: string;
  /** "NONE", or how strong the rotation is, 1 to 25. */
  meso: string;
  posh: number;
  max_size: number;
  vil: number;
  max_dbz: number;
  top: number;
  drct: number;
  sknt: number;
  valid: string;
};
export type StormFeed = {
  features?: {
    geometry: { coordinates: [number, number] } | null;
    properties: Attr;
  }[];
};

export type Storm = {
  /** Radar and storm, as NOAA names them: "TLX-K7". */
  id: string;
  /** Where it is now (its last scan, carried forward). */
  lat: number;
  lon: number;
  /** When a radar last saw it. */
  seen: number;
  /** The way it is going, in degrees, and how fast. */
  to: number;
  mph: number;
  /** Too new to have a path of its own: it is given the one the storms around it share. */
  guess: boolean;
  dbz: number;
  /** Thousands of feet. */
  top: number;
  vil: number;
  /** Inches; 0 when the radar sees none worth naming. */
  hail: number;
  /** 0 none, 1 rotating, 2 strongly, 3 the radar's tornado signature. */
  spin: number;
  /** 0 a shower, 1 a storm, 2 strong, 3 hail or rotation, 4 strong rotation. */
  level: number;
  score: number;
};
export type Town = {
  name: string;
  st: string;
  lat: number;
  lon: number;
  pop: number;
};

/** Miles in a degree of latitude. */
const MI = 69.17;
/** Half the width of a storm's core, in miles. */
const CORE = 4;
/** How far a path can swing by the time it has gone a mile (about 9° either way). */
const SWING = 0.16;
/** Past this many minutes a path is a guess, so nothing is promised. */
export const HORIZON = 90;
const STALE = 25 * 60_000;

const rad = (d: number) => (d * Math.PI) / 180;
const median = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b);
  const k = s.length >> 1;
  return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2;
};
type At = { lat: number; lon: number };
/** Miles east and north from one spot to another, on flat ground. */
const reach = (a: At, b: At): [number, number] => [
  (b.lon - a.lon) * Math.cos(rad(a.lat)) * MI,
  (b.lat - a.lat) * MI,
];
export const milesTo = (a: At, b: At) => Math.hypot(...reach(a, b));

const WAYS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const WORDS = [
  "north",
  "northeast",
  "east",
  "southeast",
  "south",
  "southwest",
  "west",
  "northwest",
];
const eighth = (deg: number) =>
  Math.round((((deg % 360) + 360) % 360) / 45) % 8;
export const way = (deg: number) => WAYS[eighth(deg)];
export const wayWord = (deg: number) => WORDS[eighth(deg)];
/** The bearing from one spot to another. */
export const bearing = (a: At, b: At) => {
  const [x, y] = reach(a, b);
  return ((Math.atan2(x, y) * 180) / Math.PI + 360) % 360;
};

const spinOf = (p: Attr) => {
  // Mountains and wind farms can look like spin, but never in a storm this short.
  if (p.top < 10) return 0;
  if (p.tvs && p.tvs !== "NONE") return 3;
  const rank = Number(p.meso);
  // Ranks 1 to 4 turn up in plain rain; forecasters start to care at 5.
  return rank >= 7 ? 2 : rank >= 5 ? 1 : 0;
};
const levelOf = (s: Omit<Storm, "level" | "score">) =>
  s.spin >= 2
    ? 4
    : s.spin === 1 || s.hail >= 1
      ? 3
      : s.dbz >= 55 || s.vil >= 25 || s.top >= 35 || s.hail >= 0.5
        ? 2
        : s.dbz >= 45
          ? 1
          : 0;

/** Every storm on the list right now, one entry each however many radars see it, worst first. */
export function readStorms(feed: StormFeed, now: number): Storm[] {
  const raw = (feed.features ?? []).flatMap((f) => {
    const p = f.properties;
    const c = f.geometry?.coordinates;
    const t = Date.parse(p?.valid ?? "");
    if (
      !c ||
      !Number.isFinite(c[0] + c[1]) ||
      !(p.max_dbz >= 40) ||
      !(Math.abs(now - t) < STALE)
    )
      return [];
    // The list gives where a storm comes from, the way winds are given.
    const a = rad((p.drct + 180) % 360);
    const mph = p.sknt * 1.15078;
    return {
      p,
      t,
      lon: c[0],
      lat: c[1],
      u: mph * Math.sin(a),
      v: mph * Math.cos(a),
      fresh: !(p.sknt > 0),
    };
  });
  const moving = raw.map((r) => {
    const near = raw.filter(
      (o) =>
        o !== r &&
        !o.fresh &&
        Math.abs(o.lat - r.lat) < 1.1 &&
        Math.abs(o.lon - r.lon) < 1.5,
    );
    let { u, v } = r;
    let guess = false;
    if (near.length >= 3) {
      const mu = median(near.map((o) => o.u));
      const mv = median(near.map((o) => o.v));
      if (r.fresh) {
        [u, v, guess] = [mu, mv, true];
      } else if (near.length >= 5 && Math.hypot(u - mu, v - mv) > 22) {
        // A storm racing against everything around it is two storms mixed up between scans.
        [u, v] = [(u + mu) / 2, (v + mv) / 2];
      }
    }
    const h = Math.max(0, now - r.t) / 3_600_000;
    return {
      ...r,
      u,
      v,
      guess,
      lat: r.lat + (v * h) / MI,
      lon: r.lon + (u * h) / (MI * Math.cos(rad(r.lat))),
    };
  });
  // The closest radar sees a storm best, so its view leads and the others only add to it.
  moving.sort((a, b) => a.p.range - b.p.range);
  const kept: { radars: Set<string>; s: Omit<Storm, "level" | "score"> }[] = [];
  for (const r of moving) {
    const { p } = r;
    const hail = p.max_size >= 0.5 ? p.max_size : 0;
    const twin = kept.find(
      (k) => !k.radars.has(p.nexrad) && milesTo(k.s, r) < 6,
    );
    const mph = Math.hypot(r.u, r.v);
    const to = ((Math.atan2(r.u, r.v) * 180) / Math.PI + 360) % 360;
    if (twin) {
      const { s } = twin;
      twin.radars.add(p.nexrad);
      s.dbz = Math.max(s.dbz, p.max_dbz);
      s.top = Math.max(s.top, p.top);
      s.vil = Math.max(s.vil, p.vil);
      s.hail = Math.max(s.hail, hail);
      s.spin = Math.max(s.spin, spinOf(p));
      s.seen = Math.max(s.seen, r.t);
      if (s.guess && !r.guess) Object.assign(s, { to, mph, guess: false });
      continue;
    }
    kept.push({
      radars: new Set([p.nexrad]),
      s: {
        id: `${p.nexrad}-${p.storm_id}`,
        lat: r.lat,
        lon: r.lon,
        seen: r.t,
        to,
        mph,
        guess: r.guess,
        dbz: p.max_dbz,
        top: p.top,
        vil: p.vil,
        hail,
        spin: spinOf(p),
      },
    });
  }
  return kept
    .map(({ s }) => {
      const level = levelOf(s);
      const score =
        level * 100 +
        s.spin * 20 +
        s.hail * 20 +
        s.vil * 0.6 +
        (s.dbz - 40) +
        s.top * 0.4;
      return { ...s, level, score };
    })
    .sort((a, b) => b.score - a.score);
}

/** Where a storm will be, minutes from now, if it keeps going the way it is. */
export function placeIn(s: Storm, min: number): At {
  const d = (s.mph * min) / 60;
  return {
    lat: s.lat + (d * Math.cos(rad(s.to))) / MI,
    lon: s.lon + (d * Math.sin(rad(s.to))) / (MI * Math.cos(rad(s.lat))),
  };
}

export type Arrival = {
  /** Minutes until its edge gets here; 0 when it is overhead. */
  min: number;
  /** Miles between the place and the middle of the path, and the side it passes on. */
  miss: number;
  side: string;
  /** Straight at it, rather than only within the path's swing. */
  sure: boolean;
};

/** When a storm gets to a place, or null when it isn't heading there in the next hour and a half. */
export function arrival(s: Storm, place: At): Arrival | null {
  const [x, y] = reach(s, place);
  const d = Math.hypot(x, y);
  if (d <= CORE)
    return {
      min: 0,
      miss: d,
      side: wayWord(bearing(place, s)),
      sure: true,
    };
  if (s.mph < 4) return null;
  const ux = Math.sin(rad(s.to));
  const uy = Math.cos(rad(s.to));
  const along = x * ux + y * uy;
  if (along <= 0) return null;
  const miss = Math.abs(ux * y - uy * x);
  if (miss > CORE + along * SWING) return null;
  const min =
    ((along - Math.sqrt(Math.max(0, CORE * CORE - miss * miss))) / s.mph) * 60;
  if (min > HORIZON) return null;
  return {
    min: Math.max(0, min),
    miss,
    side: wayWord((Math.atan2(along * ux - x, along * uy - y) * 180) / Math.PI),
    sure: miss <= CORE + along * 0.05,
  };
}

/** Storms on their way to a place, soonest first, each at least six minutes after the last. */
export function comingTo(storms: Storm[], place: At) {
  const all = storms.flatMap((s) => {
    const a = arrival(s, place);
    return a ? { s, a } : [];
  });
  const list = (all.some((x) => x.a.sure) ? all.filter((x) => x.a.sure) : all)
    // Of storms arriving together, the stronger one is the one to talk about.
    .sort((p, q) => p.a.min - q.a.min || q.s.score - p.s.score);
  const out: typeof list = [];
  for (const x of list) {
    const last = out[out.length - 1];
    if (!last || x.a.min - last.a.min >= 6) out.push(x);
    else if (x.s.score > last.s.score + 60) out[out.length - 1] = x;
  }
  return out;
}

export type Stop = Arrival & { town: Town; own: boolean };

/** The towns a storm will reach, soonest first. */
export function stopsOf(
  s: Storm,
  towns: Town[],
  own: Town | null,
  until: number,
): Stop[] {
  const same = (t: Town) => !!own && milesTo(t, own) < 2.5;
  return [
    ...(own ? [{ town: own, own: true }] : []),
    ...towns.filter((t) => !same(t)).map((town) => ({ town, own: false })),
  ]
    .flatMap((t) => {
      const a = arrival(s, t.town);
      return a && a.min <= until && (a.sure || t.own) ? { ...a, ...t } : [];
    })
    .sort((a, b) => a.min - b.min);
}

/** A stop on the board: its flag's row (0 and 1 above the line, 2 and 3 below; odd is farther). */
export type Flag = Stop & { row: number; width: number };

/**
 * Picks which towns fit on the board and gives each flag a row, so no two overlap and no pole
 * runs through another flag. The viewer's place goes first, then the bigger towns.
 */
export function layFlags(stops: Stop[], px: number, most = 16): Flag[] {
  const rows: Flag[][] = [[], [], [], []];
  const span = (f: { min: number; width: number }) =>
    [f.min * px - 3, f.min * px + f.width + 6] as const;
  const order = [...stops].sort(
    (a, b) => Number(b.own) - Number(a.own) || b.town.pop - a.town.pop,
  );
  let n = 0;
  for (const st of order) {
    if (n >= most) break;
    const f = {
      ...st,
      width: Math.round((st.town.name.length + 7) * 6.4 + 14),
    };
    const [l, r] = span(f);
    const row = [0, 2, 1, 3].find((k) => {
      if (rows[k].some((o) => span(o)[0] < r && l < span(o)[1])) return false;
      const other = rows[k % 2 ? k - 1 : k + 1];
      return k % 2
        ? !other.some((o) => span(o)[0] < l + 4 && l + 2 < span(o)[1])
        : !other.some((o) => l < span(o)[0] + 4 && span(o)[0] + 2 < r);
    });
    if (row === undefined) continue;
    rows[row].push({ ...f, row });
    n++;
  }
  return rows.flat().sort((a, b) => a.min - b.min);
}

/** The shape of where it could go: as wide as the storm now, wider the farther it gets. */
export function coneOf(s: Storm, until: number): [number, number][] {
  const left: [number, number][] = [];
  const right: [number, number][] = [];
  const put = (min: number, turn: number, wide: number): [number, number] => {
    const c = placeIn(s, min);
    const a = rad(s.to + turn);
    return [
      c.lon + (wide * Math.sin(a)) / (MI * Math.cos(rad(c.lat))),
      c.lat + (wide * Math.cos(a)) / MI,
    ];
  };
  const wideAt = (min: number) => CORE + ((s.mph * min) / 60) * SWING;
  for (let m = 0; m <= until; m += until / 6) {
    left.push(put(m, -90, wideAt(m)));
    right.unshift(put(m, 90, wideAt(m)));
  }
  const round = (min: number, from: number) =>
    [30, 60, 90, 120, 150].map((d) => put(min, from + d, wideAt(min)));
  const ring = [...left, ...round(until, -90), ...right, ...round(0, 90)];
  return [...ring, ring[0]];
}

export const SPIN_WORD = [
  "",
  "Rotating",
  "Rotating strongly",
  "Tornado signature",
];
/** What its tag says under the speed. */
export const tagLine = (s: Storm) =>
  [
    s.top >= 5 && `${Math.round(s.top)}k ft`,
    s.hail > 0 && `${s.hail.toFixed(2)}″ hail`,
    SPIN_WORD[s.spin],
  ]
    .filter(Boolean)
    .join(" · ");

export const clock = (t: number) =>
  new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
export const inMinutes = (min: number) =>
  min < 1 ? "now" : `in ${Math.round(min)} min`;
