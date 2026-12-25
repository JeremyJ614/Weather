"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import {
  Bold,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Heading2,
  ImagePlus,
  Italic,
  Link2,
  List,
  Plus,
  Trash2,
} from "lucide-react";
import { ICON_NAMES, NavIcon } from "@/components/NavIcon";
import { sendPicture } from "@/lib/client/shrink";
import { safeLink, youtubeId } from "@/lib/news/doc";
import type { Field, Go, Pic, Values } from "@/lib/pages/blocks";
import s from "./Builder.module.css";

type Set = (v: unknown) => void;
/** Where a page's pictures go, and the pages a link can open. */
export type Kit = { id: string; list: string };

export const Label = ({
  name,
  hint,
  htmlFor,
  children,
}: {
  name: string;
  hint?: ReactNode;
  htmlFor?: string;
  children: ReactNode;
}) => (
  <div className={s.field}>
    {htmlFor ? <label htmlFor={htmlFor}>{name}</label> : <b>{name}</b>}
    {children}
    {hint && <small>{hint}</small>}
  </div>
);

export const Line = ({
  id,
  value,
  max,
  on,
  ...more
}: {
  id?: string;
  value: string;
  max: number;
  on: (v: string) => void;
  list?: string;
  placeholder?: string;
  inputMode?: "url" | "text";
  "aria-label"?: string;
}) => (
  <input
    id={id}
    type="text"
    value={value}
    maxLength={max}
    autoComplete="off"
    onChange={(e) => on(e.target.value)}
    {...more}
  />
);

/** A link: a page of the site (picked from the list) or any web address. */
function LinkBox({
  id,
  value,
  on,
  kit,
  label,
}: {
  id?: string;
  value: string;
  on: Set;
  kit: Kit;
  label?: string;
}) {
  const bad = value.trim() !== "" && !safeLink(value);
  return (
    <>
      <Line
        id={id}
        value={value}
        max={500}
        on={on}
        list={kit.list}
        inputMode="url"
        placeholder="/radar-model-runs or https://…"
        aria-label={label}
      />
      {bad && (
        <small data-bad="">
          Start it with / for a page here, or https:// for another site.
        </small>
      )}
    </>
  );
}

/** The buttons over a long text, and the marks each one writes. */
const MARKS: [string, ReactNode, [a: string, b?: string, ask?: string]][] = [
  ["Bold", <Bold key="b" aria-hidden />, ["**", "**", "bold"]],
  ["Italic", <Italic key="i" aria-hidden />, ["*", "*", "italic"]],
  ["Heading", <Heading2 key="h" aria-hidden />, ["## "]],
  ["List", <List key="l" aria-hidden />, ["- "]],
  ["Link", <Link2 key="k" aria-hidden />, ["[", "](https://)", "words"]],
];

function RichBox({
  id,
  value,
  max,
  on,
}: {
  id: string;
  value: string;
  max: number;
  on: Set;
}) {
  const box = useRef<HTMLTextAreaElement>(null);
  /** Puts marks around the marked words, or at the start of the line. */
  const mark = (a: string, b = "", ask = "") => {
    const el = box.current!;
    const { selectionStart: i, selectionEnd: j } = el;
    const words = value.slice(i, j) || ask;
    const at = b ? i : value.lastIndexOf("\n", i - 1) + 1;
    const next = b
      ? value.slice(0, i) + a + words + b + value.slice(j)
      : value.slice(0, at) + a + value.slice(at);
    on(next.slice(0, max));
    requestAnimationFrame(() => {
      el.focus();
      // A new link's address is what comes next, so it is the part left marked.
      const [from, to] = b.startsWith("](")
        ? [i + a.length + words.length + 2, i + a.length + words.length + 10]
        : b
          ? [i + a.length, i + a.length + words.length]
          : [i + a.length, j + a.length];
      el.setSelectionRange(from, to);
    });
  };
  return (
    <>
      <div className={s.marks}>
        {MARKS.map(([name, icon, m]) => (
          <button
            key={name}
            type="button"
            aria-label={name}
            onClick={() => mark(...m)}
          >
            {icon}
          </button>
        ))}
      </div>
      <textarea
        ref={box}
        id={id}
        value={value}
        maxLength={max}
        rows={6}
        onChange={(e) => on(e.target.value)}
      />
    </>
  );
}

