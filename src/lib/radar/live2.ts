/**
 * NOAA's radars while they scan (upgrade 7.2). Every radar sends its scan in pieces, each a
 * sixth or a third of one turn of the antenna, to a public bucket two or three seconds after the
 * antenna sweeps them. A piece is named `KTLX/679/20261224-070857-006-I`: the radar, a running
 * number for the volume, when that volume began, the piece, and its kind (S starts a volume, E
 * ends it). The first piece holds the plan: every turn the antenna will make and how high it
 * points. So one tilt of one radar is six small files, about half a megabyte, where the finished
 * volume is ten.
 */
export const LIVE = "https://unidata-nexrad-level2-chunks.s3.amazonaws.com";

export type Piece = {
  key: string;
  /** The volume's running number, 1 to 999. */
  vol: number;
  /** When the volume began, and when this piece arrived (ms). */
  at: number;
  put: number;
  /** Its place in the volume, from 1. */
  n: number;
  size: number;
  last: boolean;
};
/** What one turn measures: far (rain, debris), wind, or both at once. */
export type Kind = "long" | "wind" | "both";
export type Cut = {
  /** Its number in the volume, from 1. */
  elev: number;
  /** Degrees above the horizon. */
  angle: number;
  kind: Kind;
  /** Degrees a second. */
  rate: number;
  /** Its first and last pieces. */
  from: number;
  to: number;
};
export type Look = { tilt: number; want: "long" | "wind" };

const NAME =
  /^([A-Z]{4})\/(\d+)\/(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)-(\d{3})-([SIE])$/;

/** The pieces in a bucket listing, in order. */
export function readPieces(xml: string): Piece[] {
  const out: Piece[] = [];
  for (const [, body] of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
    const key = /<Key>([^<]+)</.exec(body)?.[1] ?? "";
    const m = NAME.exec(key);
    if (!m) continue;
    const [y, mo, d, h, mi, s] = m.slice(3, 9).map(Number);
    out.push({
      key,
      vol: +m[2],
      at: Date.UTC(y, mo - 1, d, h, mi, s),
      put: Date.parse(/<LastModified>([^<]+)</.exec(body)?.[1] ?? "") || 0,
      n: +m[9],
      size: +(/<Size>(\d+)</.exec(body)?.[1] ?? 0),
      last: m[10] === "E",
    });
  }
  return out.sort((a, b) => a.n - b.n);
}

export const after = (vol: number) => (vol >= 999 ? 1 : vol + 1);
export const before = (vol: number) => (vol <= 1 ? 999 : vol - 1);

/**
 * The volumes a radar's folder ends at. Numbers run 1 to 999 and round again, and old ones are
 * cleared away, so the newest is one whose next number isn't there; a gap leaves a few.
 */
export function endsOf(xml: string): number[] {
  const have = new Set(
    [...xml.matchAll(/<Prefix>[A-Z]{4}\/(\d+)\/<\/Prefix>/g)].map((m) => +m[1]),
  );
  return [...have].filter((v) => !have.has(after(v)));
}

const FRAME = 2432;
const HEAD = 28;
/**
 * The plan in a volume's first piece, unpacked (message 5, the volume coverage pattern): its
 * number and every turn, with the pieces each will come in: six for a turn of half-degree rays,
 * three for whole-degree ones.
 */
export function readPlan(raw: Uint8Array): { vcp: number; cuts: Cut[] } | null {
  const v = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  for (let at = 0; at + FRAME <= raw.length; at += FRAME) {
    if (raw[at + 15] !== 5) continue;
    const b = at + HEAD;
    const n = v.getUint16(b + 6);
    if (n < 1 || n > 40) return null;
    const cuts: Cut[] = [];
    let piece = 2;
    for (let i = 0; i < n; i++) {
      const c = b + 22 + i * 46;
      const wave = raw[c + 3];
      const many = raw[c + 4] & 1 ? 6 : 3;
      cuts.push({
        elev: i + 1,
        angle: Math.round(((v.getUint16(c) * 180) / 32768) * 10) / 10,
        kind: wave === 1 ? "long" : wave === 2 ? "wind" : "both",
        rate: (v.getUint16(c + 8) * 22.5) / 16384 || 20,
        from: piece,
        to: piece + many - 1,
      });
      piece += many;
    }
    return { vcp: v.getUint16(b + 4), cuts };
  }
  return null;
}

/** Every tilt a plan has, lowest first. */
export const tiltsOf = (cuts: Cut[]) =>
  [...new Set(cuts.map((c) => c.angle))].sort((a, b) => a - b);

/** The tilt of a plan nearest the one asked for. */
export const tiltNear = (cuts: Cut[], tilt: number) =>
  tiltsOf(cuts).reduce(
    (a, b) => (Math.abs(b - tilt) < Math.abs(a - tilt) ? b : a),
    Infinity,
  );

/** The turns of a plan that hold a look, in the order the antenna makes them. */
export function cutsFor(cuts: Cut[], look: Look): Cut[] {
  const angle = tiltNear(cuts, look.tilt);
  const here = cuts.filter((c) => c.angle === angle);
  const right = here.filter((c) => c.kind === look.want || c.kind === "both");
  return right.length ? right : here;
}

