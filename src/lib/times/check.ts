/**
 * The SSWX Times (W3-11), the pure part: every number the AI writes must be one of the facts'
 * numbers, so a story can never invent a total, a speed or a count.
 */
export const numbersIn = (text: string) =>
  (text.match(/\d[\d,]*(?:\.\d+)?/g) ?? [])
    .map((n) => Number(n.replace(/,/g, "")))
    .filter((n) => Number.isFinite(n));

/** True when every number in `text` appears among the facts (years and small counting words aside). */
export function onlyFactNumbers(text: string, facts: number[]) {
  const ok = new Set<number>();
  for (const f of facts) {
    ok.add(f);
    ok.add(Math.abs(f));
    ok.add(Math.abs(Math.round(f)));
    ok.add(Math.round(f));
    ok.add(+f.toFixed(1));
    ok.add(+f.toFixed(2));
  }
  return numbersIn(text).every(
    (n) => ok.has(n) || n <= 3 || (n >= 1900 && n <= 2100),
  );
}

export type Story = { kicker: string; title: string; body: string };
export type Edition = {
  day: string;
  no: number;
  headline: string;
  deck: string;
  stories: Story[];
  box: { label: string; value: string; where?: string }[];
  image: { ts: string; caption: string };
  by: "ai" | "desk";
  built: string;
  /** The inside pages' facts (fix list 13); older editions gain them on their next read. */
  x?: Sections;
};

/** Facts for the inside sections of the paper, all straight from the data. */
export type Sections = {
  reports: { torn: number; hail: number; wind: number } | null;
  states: [string, number][];
  hail: { in: number; where: string } | null;
  gust: { mph: number; where: string } | null;
  warn: { TO: number; SV: number; FF: number } | null;
  hot: { v: number; where: string }[];
  cold: { v: number; where: string }[];
  records: { label: string; value: string; where: string }[];
  recordCount: number;
  risk: string | null;
  /** Report spots for the bulletin's map: [lon, lat, kind 0 tornado 1 wind 2 hail, minutes after 12Z]. */
  pts?: [number, number, number, number][];
};

export const SECTION_KINDS = [
  "storms",
  "warnings",
  "extremes",
  "records",
  "outlook",
  "radar",
] as const;
export type SectionKind = (typeof SECTION_KINDS)[number];

export function cleanEdition(
  text: string,
  facts: number[],
): Pick<Edition, "headline" | "deck" | "stories"> | null {
  try {
    const j = JSON.parse(text.replace(/^```(?:json)?|```$/g, "").trim()) as {
      headline?: unknown;
      deck?: unknown;
      stories?: { kicker?: unknown; title?: unknown; body?: unknown }[];
    };
    const str = (v: unknown, n: number) =>
      typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "";
    const headline = str(j.headline, 90);
    const deck = str(j.deck, 220);
    const stories = (Array.isArray(j.stories) ? j.stories : [])
      .slice(0, 3)
      .map((s) => ({
        kicker: str(s.kicker, 30),
        title: str(s.title, 80),
        body: str(s.body, 700),
      }))
      .filter((s) => s.title && s.body);
    if (!headline || stories.length < 3) return null;
    const all = [
      headline,
      deck,
      ...stories.flatMap((s) => [s.kicker, s.title, s.body]),
    ].join(" ");
    // No dashes between words in what people read.
    if (/[A-Za-z]\s?[-–—]\s?[A-Za-z]/.test(all)) return null;
    return onlyFactNumbers(all, facts) ? { headline, deck, stories } : null;
  } catch {
    return null;
  }
}
