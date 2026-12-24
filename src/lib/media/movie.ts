/**
 * Writes a finished movie file the way a station's systems expect it (Newsroom 9.2): one H.264
 * picture track at an exactly steady rate, marked as HD color (BT.709), one sound track, and the
 * index at the front so it opens at once. `.mp4` carries AAC sound, `.mov` uncompressed sound.
 * The pictures go to the browser's own storage as they come, so a long show doesn't fill a phone.
 */
export type Picture = {
  w: number;
  h: number;
  /** Pictures a second as a fraction: 30000 / 1001 is television's 29.97. */
  rate: readonly [number, number];
  /** The encoder's own description (avcC). */
  setup: Uint8Array;
};
export type Sound = {
  kind: "aac" | "pcm";
  hz: number;
  channels: number;
  /** AAC only: the encoder's own description (AudioSpecificConfig). */
  setup?: Uint8Array;
};
type Bytes = Uint8Array<ArrayBuffer>;
type Part = Uint8Array | number[] | string;

const text = new TextEncoder();
const flat = (parts: Part[]): Bytes => {
  const all = parts.map((p) =>
    typeof p === "string"
      ? text.encode(p)
      : p instanceof Uint8Array
        ? p
        : Uint8Array.from(p),
  );
  const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of all) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};
const u16 = (v: number) => [(v >> 8) & 255, v & 255];
const u32 = (v: number) => [
  (v >>> 24) & 255,
  (v >>> 16) & 255,
  (v >>> 8) & 255,
  v & 255,
];
const zeros = (n: number) => new Uint8Array(n);
const box = (type: string, ...parts: Part[]) => {
  const body = flat(parts);
  return flat([u32(body.length + 8), type, body]);
};
/** A box with a version and flags. */
const full = (type: string, flags: number, ...parts: Part[]) =>
  box(type, u32(flags), ...parts);
/** A long list of 32-bit numbers. */
const list32 = (v: ArrayLike<number>) => {
  const out = new Uint8Array(v.length * 4);
  const d = new DataView(out.buffer);
  for (let i = 0; i < v.length; i++) d.setUint32(i * 4, v[i]);
  return out;
};
const SQUARE = [
  ...u32(0x10000),
  ...u32(0),
  ...u32(0),
  ...u32(0),
  ...u32(0x10000),
  ...u32(0),
  ...u32(0),
  ...u32(0),
  ...u32(0x40000000),
];
/** Seconds since 1904, the movie file's own calendar. */
const since1904 = (ms: number) => Math.floor(ms / 1000) + 2082844800;

type Track = {
  /** Bytes of each picture or AAC frame; PCM needs none. */
  sizes: number[];
  /** Runs of the track in the file: where, and how many pictures, frames or samples. */
  runs: { at: number; n: number }[];
  n: number;
};
const track = (): Track => ({ sizes: [], runs: [], n: 0 });

export class Movie {
  private stored: Blob[] = [];
  private fresh: Bytes[] = [];
  private waiting = 0;
  private at = 0;
  private last: Track | null = null;
  private pictures = track();
  private sounds = track();
  private keys: number[] = [];

  constructor(
    private kind: "mp4" | "mov",
    private pic: Picture,
    private snd: Sound | null,
  ) {}

  private put(t: Track, bytes: Uint8Array, n: number) {
    if (this.last === t) t.runs.at(-1)!.n += n;
    else t.runs.push({ at: this.at, n });
    this.last = t;
    t.n += n;
    this.at += bytes.length;
    this.fresh.push(bytes as Bytes);
    this.waiting += bytes.length;
    if (this.waiting < 4e6) return;
    this.stored.push(new Blob(this.fresh));
    this.fresh = [];
    this.waiting = 0;
  }
  picture(bytes: Uint8Array, key: boolean) {
    if (key) this.keys.push(this.pictures.n + 1);
    this.pictures.sizes.push(bytes.length);
    this.put(this.pictures, bytes, 1);
  }
  /** One AAC frame, or any run of uncompressed samples. */
  sound(bytes: Uint8Array) {
    const s = this.snd;
    if (!s) return;
    if (s.kind === "aac") this.sounds.sizes.push(bytes.length);
    this.put(
      this.sounds,
      bytes,
      s.kind === "aac" ? 1 : bytes.length / (2 * s.channels),
    );
  }

