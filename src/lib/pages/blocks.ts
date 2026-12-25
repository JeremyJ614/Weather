import { safeLink, youtubeId } from "@/lib/news/doc";

/**
 * The page builder's blocks (upgrade 11.2, zzw7b:5). Each kind is described once, here: its
 * fields make the editor's form, `clean` checks what is saved against them, and `Blocks.tsx`
 * draws it. Nothing in a page can run as code.
 */
export type Pic = { src: string; alt: string };
export type Go = { label: string; href: string };
export type Kind =
  | "hero"
  | "text"
  | "cards"
  | "pic"
  | "gallery"
  | "steps"
  | "numbers"
  | "faq"
  | "quote"
  | "callout"
  | "buttons"
  | "video"
  | "line";
export type Values = Record<string, unknown>;
export type Block = { id: string; t: Kind } & Values;

export type Field = {
  k: string;
  label: string;
  hint?: string;
  /** Asked for only while another field has this value. */
  when?: [k: string, is: string];
} & (
  | { f: "line"; max: number }
  | { f: "area"; max: number }
  /** Text with **bold**, *italic*, links, headings and lists. */
  | { f: "rich"; max: number }
  | { f: "pic" | "icon" | "link" | "video" }
  | { f: "pics"; max: number }
  | { f: "links"; max: number }
  | { f: "pick"; of: [value: string, label: string][] }
  | { f: "list"; max: number; one: string; of: Field[] }
);
export type Spec = { name: string; say: string; fields: Field[] };

