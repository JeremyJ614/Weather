"use client";

import {
  memo,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  Copy,
  ExternalLink,
  Plus,
  Redo2,
  Settings2,
  Trash2,
  Undo2,
} from "lucide-react";
import { savePage, type Draft } from "@/app/admin/pages/actions";
import { ICON_NAMES } from "@/components/NavIcon";
import { BlockView } from "@/features/pages/Blocks";
import look from "@/features/pages/Blocks.module.css";
import {
  KINDS,
  MAX_BLOCKS,
  SPEC,
  blank,
  clean,
  filled,
  newId,
  slugOf,
  type Block,
  type Kind,
} from "@/lib/pages/blocks";
import { useImmersive } from "@/lib/immersive";
import { EVERY_PAGE } from "@/lib/nav/extras";
import { Sheet } from "../Sheet";
import { Fields, IconBox, Label, Line, type Kit } from "./Fields";
import { Sketch } from "./Sketch";
import s from "./Builder.module.css";

const ICONS = new Set(ICON_NAMES);
/** What a block will look like once it is saved, from what has been typed so far. */
const asSaved = (b: Block) =>
  clean([b], { pic: () => true, icon: (n) => ICONS.has(n) })[0];
const clock = () => Date.now();
const wide = () => matchMedia("(min-width: 1000px)").matches;

type Kept = { at: number; page: Draft };
const KEY = (id: string) => `sswx-page-${id}`;
function kept(id: string, savedAt: string | null, first: Draft): Kept | null {
  try {
    const k = JSON.parse(localStorage.getItem(KEY(id)) ?? "null") as Kept;
    return k?.page?.blocks &&
      k.at > (savedAt ? Date.parse(savedAt) : 0) &&
      JSON.stringify(k.page) !== JSON.stringify(first)
      ? k
      : null;
  } catch {
    return null;
  }
}
const keep = (id: string, page: Draft | null) => {
  try {
    if (page)
      localStorage.setItem(KEY(id), JSON.stringify({ at: clock(), page }));
    else localStorage.removeItem(KEY(id));
  } catch {}
};

/** One block on the page. The whole of it is the button that opens its fields. */
const Slot = memo(function Slot({
  b,
  first,
  on,
  full,
  onPick,
  onAdd,
}: {
  b: Block;
  first: boolean;
  on: boolean;
  full: boolean;
  onPick: (id: string) => void;
  onAdd: (after: string) => void;
}) {
  const shown = useMemo(() => asSaved(b), [b]);
  const { name } = SPEC[b.t];
  return (
    <div className={s.slot} id={`b-${b.id}`} data-on={on || undefined}>
      {filled(shown) ? (
        <div className={look.block} data-t={b.t} inert>
          <BlockView b={shown} first={first} />
        </div>
      ) : (
        <div className={s.empty}>
          <Sketch t={b.t} />
          <b>{name}</b>
          <span>
            Tap to fill it in. Visitors don&apos;t see it while empty.
          </span>
        </div>
      )}
      <button
        type="button"
        className={s.hit}
        aria-pressed={on}
        aria-label={`Edit: ${name}`}
        onClick={() => onPick(b.id)}
      />
      {!full && (
        <button
          type="button"
          className={s.plus}
          aria-label="Add a block here"
          onClick={() => onAdd(b.id)}
        >
          <Plus aria-hidden />
        </button>
      )}
    </div>
  );
});

/**
 * The page builder (upgrade 11.2, zzw7b:5): the page itself, drawn as visitors will see it. Tap a
 * block and its fields come up beside it; every letter shows on the page at once. Changes can be
 * undone, and what isn't saved yet is kept on this phone.
 */