  private stbl(
    t: Track,
    entry: Uint8Array,
    step: number,
    base: number,
    more: Uint8Array[] = [],
  ) {
    // Runs of the same length share one line of the index.
    const runs: number[] = [];
    let was = -1;
    t.runs.forEach((r, i) => {
      if (r.n !== was) runs.push(i + 1, r.n, 1);
      was = r.n;
    });
    const wide = base + this.at > 0xffffffff;
    const spots = wide
      ? list32(
          t.runs.flatMap((r) => [
            Math.floor((base + r.at) / 2 ** 32),
            (base + r.at) >>> 0,
          ]),
        )
      : list32(t.runs.map((r) => base + r.at));
    const pcm = t === this.sounds && this.snd?.kind === "pcm";
    return box(
      "stbl",
      full("stsd", 0, u32(1), entry),
      full("stts", 0, u32(1), u32(t.n), u32(step)),
      ...more,
      full("stsc", 0, u32(runs.length / 3), list32(runs)),
      pcm
        ? full("stsz", 0, u32(2 * this.snd!.channels), u32(t.n))
        : full("stsz", 0, u32(0), u32(t.sizes.length), list32(t.sizes)),
      full(wide ? "co64" : "stco", 0, u32(t.runs.length), spots),
    );
  }
  private trak(
    id: number,
    o: {
      type: "vide" | "soun";
      name: string;
      when: number;
      scale: number;
      long: number;
      movieLong: number;
      size: [number, number];
      head: Uint8Array;
      table: Uint8Array;
    },
  ) {
    const mov = this.kind === "mov";
    const handler = (kind: string, type: string, name: string) =>
      full(
        "hdlr",
        0,
        mov ? kind : u32(0),
        type,
        zeros(12),
        mov ? [name.length] : [],
        name,
        mov ? [] : [0],
      );
    return box(
      "trak",
      full(
        "tkhd",
        7,
        u32(o.when),
        u32(o.when),
        u32(id),
        u32(0),
        u32(o.movieLong),
        zeros(8),
        u16(0),
        u16(0),
        u16(o.type === "soun" ? 0x100 : 0),
        u16(0),
        SQUARE,
        u32(o.size[0] * 65536),
        u32(o.size[1] * 65536),
      ),
      box(
        "mdia",
        full(
          "mdhd",
          0,
          u32(o.when),
          u32(o.when),
          u32(o.scale),
          u32(o.long),
          u16(0x15c7),
          u16(0),
        ),
        handler("mhlr", o.type, o.name),
        box(
          "minf",
          o.head,
          ...(mov ? [handler("dhlr", "url ", "DataHandler")] : []),
          box("dinf", full("dref", 0, u32(1), full("url ", 1))),
          o.table,
        ),
      ),
    );
  }
  private moov(base: number, made: number) {
    const { w, h, rate, setup } = this.pic;
    const mov = this.kind === "mov";
    const [scale, step] = rate;
    const long = this.pictures.n * step;
    const when = since1904(made);
    const by = "StormSync Newsroom";
    const entry = box(
      "avc1",
      zeros(6),
      u16(1),
      zeros(16),
      u16(w),
      u16(h),
      u32(0x480000),
      u32(0x480000),
      u32(0),
      u16(1),
      [by.length],
      by,
      zeros(31 - by.length),
      u16(24),
      u16(0xffff),
      box("avcC", setup),
      // HD color, television range: said in the file as well as in the pictures.
      mov
        ? box("colr", "nclc", u16(1), u16(1), u16(1))
        : box("colr", "nclx", u16(1), u16(1), u16(1), [0]),
      box("pasp", u32(1), u32(1)),
    );
    const traks = [
      this.trak(1, {
        type: "vide",
        name: "VideoHandler",
        when,
        scale,
        long,
        movieLong: long,
        size: [w, h],
        head: full("vmhd", 1, zeros(8)),
        table: this.stbl(this.pictures, entry, step, base, [
          full("stss", 0, u32(this.keys.length), list32(this.keys)),
        ]),
      }),
    ];
    const s = this.snd;
    if (s && this.sounds.n) {
      const aac = s.kind === "aac";
      const n = this.sounds.n * (aac ? 1024 : 1);
      const tag = (id: number, body: Uint8Array) =>
        flat([[id, 0x80, 0x80, 0x80, body.length], body]);
      const head = flat([
        zeros(6),
        u16(1),
        zeros(8),
        u16(s.channels),
        u16(16),
        u32(0),
        u16(s.hz),
        u16(0),
      ]);
      const asc = s.setup ?? zeros(0);
      const sample = aac
        ? box(
            "mp4a",
            head,
            full(
              "esds",
              0,
              tag(
                3,
                flat([
                  u16(2),
                  [0],
                  tag(
                    4,
                    flat([
                      [0x40, 0x15, 0, 0, 0],
                      u32(256000),
                      u32(192000),
                      tag(5, asc),
                    ]),
                  ),
                  tag(6, Uint8Array.of(2)),
                ]),
              ),
            ),
          )
        : box("sowt", head);
      traks.push(
        this.trak(2, {
          type: "soun",
          name: "SoundHandler",
          when,
          scale: s.hz,
          long: n,
          movieLong: Math.round((n / s.hz) * scale),
          size: [0, 0],
          head: full("smhd", 0, zeros(4)),
          table: this.stbl(this.sounds, sample, aac ? 1024 : 1, base),
        }),
      );
    }
    return box(
      "moov",
      full(
        "mvhd",
        0,
        u32(when),
        u32(when),
        u32(scale),
        u32(long),
        u32(0x10000),
        u16(0x100),
        zeros(10),
        SQUARE,
        zeros(24),
        u32(traks.length + 1),
      ),
      ...traks,
    );
  }
  finish(made = Date.now()) {
    const ftyp =
      this.kind === "mov"
        ? box("ftyp", "qt  ", u32(0x200), "qt  ")
        : box("ftyp", "isom", u32(0x200), "isomiso2avc1mp41");
    const big = this.at + 16 > 0xffffffff;
    const head = big
      ? flat([
          u32(1),
          "mdat",
          u32(Math.floor((this.at + 16) / 2 ** 32)),
          u32((this.at + 16) >>> 0),
        ])
      : flat([u32(this.at + 8), "mdat"]);
    const base = ftyp.length + this.moov(0, made).length + head.length;
    return new Blob(
      [ftyp, this.moov(base, made), head, ...this.stored, ...this.fresh],
      {
        type: this.kind === "mov" ? "video/quicktime" : "video/mp4",
      },
    );
  }
}