const title: Field = { k: "title", label: "Title", f: "line", max: 90 };
export const SPEC: Record<Kind, Spec> = {
  hero: {
    name: "Big opening",
    say: "A large title with a line of text, buttons and a picture or a storm behind it",
    fields: [
      {
        k: "look",
        label: "Behind it",
        f: "pick",
        of: [
          ["glow", "Glow"],
          ["storm", "Storm"],
          ["photo", "Your picture"],
        ],
      },
      { k: "kicker", label: "Small line above", f: "line", max: 50 },
      title,
      { k: "text", label: "Text", f: "area", max: 300 },
      { k: "pic", label: "Picture", f: "pic", when: ["look", "photo"] },
      { k: "links", label: "Buttons", f: "links", max: 2 },
    ],
  },
  text: {
    name: "Text",
    say: "Paragraphs with headings, lists, bold and links",
    fields: [
      { k: "md", label: "Text", f: "rich", max: 12000 },
      {
        k: "look",
        label: "Shown",
        f: "pick",
        of: [
          ["plain", "On the page"],
          ["panel", "In a panel"],
        ],
      },
    ],
  },
  cards: {
    name: "Cards",
    say: "A row of cards, each with an icon, a title, some text and a link",
    fields: [
      title,
      {
        k: "items",
        label: "Cards",
        f: "list",
        max: 12,
        one: "card",
        of: [
          { k: "title", label: "Title", f: "line", max: 60 },
          { k: "text", label: "Text", f: "area", max: 260 },
          { k: "icon", label: "Icon", f: "icon" },
          { k: "href", label: "Opens", f: "link" },
        ],
      },
    ],
  },
  pic: {
    name: "Picture",
    say: "One picture with a caption",
    fields: [
      { k: "pic", label: "Picture", f: "pic" },
      { k: "cap", label: "Caption", f: "line", max: 200 },
      {
        k: "look",
        label: "Size",
        f: "pick",
        of: [
          ["page", "As wide as the text"],
          ["wide", "As wide as the page"],
        ],
      },
    ],
  },
  gallery: {
    name: "Gallery",
    say: "Several pictures; tap one to see it large",
    fields: [
      title,
      { k: "pics", label: "Pictures", f: "pics", max: 16 },
      {
        k: "look",
        label: "Shown",
        f: "pick",
        of: [
          ["grid", "Side by side"],
          ["strip", "A strip to swipe"],
        ],
      },
    ],
  },
  steps: {
    name: "Steps",
    say: "Numbered steps, or a schedule, along a lit line",
    fields: [
      title,
      {
        k: "items",
        label: "Steps",
        f: "list",
        max: 14,
        one: "step",
        of: [
          {
            k: "mark",
            label: "Beside it",
            f: "line",
            max: 10,
            hint: "A time, like 6 PM. Empty: its number",
          },
          { k: "title", label: "Title", f: "line", max: 80 },
          { k: "text", label: "Text", f: "area", max: 400 },
        ],
      },
    ],
  },
  numbers: {
    name: "Numbers",
    say: "Up to six large numbers with a word under each",
    fields: [
      title,
      {
        k: "items",
        label: "Numbers",
        f: "list",
        max: 6,
        one: "number",
        of: [
          { k: "value", label: "Number", f: "line", max: 12 },
          { k: "label", label: "What it is", f: "line", max: 40 },
        ],
      },
    ],
  },
  faq: {
    name: "Questions",
    say: "Questions that open to their answer",
    fields: [
      title,
      {
        k: "items",
        label: "Questions",
        f: "list",
        max: 30,
        one: "question",
        of: [
          { k: "q", label: "Question", f: "line", max: 160 },
          { k: "a", label: "Answer", f: "rich", max: 2000 },
        ],
      },
    ],
  },
  quote: {
    name: "Quote",
    say: "Somebody's words, set large",
    fields: [
      { k: "text", label: "The words", f: "area", max: 400 },
      { k: "who", label: "Who said it", f: "line", max: 80 },
    ],
  },
  callout: {
    name: "Callout",
    say: "One thing nobody should miss",
    fields: [
      {
        k: "tone",
        label: "Kind",
        f: "pick",
        of: [
          ["note", "Note"],
          ["tip", "Tip"],
          ["warn", "Heads up"],
          ["alert", "Important"],
        ],
      },
      { k: "text", label: "Text", f: "rich", max: 1200 },
    ],
  },
  buttons: {
    name: "Buttons",
    say: "One to four buttons to other pages",
    fields: [{ k: "links", label: "Buttons", f: "links", max: 4 }],
  },
  video: {
    name: "Video",
    say: "A YouTube video that loads when it is tapped",
    fields: [
      { k: "video", label: "YouTube link", f: "video" },
      { k: "cap", label: "Caption", f: "line", max: 200 },
    ],
  },
  line: {
    name: "Divider",
    say: "A break between two parts",
    fields: [
      {
        k: "look",
        label: "Kind",
        f: "pick",
        of: [
          ["bolt", "Lightning"],
          ["line", "Line"],
          ["space", "Just space"],
        ],
      },
    ],
  },
};
export const KINDS = Object.keys(SPEC) as Kind[];
export const MAX_BLOCKS = 60;

const obj = (x: unknown): Values =>
  x && typeof x === "object" && !Array.isArray(x) ? (x as Values) : {};
const str = (x: unknown, max: number, lines = false) => {
  if (typeof x !== "string") return "";
  const t = lines ? x.replace(/\r\n?/g, "\n") : x.replace(/\s+/g, " ");
  return t.slice(0, max);
};

type Can = { pic: (src: string) => boolean; icon: (name: string) => boolean };

function cleanField(f: Field, raw: unknown, can: Can): unknown {
  const pic = (x: unknown): Pic | null => {
    const o = obj(x);
    return typeof o.src === "string" && can.pic(o.src)
      ? { src: o.src, alt: str(o.alt, 200) }
      : null;
  };
  const go = (x: unknown): Go => {
    const o = obj(x);
    return {
      label: str(o.label, 40),
      href: typeof o.href === "string" ? (safeLink(o.href) ?? "") : "",
    };
  };
  const many = (x: unknown, max: number) =>
    (Array.isArray(x) ? x : []).slice(0, max);
  switch (f.f) {
    case "line":
      return str(raw, f.max);
    case "area":
    case "rich":
      return str(raw, f.max, true);
    case "pic":
      return pic(raw);
    case "pics":
      return many(raw, f.max).flatMap((x) => pic(x) ?? []);
    case "link":
      return typeof raw === "string" ? (safeLink(raw) ?? "") : "";
    case "links":
      return many(raw, f.max).map(go);
    case "icon":
      return typeof raw === "string" && can.icon(raw) ? raw : "";
    case "video":
      return typeof raw === "string" && raw ? (youtubeId(raw) ?? "") : "";
    case "pick":
      return f.of.some(([v]) => v === raw) ? raw : f.of[0][0];
    case "list":
      return many(raw, f.max).map((x) => values(f.of, obj(x), can));
  }
}
const values = (fields: Field[], raw: Values, can: Can): Values =>
  Object.fromEntries(fields.map((f) => [f.k, cleanField(f, raw[f.k], can)]));