/** Picks pictures, makes each one small enough, and sends it. */
function useSend(kit: Kit, got: (src: string) => void) {
  const [state, setState] = useState<string>("");
  const send = async (files: FileList | null) => {
    if (!files?.length) return;
    let n = 0;
    try {
      for (const f of files) {
        n++;
        setState(
          files.length > 1 ? `Adding ${n} of ${files.length}…` : "Adding…",
        );
        got(await sendPicture(f, kit.id));
      }
      setState("");
    } catch (e) {
      setState(
        e instanceof Error && e.message
          ? e.message
          : "That picture couldn't be read.",
      );
    }
  };
  return { state, send };
}

const Pick = ({
  many,
  onPick,
  children,
}: {
  many?: boolean;
  onPick: (f: FileList | null) => void;
  children: ReactNode;
}) => (
  <label className={s.pickfile}>
    <input
      type="file"
      accept="image/*"
      multiple={many}
      onChange={(e) => {
        onPick(e.target.files);
        e.target.value = "";
      }}
    />
    <ImagePlus aria-hidden />
    {children}
  </label>
);

const ALT = "What it shows, for people who can't see it";
function PicBox({ value, on, kit }: { value: Pic | null; on: Set; kit: Kit }) {
  const { state, send } = useSend(kit, (src) =>
    on({ src, alt: value?.alt ?? "" }),
  );
  return (
    <>
      {value && (
        // eslint-disable-next-line @next/next/no-img-element -- resized WebP from our bucket
        <img className={s.thumb} src={value.src} alt="" />
      )}
      <div className={s.pair}>
        <Pick onPick={(f) => void send(f)}>
          {value ? "Change it" : "Choose a picture"}
        </Pick>
        {value && (
          <button type="button" onClick={() => on(null)}>
            <Trash2 aria-hidden /> Remove
          </button>
        )}
      </div>
      {state && <small role="status">{state}</small>}
      {value && (
        <Line
          value={value.alt}
          max={200}
          on={(alt) => on({ ...value, alt })}
          placeholder={ALT}
          aria-label={ALT}
        />
      )}
    </>
  );
}