export function Builder({
  id,
  first,
  savedAt,
}: {
  id: string;
  first: Draft;
  savedAt: string | null;
}) {
  const [page, setPage] = useState(first);
  const [saved, setSaved] = useState(savedAt ? first : null);
  const [found, setFound] = useState(() => kept(id, savedAt, first));
  const [past, setPast] = useState<Draft[]>([]);
  const [ahead, setAhead] = useState<Draft[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  /** The block a new one goes after ("" = at the top), while the choice of blocks is open. */
  const [adding, setAdding] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ bad: boolean; text: string } | null>(null);
  const [ownSlug, setOwnSlug] = useState(
    Boolean(savedAt) || first.slug !== slugOf(first.title),
  );
  const last = useRef({ key: "", at: 0 });
  const tops = useRef<Map<string, number> | null>(null);
  const list = useId();
  // The site's header and menus step aside: the whole screen is the page.
  useImmersive(true);
  const kit = useMemo<Kit>(() => ({ id, list }), [id, list]);
  const dirty = JSON.stringify(page) !== JSON.stringify(saved);

  /** Changes the page. Letters typed into the same field are one step back, not one each. */
  const change = (next: Draft, key = "") => {
    const t = clock();
    const same = key && key === last.current.key && t - last.current.at < 1500;
    last.current = { key, at: t };
    if (!same) setPast((p) => [...p.slice(-60), page]);
    setAhead([]);
    setNote(null);
    setPage(next);
  };
  const step = (from: Draft[], put: typeof setPast, to: typeof setPast) => {
    const go = from.at(-1);
    if (!go) return;
    last.current = { key: "", at: 0 };
    put(from.slice(0, -1));
    to((a) => [...a, page]);
    setPage(go);
    if (sel && sel !== "page" && !go.blocks.some((b) => b.id === sel))
      setSel(null);
  };

  useEffect(() => {
    if (!dirty) return;
    const t = setTimeout(() => keep(id, page), 500);
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", ask);
    return () => {
      clearTimeout(t);
      removeEventListener("beforeunload", ask);
    };
  }, [dirty, id, page]);

  // The block being edited stays in sight above (or beside) its fields.
  useEffect(() => {
    if (!sel || sel === "page") return;
    // A frame later: under "less motion" the room made for the panel arrives with the next one.
    const f = requestAnimationFrame(() =>
      document.getElementById(`b-${sel}`)?.scrollIntoView({
        block: wide() ? "nearest" : "start",
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
      }),
    );
    return () => cancelAnimationFrame(f);
  }, [sel]);

  // Blocks that changed places glide to the new one.
  const order = page.blocks.map((b) => b.id).join();
  useLayoutEffect(() => {
    const was = tops.current;
    tops.current = null;
    if (!was || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    for (const [k, top] of was) {
      const el = document.getElementById(`b-${k}`);
      const by = el ? top - el.getBoundingClientRect().top : 0;
      if (Math.abs(by) > 1)
        el!.animate([{ transform: `translateY(${by}px)` }, {}], {
          duration: 320,
          easing: "cubic-bezier(.2,.8,.2,1)",
        });
    }
  }, [order]);

  const at = page.blocks.findIndex((b) => b.id === sel);
  const block = page.blocks[at];
  const blocks = (next: Block[]) => change({ ...page, blocks: next });
  const move = (by: number) => {
    tops.current = new Map(
      page.blocks.map((b) => [
        b.id,
        document.getElementById(`b-${b.id}`)!.getBoundingClientRect().top,
      ]),
    );
    const next = [...page.blocks];
    [next[at], next[at + by]] = [next[at + by], next[at]];
    blocks(next);
  };
  const insert = (b: Block, after: string) => {
    const next = [...page.blocks];
    next.splice(next.findIndex((x) => x.id === after) + 1, 0, b);
    blocks(next);
    setSel(b.id);
  };
  const pick = useCallback((k: string) => {
    setSel(k);
    setNote(null);
  }, []);
  const addAfter = useCallback((k: string) => setAdding(k), []);

  const save = async (live: boolean) => {
    setBusy(true);
    setNote(null);
    try {
      const r = await savePage(id, { ...page, live });
      if (r.page) {
        // Saved blocks are the cleaned ones; keep what is being typed if it says the same.
        setPage(r.page);
        setSaved(r.page);
        setOwnSlug(true);
        keep(id, null);
        setNote({
          bad: false,
          text: live
            ? page.live
              ? "Saved. Visitors see it now."
              : "It's live."
            : page.live
              ? "Taken offline. It's a draft again."
              : "Draft saved.",
        });
        history.replaceState(null, "", `/admin/pages/${id}`);
      } else setNote({ bad: true, text: r.error! });
    } catch {
      setNote({
        bad: true,
        text: "It couldn't be saved. Your changes are still on this phone.",
      });
    }
    setBusy(false);
  };

  const settings = (
    <>
      <Label name="Name" htmlFor="p-title">
        <Line
          id="p-title"
          value={page.title}
          max={80}
          on={(title) =>
            change(
              {
                ...page,
                title,
                slug: ownSlug ? page.slug : slugOf(title),
              },
              "title",
            )
          }
        />
      </Label>
      <Label
        name="Address"
        htmlFor="p-slug"
        hint={
          page.live
            ? "Links people already have stop working if you change it."
            : "Small letters, numbers and dashes."
        }
      >
        <div className={s.slug}>
          <span>/p/</span>
          <Line
            id="p-slug"
            value={page.slug}
            max={48}
            on={(v) => {
              setOwnSlug(true);
              change(
                {
                  ...page,
                  slug: v.toLowerCase().replace(/[^a-z0-9-]+/g, "-"),
                },
                "slug",
              );
            }}
          />
        </div>
      </Label>
      <Label
        name="In a sentence"
        htmlFor="p-blurb"
        hint="Shown in search results and when the link is shared."
      >
        <textarea
          id="p-blurb"
          value={page.blurb}
          maxLength={160}
          rows={2}
          onChange={(e) => change({ ...page, blurb: e.target.value }, "blurb")}
        />
      </Label>
      <Label
        name="In the menu"
        hint='Once it is live it sits under "More From StormSync" in the main menu.'
      >
        <div className={s.pick} role="group" aria-label="In the menu">
          {[false, true].map((v) => (
            <button
              key={String(v)}
              type="button"
              aria-pressed={page.menu === v}
              onClick={() => change({ ...page, menu: v })}
            >
              {v ? "Show it" : "Link only"}
            </button>
          ))}
        </div>
      </Label>
      {page.menu && (
        <Label name="Icon">
          <IconBox
            value={page.icon}
            on={(icon) => change({ ...page, icon: icon as string })}
          />
        </Label>
      )}
      {page.live && saved?.live && (
        <button
          type="button"
          className={s.quiet}
          disabled={busy}
          onClick={() => void save(false)}
        >
          Take it offline
        </button>
      )}
    </>
  );

  return (
    <div className={s.room} data-builder="" data-panel={sel ? "" : undefined}>
      <datalist id={list}>
        {EVERY_PAGE.filter((p) => p.slug && !p.adminOnly).map((p) => (
          <option key={p.slug} value={`/${p.slug}`}>
            {p.label}
          </option>
        ))}
      </datalist>
      {found && (
        <div className={s.found} role="status">
          <span>
            You left with changes that weren&apos;t saved, from{" "}
            {new Date(found.at).toLocaleString("en-US", {
              month: "short",
              day: "numeric",
              hour: "numeric",
              minute: "2-digit",
            })}
            .
          </span>
          <button
            type="button"
            onClick={() => {
              change(found.page);
              setFound(null);
            }}
          >
            Bring them back
          </button>
          <button
            type="button"
            onClick={() => {
              keep(id, null);
              setFound(null);
            }}
          >
            Drop them
          </button>
        </div>
      )}
      <div className={`${look.page} ${s.page}`}>
        {page.blocks.length === 0 && (
          <p className={s.none}>An empty page. Add its first block below.</p>
        )}
        {page.blocks.map((b, i) => (
          <Slot
            key={b.id}
            b={b}
            first={i === 0}
            on={b.id === sel}
            full={page.blocks.length >= MAX_BLOCKS}
            onPick={pick}
            onAdd={addAfter}
          />
        ))}
      </div>

      {sel && (
        <section
          className={s.panel}
          aria-label={block ? SPEC[block.t].name : "Page settings"}
        >
          <header>
            <h2>{block ? SPEC[block.t].name : "This page"}</h2>
            {block && (
              <>
                <button
                  type="button"
                  aria-label="Move up"
                  disabled={at === 0}
                  onClick={() => move(-1)}
                >
                  <ArrowUp aria-hidden />
                </button>
                <button
                  type="button"
                  aria-label="Move down"
                  disabled={at === page.blocks.length - 1}
                  onClick={() => move(1)}
                >
                  <ArrowDown aria-hidden />
                </button>
                <button
                  type="button"
                  aria-label="Copy this block"
                  disabled={page.blocks.length >= MAX_BLOCKS}
                  onClick={() =>
                    insert({ ...structuredClone(block), id: newId() }, block.id)
                  }
                >
                  <Copy aria-hidden />
                </button>
                <button
                  type="button"
                  aria-label="Delete this block"
                  onClick={() => {
                    blocks(page.blocks.filter((b) => b.id !== sel));
                    setSel(null);
                    setNote({
                      bad: false,
                      text: "Block deleted. The arrow brings it back.",
                    });
                  }}
                >
                  <Trash2 aria-hidden />
                </button>
              </>
            )}
            <button
              type="button"
              className={s.done}
              onClick={() => setSel(null)}
            >
              <Check aria-hidden /> Done
            </button>
          </header>
          <div key={sel}>
            {block ? (
              <Fields
                of={SPEC[block.t].fields}
                value={block}
                on={(k, v) =>
                  change(
                    {
                      ...page,
                      blocks: page.blocks.map((b) =>
                        b.id === sel ? { ...b, [k]: v } : b,
                      ),
                    },
                    `${sel}.${k}`,
                  )
                }
                kit={kit}
              />
            ) : (
              settings
            )}
          </div>
        </section>
      )}

      <div className={s.bar}>
        {note && (
          <p role="status" data-bad={note.bad || undefined}>
            {note.text}
            {!note.bad && page.live && !dirty && (
              <a href={`/p/${page.slug}`} target="_blank" rel="noreferrer">
                See it <ExternalLink aria-hidden />
              </a>
            )}
          </p>
        )}
        <div>
          <Link href="/admin/pages" aria-label="All pages">
            <ArrowLeft aria-hidden />
          </Link>
          <button
            type="button"
            aria-label="Undo"
            disabled={!past.length}
            onClick={() => step(past, setPast, setAhead)}
          >
            <Undo2 aria-hidden />
          </button>
          <button
            type="button"
            aria-label="Redo"
            disabled={!ahead.length}
            onClick={() => step(ahead, setAhead, setPast)}
          >
            <Redo2 aria-hidden />
          </button>
          <button
            type="button"
            aria-label="Page settings"
            onClick={() => pick("page")}
          >
            <Settings2 aria-hidden />
          </button>
          <button
            type="button"
            aria-label="Add a block"
            disabled={page.blocks.length >= MAX_BLOCKS}
            onClick={() => setAdding(page.blocks.at(-1)?.id ?? "")}
          >
            <Plus aria-hidden />
          </button>
          {!page.live && (
            <button
              type="button"
              className={s.word}
              disabled={busy || !dirty}
              onClick={() => void save(false)}
            >
              Save
            </button>
          )}
          <button
            type="button"
            className={s.go}
            disabled={busy || (page.live && !dirty)}
            onClick={() => void save(true)}
          >
            {busy ? "…" : page.live ? "Save" : "Publish"}
          </button>
        </div>
      </div>

      {adding !== null && (
        <Sheet title="Add a block" onClose={() => setAdding(null)}>
          <ul className={s.kinds}>
            {KINDS.map((t: Kind) => (
              <li key={t}>
                <button
                  type="button"
                  onClick={() => {
                    insert(blank(t), adding);
                    setAdding(null);
                  }}
                >
                  <Sketch t={t} />
                  <b>{SPEC[t].name}</b>
                  <small>{SPEC[t].say}</small>
                </button>
              </li>
            ))}
          </ul>
        </Sheet>
      )}
    </div>
  );
}