/** Seconds the antenna needs for one turn, and to reach the next. */
export const spell = (c: Cut) => 360 / c.rate + 0.7;
/** Seconds from the start of a volume to the end of a turn. */
export const endOf = (cuts: Cut[], c: Cut) =>
  cuts.reduce((n, x) => (x.elev <= c.elev ? n + spell(x) : n), 0);

/** The turn a piece belongs to. */
export const cutOf = (cuts: Cut[], piece: number) =>
  cuts.find((c) => piece >= c.from && piece <= c.to) ?? null;

/** Seconds until the antenna comes round to a look again, once `have` pieces are in. */
export function waitFor(cuts: Cut[], have: number, look: Look): number {
  const now = cutOf(cuts, have + 1);
  const mine = cutsFor(cuts, look);
  const left = now
    ? spell(now) * (1 - (have + 1 - now.from) / (now.to - now.from + 1))
    : 0;
  const at = now?.elev ?? cuts.length + 1;
  const soon = mine.find((c) => c.elev > at);
  const between = (from: number, to: number) =>
    cuts.reduce((n, c) => (c.elev > from && c.elev < to ? n + spell(c) : n), 0);
  if (soon) return left + between(at, soon.elev);
  // Not again in this volume: the rest of it, a moment to start over, then the next one's.
  return left + between(at, 99) + 6 + between(0, mine[0]?.elev ?? 1);
}

/** Storm mode scans the whole sky every few minutes; clear-air mode takes twice as long. */
export const stormMode = (vcp: number) => ![31, 32, 35].includes(vcp);

/** At most `n` of a list (oldest first) spread evenly over its time, always with the newest. */
export function thin<T>(list: T[], n: number, at: (x: T) => number): T[] {
  if (list.length <= n) return list;
  const [a, b] = [at(list[0]), at(list[list.length - 1])];
  const out = new Set<T>();
  for (let i = 0; i < n; i++) {
    const t = b - ((b - a) * i) / (n - 1);
    out.add(
      list.reduce((x, y) =>
        Math.abs(at(y) - t) < Math.abs(at(x) - t) ? y : x,
      ),
    );
  }
  return list.filter((x) => out.has(x));
}

/** A listing of the bucket. */
async function ask(q: Record<string, string>, signal?: AbortSignal) {
  const r = await fetch(
    `${LIVE}/?${new URLSearchParams({ "list-type": "2", ...q })}`,
    { signal, cache: "no-store" },
  );
  if (!r.ok) throw new Error(`The live radar feed answered ${r.status}.`);
  return r.text();
}

/** A volume's pieces, or only those after one already in hand. */
export const piecesOf = async (
  site: string,
  vol: number,
  o: { after?: string; max?: number; signal?: AbortSignal } = {},
) =>
  readPieces(
    await ask(
      {
        prefix: `${site}/${vol}/`,
        ...(o.after && { "start-after": o.after }),
        ...(o.max && { "max-keys": String(o.max) }),
      },
      o.signal,
    ),
  );

/** The first piece of the newest volume a radar has sent, however old it is. */
export async function newestStart(site: string, signal?: AbortSignal) {
  const ends = endsOf(
    await ask({ prefix: `${site}/`, delimiter: "/" }, signal),
  );
  const first = await Promise.all(
    ends.slice(0, 12).map((v) => piecesOf(site, v, { max: 1, signal })),
  );
  return (
    first
      .flat()
      .sort((a, b) => b.at - a.at)
      .at(0) ?? null
  );
}

// --- where the beam is -------------------------------------------------------

const RE_MI = 3958.8;
/** A radar beam bends a little toward the ground: as if the earth were a third bigger. */
const BENT = (4 / 3) * RE_MI;
const RAD = Math.PI / 180;

/** Feet above the radar's own height, `miles` out along the ground. */
export const beamFeet = (miles: number, tilt: number) =>
  BENT *
  (Math.cos(tilt * RAD) / Math.cos(tilt * RAD + miles / BENT) - 1) *
  5280;

/** Miles and bearing (degrees) from one spot to another. */
export function polarTo(
  a: { lat: number; lon: number },
  b: { lat: number; lon: number },
) {
  const [p1, p2, dl] = [a.lat * RAD, b.lat * RAD, (b.lon - a.lon) * RAD];
  const h =
    Math.sin((p2 - p1) / 2) ** 2 +
    Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  const az = Math.atan2(
    Math.sin(dl) * Math.cos(p2),
    Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl),
  );
  return {
    miles: 2 * RE_MI * Math.asin(Math.min(1, Math.sqrt(h))),
    az: (az / RAD + 360) % 360,
  };
}
/** The spot `miles` out on a bearing. */
export function spotAt(
  a: { lat: number; lon: number },
  miles: number,
  az: number,
) {
  const [d, p, b] = [miles / RE_MI, a.lat * RAD, az * RAD];
  const lat = Math.asin(
    Math.sin(p) * Math.cos(d) + Math.cos(p) * Math.sin(d) * Math.cos(b),
  );
  const lon =
    a.lon * RAD +
    Math.atan2(
      Math.sin(b) * Math.sin(d) * Math.cos(p),
      Math.cos(d) - Math.sin(p) * Math.sin(lat),
    );
  return { lat: lat / RAD, lon: lon / RAD };
}