function PicsBox({
  value,
  max,
  on,
  kit,
}: {
  value: Pic[];
  max: number;
  on: Set;
  kit: Kit;
}) {
  // Several can arrive one after another, each onto the newest list.
  const now = useRef(value);
  const put = (v: Pic[]) => {
    now.current = v;
    on(v);
  };
  const { state, send } = useSend(kit, (src) =>
    put([...now.current, { src, alt: "" }].slice(0, max)),
  );
  const [at, setAt] = useState(-1);
  const pic = value[at];
  const move = (by: number) => {
    const v = [...value];
    [v[at], v[at + by]] = [v[at + by], v[at]];
    put(v);
    setAt(at + by);
  };
  return (
    <>
      {value.length > 0 && (
        <ul className={s.pics}>
          {value.map((p, i) => (
            <li key={i}>
              <button
                type="button"
                aria-pressed={i === at}
                aria-label={`Picture ${i + 1}`}
                onClick={() => setAt(i === at ? -1 : i)}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- resized WebP from our bucket */}
                <img src={p.src} alt="" loading="lazy" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {pic && (
        <>
          <Line
            value={pic.alt}
            max={200}
            on={(alt) =>
              put(value.map((p, i) => (i === at ? { ...p, alt } : p)))
            }
            placeholder={ALT}
            aria-label={ALT}
          />
          <div className={s.pair}>
            <button type="button" disabled={at === 0} onClick={() => move(-1)}>
              <ChevronLeft aria-hidden /> Earlier
            </button>
            <button
              type="button"
              disabled={at === value.length - 1}
              onClick={() => move(1)}
            >
              Later <ChevronRight aria-hidden />
            </button>
            <button
              type="button"
              aria-label="Remove this picture"
              onClick={() => {
                put(value.filter((_, i) => i !== at));
                setAt(-1);
              }}
            >
              <Trash2 aria-hidden />
            </button>
          </div>
        </>
      )}
      {value.length < max && (
        <Pick
          many
          onPick={(f) => {
            now.current = value;
            void send(f);
          }}
        >
          Add pictures
        </Pick>
      )}
      {state && <small role="status">{state}</small>}
    </>
  );
}

export function IconBox({
  value,
  on,
  none,
}: {
  value: string;
  on: Set;
  none?: boolean;
}) {
  return (
    <div className={s.icons} role="group" aria-label="Icon">
      {none && (
        <button type="button" aria-pressed={!value} onClick={() => on("")}>
          None
        </button>
      )}
      {ICON_NAMES.map((n) => (
        <button
          key={n}
          type="button"
          aria-pressed={n === value}
          aria-label={n.replace(/([a-z])([A-Z\d])/g, "$1 $2")}
          onClick={() => on(n)}
        >
          <NavIcon name={n} />
        </button>
      ))}
    </div>
  );
}

/** Rows that open one at a time, each with its own fields. */
function Rows<T extends object>({
  value,
  max,
  one,
  empty,
  name,
  on,
  children,
}: {
  value: T[];
  max: number;
  one: string;
  empty: T;
  name: (row: T) => string;
  on: (v: T[]) => void;
  children: (row: T, set: (v: T) => void) => ReactNode;
}) {
  const [open, setOpen] = useState(-1);
  const swap = (i: number, by: number) => {
    const v = [...value];
    [v[i], v[i + by]] = [v[i + by], v[i]];
    on(v);
    setOpen(i + by);
  };
  return (
    <div className={s.rows}>
      {value.map((row, i) => (
        <div key={i} data-open={i === open || undefined}>
          <button
            type="button"
            aria-expanded={i === open}
            onClick={() => setOpen(i === open ? -1 : i)}
          >
            <i>{i + 1}</i>
            <span>{name(row) || `Empty ${one}`}</span>
            <ChevronDown aria-hidden />
          </button>
          {i === open && (
            <div>
              {children(row, (v) => on(value.map((r, j) => (j === i ? v : r))))}
              <div className={s.pair}>
                <button
                  type="button"
                  disabled={i === 0}
                  onClick={() => swap(i, -1)}
                >
                  <ChevronUp aria-hidden /> Up
                </button>
                <button
                  type="button"
                  disabled={i === value.length - 1}
                  onClick={() => swap(i, 1)}
                >
                  <ChevronDown aria-hidden /> Down
                </button>
                <button
                  type="button"
                  aria-label={`Remove this ${one}`}
                  onClick={() => {
                    on(value.filter((_, j) => j !== i));
                    setOpen(-1);
                  }}
                >
                  <Trash2 aria-hidden />
                </button>
              </div>
            </div>
          )}
        </div>
      ))}
      {value.length < max && (
        <button
          type="button"
          className={s.addrow}
          onClick={() => {
            on([...value, empty]);
            setOpen(value.length);
          }}
        >
          <Plus aria-hidden /> Add a {one}
        </button>
      )}
    </div>
  );
}

function One({
  f,
  value,
  on,
  kit,
}: {
  f: Field;
  value: unknown;
  on: Set;
  kit: Kit;
}) {
  const id = useId();
  const str = typeof value === "string" ? value : "";
  const arr = Array.isArray(value) ? value : [];
  switch (f.f) {
    case "line":
      return (
        <Label name={f.label} hint={f.hint} htmlFor={id}>
          <Line id={id} value={str} max={f.max} on={on} />
        </Label>
      );
    case "area":
      return (
        <Label name={f.label} hint={f.hint} htmlFor={id}>
          <textarea
            id={id}
            value={str}
            maxLength={f.max}
            rows={3}
            onChange={(e) => on(e.target.value)}
          />
        </Label>
      );
    case "rich":
      return (
        <Label name={f.label} hint={f.hint} htmlFor={id}>
          <RichBox id={id} value={str} max={f.max} on={on} />
        </Label>
      );
    case "link":
      return (
        <Label name={f.label} hint={f.hint} htmlFor={id}>
          <LinkBox id={id} value={str} on={on} kit={kit} />
        </Label>
      );
    case "video":
      return (
        <Label name={f.label} hint={f.hint} htmlFor={id}>
          <Line
            id={id}
            value={str}
            max={200}
            on={on}
            inputMode="url"
            placeholder="https://youtu.be/…"
          />
          {str && !youtubeId(str) && (
            <small data-bad="">That isn&apos;t a YouTube link.</small>
          )}
        </Label>
      );
    case "pick":
      return (
        <Label name={f.label}>
          <div className={s.pick} role="group" aria-label={f.label}>
            {f.of.map(([v, name]) => (
              <button
                key={v}
                type="button"
                aria-pressed={v === value}
                onClick={() => on(v)}
              >
                {name}
              </button>
            ))}
          </div>
        </Label>
      );
    case "icon":
      return (
        <Label name={f.label}>
          <IconBox value={str} on={on} none />
        </Label>
      );
    case "pic":
      return (
        <Label name={f.label}>
          <PicBox value={(value as Pic) ?? null} on={on} kit={kit} />
        </Label>
      );
    case "pics":
      return (
        <Label name={f.label}>
          <PicsBox value={arr as Pic[]} max={f.max} on={on} kit={kit} />
        </Label>
      );
    case "links":
      return (
        <Label name={f.label}>
          <Rows<Go>
            value={arr as Go[]}
            max={f.max}
            one="button"
            empty={{ label: "", href: "" }}
            name={(r) => r.label}
            on={on}
          >
            {(r, set) => (
              <>
                <Line
                  value={r.label}
                  max={40}
                  on={(label) => set({ ...r, label })}
                  placeholder="What it says"
                  aria-label="What it says"
                />
                <LinkBox
                  value={r.href}
                  on={(href) => set({ ...r, href: href as string })}
                  kit={kit}
                  label="What it opens"
                />
              </>
            )}
          </Rows>
        </Label>
      );
    case "list": {
      const words = f.of.filter((x) => x.f === "line" || x.f === "area");
      return (
        <Label name={f.label}>
          <Rows<Values>
            value={arr as Values[]}
            max={f.max}
            one={f.one}
            empty={{}}
            name={(r) =>
              words
                .map((w) => r[w.k] as string)
                .filter(Boolean)
                .slice(0, 2)
                .join(" · ")
            }
            on={on}
          >
            {(r, set) => (
              <Fields
                of={f.of}
                value={r}
                on={(k, v) => set({ ...r, [k]: v })}
                kit={kit}
              />
            )}
          </Rows>
        </Label>
      );
    }
  }
}

/** The form of one block, made from its description in `SPEC`. */
export function Fields({
  of,
  value,
  on,
  kit,
}: {
  of: Field[];
  value: Values;
  on: (k: string, v: unknown) => void;
  kit: Kit;
}) {
  return of
    .filter((f) => !f.when || value[f.when[0]] === f.when[1])
    .map((f) => (
      <One
        key={f.k}
        f={f}
        value={value[f.k]}
        on={(v) => on(f.k, v)}
        kit={kit}
      />
    ));
}