const ID = /^[a-z0-9]{1,16}$/;
let made = 0;
export const newId = () =>
  `${Date.now().toString(36)}${(made++ % 1296).toString(36).padStart(2, "0")}`;

/** Rebuilds a page from what was sent, keeping only the fields its blocks have, each checked. */
export function clean(raw: unknown, can: Can): Block[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  return raw.slice(0, MAX_BLOCKS).flatMap((x) => {
    const o = obj(x);
    const spec = SPEC[o.t as Kind];
    if (!spec || !Object.hasOwn(SPEC, o.t as string)) return [];
    let id = typeof o.id === "string" && ID.test(o.id) ? o.id : newId();
    while (seen.has(id)) id = newId();
    seen.add(id);
    return [{ ...values(spec.fields, o, can), id, t: o.t as Kind }];
  });
}
export const blank = (t: Kind): Block => ({
  ...values(SPEC[t].fields, {}, { pic: () => false, icon: () => false }),
  id: newId(),
  t,
});

/** Whether a visitor would see anything of it. Empty blocks stay in the editor only. */
export function filled(b: Block): boolean {
  if (b.t === "line") return true;
  const any = (v: unknown): boolean =>
    typeof v === "string"
      ? v.trim() !== ""
      : Array.isArray(v)
        ? v.some(any)
        : v && typeof v === "object"
          ? Object.values(v).some(any)
          : false;
  return SPEC[b.t].fields.some(
    (f) =>
      f.f !== "pick" &&
      (!f.when || b[f.when[0]] === f.when[1]) &&
      // A button without a place to go isn't one.
      (f.f === "links" ? links(b[f.k]).length > 0 : any(b[f.k])),
  );
}
export const links = (x: unknown): Go[] =>
  (Array.isArray(x) ? (x as Go[]) : []).filter((l) => l.label && l.href);

export const slugOf = (title: string) =>
  title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/, "");
export const SLUG = /^[a-z0-9]([a-z0-9-]{0,46}[a-z0-9])?$/;

/** The words of a page, for its description when none was written. */
export function words(blocks: Block[]): string {
  for (const b of blocks)
    for (const k of ["text", "md"]) {
      const t = b[k];
      if (typeof t === "string" && t.trim())
        return t
          .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
          .replace(/[*#>]+/g, "")
          .replace(/\s+/g, " ")
          .trim();
    }
  return "";
}

/** Ways to begin: which blocks are laid out, all of them empty. */
export const STARTS: { id: string; name: string; say: string; of: Kind[] }[] = [
  { id: "blank", name: "Empty page", say: "Add blocks as you go", of: [] },
  {
    id: "news",
    name: "Announcement",
    say: "A big opening, text and a button",
    of: ["hero", "text", "buttons"],
  },
  {
    id: "event",
    name: "Event",
    say: "When, where and what happens",
    of: ["hero", "numbers", "steps", "faq", "buttons"],
  },
  {
    id: "about",
    name: "About",
    say: "Your story, with pictures and cards",
    of: ["hero", "text", "gallery", "cards", "quote"],
  },
  {
    id: "help",
    name: "How-to",
    say: "Steps, questions and a callout",
    of: ["hero", "steps", "callout", "faq"],
  },
];
