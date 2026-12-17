"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { ArrowDown, ArrowUp, ExternalLink, Plus, Trash2 } from "lucide-react";
import type { SceneDef } from "@/features/tv/core";
import { STYLE_IDS, type StyleId } from "@/features/map/styles/types";
import { STYLE_META } from "@/features/map/styles/meta";
import { NavIcon } from "@/components/NavIcon";
import { FITS, type FitId } from "@/lib/tv/fits";
import {
  MAX_PAGES,
  MAX_TABS,
  SCREEN_BASE,
  tabSrc,
  toSlug,
  type ScreenPage,
  type ScreenTab,
} from "@/lib/screenPages";
import { ScreenTabs } from "@/app/screens/[slug]/ScreenTabs";
import { saveScreenPages } from "./actions";
import s from "../social/Social.module.css";
import x from "./ScreenPages.module.css";

type Registry = typeof import("@/features/tv/scenes");

const blankPage = (n: number): ScreenPage => ({
  slug: `screens-${n}`,
  title: `Screens ${n}`,
  blurb: "",
  icon: "Tv",
  menu: true,
  tabs: [],
});

/** Options a screen offers that this editor can set (the rest come from the Social Corner). */
const simpleOpts = (d?: SceneDef) =>
  (d?.opts ?? []).filter(
    (o) =>
      /^[a-z]{1,12}$/i.test(o.key) &&
      (o.type === "select" || o.type === "number" || o.type === "text"),
  );

export function ScreenPagesAdmin({
  first,
  icons,
}: {
  first: ScreenPage[];
  icons: string[];
}) {
  const [pages, setPages] = useState(first);
  const [saved, setSaved] = useState(JSON.stringify(first));
  const [cur, setCur] = useState(0);
  const [find, setFind] = useState("");
  const [note, setNote] = useState("");
  const [busy, start] = useTransition();
  const [reg, setReg] = useState<Registry | null>(null);

  // The screen catalogue (every TV page) loads right after the editor draws.
  useEffect(() => {
    let on = true;
    void import("@/features/tv/scenes").then((m) => on && setReg(m));
    return () => {
      on = false;
    };
  }, []);

  const page = pages[cur];
  const dirty = JSON.stringify(pages) !== saved;
  const slugs = pages.map((p) => p.slug);
  const clash = page && slugs.indexOf(page.slug) !== cur;

  const groups = useMemo(() => {
    const out = new Map<string, SceneDef[]>();
    for (const d of reg?.SCENES ?? []) {
      if (
        find &&
        !`${d.group} ${d.name}`.toLowerCase().includes(find.toLowerCase())
      )
        continue;
      out.set(d.group, [...(out.get(d.group) ?? []), d]);
    }
    return [...out.entries()];
  }, [reg, find]);

  const edit = (f: (p: ScreenPage) => ScreenPage) =>
    setPages((all) => all.map((p, i) => (i === cur ? f(p) : p)));
  const editTab = (n: number, f: (t: ScreenTab) => ScreenTab) =>
    edit((p) => ({ ...p, tabs: p.tabs.map((t, i) => (i === n ? f(t) : t)) }));
  const moveTab = (n: number, by: number) =>
    edit((p) => {
      const tabs = [...p.tabs];
      const to = n + by;
      if (to < 0 || to >= tabs.length) return p;
      [tabs[n], tabs[to]] = [tabs[to], tabs[n]];
      return { ...p, tabs };
    });
  const addTab = (d: SceneDef) => {
    if (!page || page.tabs.length >= MAX_TABS) return;
    edit((p) => ({
      ...p,
      tabs: [
        ...p.tabs,
        {
          label: d.name.slice(0, 40),
          scene: d.id,
          base: "",
          fit: "wide",
          opts: {},
        },
      ],
    }));
  };
  const addPage = () => {
    if (pages.length >= MAX_PAGES) return;
    let n = pages.length + 1;
    while (slugs.includes(`screens-${n}`)) n++;
    setPages((all) => [...all, blankPage(n)]);
    setCur(pages.length);
  };
  const removePage = () => {
    if (!page || !confirm(`Remove the page "${page.title}"?`)) return;
    setPages((all) => all.filter((_, i) => i !== cur));
    setCur((c) => Math.max(0, c - 1));
  };
  const save = () =>
    start(async () => {
      setNote("");
      const r = await saveScreenPages(pages);
      if (r.error || !r.pages) return setNote(r.error ?? "Try again.");
      setPages(r.pages);
      setSaved(JSON.stringify(r.pages));
      setNote("Saved. The pages and menus show it now.");
    });

  const preview = useMemo(
    () =>
      page?.tabs.map((t) => ({ label: t.label, src: tabSrc(t), fit: t.fit })) ??
      [],
    [page],
  );

  return (
    <div className={s.wrap}>
      <aside className={`panel ${s.side}`}>
        <nav className={x.list} aria-label="Screen pages">
          {pages.map((p, i) => (
            <button
              key={i}
              type="button"
              aria-pressed={i === cur}
              onClick={() => setCur(i)}
            >
              <NavIcon name={p.icon} className="size-4" />
              <span>{p.title}</span>
              <small>{p.tabs.length}</small>
            </button>
          ))}
          {!pages.length && <p className={s.hint}>No screen pages yet.</p>}
        </nav>
        <button
          type="button"
          className={x.add}
          onClick={addPage}
          disabled={pages.length >= MAX_PAGES}
        >
          <Plus aria-hidden className="size-4" /> New page
        </button>
        {page && (
          <>
            <input
              className={s.input}
              placeholder="Find a screen to add"
              value={find}
              onChange={(e) => setFind(e.target.value)}
              aria-label="Find a screen"
            />
            <div className={s.groups}>
              {!reg && <p className={s.hint}>Loading the screens…</p>}
              {groups.map(([g, list]) => (
                <div key={g}>
                  <h3>{g}</h3>
                  {list.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => addTab(d)}
                      disabled={page.tabs.length >= MAX_TABS}
                      title={`Add ${d.name} to ${page.title}`}
                    >
                      {d.name}
                      <small>Add</small>
                    </button>
                  ))}
                </div>
              ))}
            </div>
          </>
        )}
      </aside>

      <div className={s.main}>
        {page ? (
          <>
            <div className={`panel ${s.controls}`}>
              <div className={s.row}>
                <label>
                  Title
                  <input
                    className={s.input}
                    value={page.title}
                    maxLength={60}
                    onChange={(e) => {
                      const title = e.target.value;
                      edit((p) => ({
                        ...p,
                        title,
                        // A page not saved yet takes its address from its title.
                        slug: saved.includes(`"slug":"${p.slug}"`)
                          ? p.slug
                          : toSlug(title) || p.slug,
                      }));
                    }}
                  />
                </label>
                <label>
                  Address
                  <input
                    className={s.input}
                    value={page.slug}
                    maxLength={40}
                    aria-invalid={clash || undefined}
                    onChange={(e) =>
                      edit((p) => ({ ...p, slug: toSlug(e.target.value) }))
                    }
                  />
                </label>
                <label>
                  Icon
                  <select
                    className={s.input}
                    value={page.icon}
                    onChange={(e) =>
                      edit((p) => ({ ...p, icon: e.target.value }))
                    }
                  >
                    {icons.map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className={x.wide}>
                Line under the title
                <input
                  className={s.input}
                  value={page.blurb}
                  maxLength={200}
                  onChange={(e) =>
                    edit((p) => ({ ...p, blurb: e.target.value }))
                  }
                />
              </label>
              <div className={s.go}>
                <label className={s.check}>
                  <input
                    type="checkbox"
                    checked={page.menu}
                    onChange={(e) =>
                      edit((p) => ({ ...p, menu: e.target.checked }))
                    }
                  />
                  Show in the menus under Screens
                </label>
                <a
                  className={s.link}
                  href={`${SCREEN_BASE}/${page.slug}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <ExternalLink aria-hidden className="size-4" /> {SCREEN_BASE}/
                  {page.slug}
                </a>
                <button type="button" className={s.link} onClick={removePage}>
                  <Trash2 aria-hidden className="size-4" /> Remove page
                </button>
              </div>
              {clash && (
                <p className={s.note}>
                  Another page already uses this address.
                </p>
              )}
            </div>

            <div className={`panel ${s.controls}`}>
              <h2 className={x.h}>
                Subtabs{" "}
                <small>
                  {page.tabs.length} of {MAX_TABS}
                </small>
              </h2>
              {!page.tabs.length && (
                <p className={s.hint}>
                  Add screens from the list, or from Jay&apos;s Social Corner
                  with Add to a page. One screen shows without subtabs.
                </p>
              )}
              <ol className={x.tabs}>
                {page.tabs.map((t, n) => {
                  const d = reg?.SCENE_BY_ID.get(t.scene);
                  return (
                    <li key={`${n}-${t.scene}`}>
                      <div className={x.tabHead}>
                        <b>{d?.name ?? t.scene}</b>
                        <span>
                          <button
                            type="button"
                            aria-label="Move up"
                            disabled={!n}
                            onClick={() => moveTab(n, -1)}
                          >
                            <ArrowUp aria-hidden />
                          </button>
                          <button
                            type="button"
                            aria-label="Move down"
                            disabled={n === page.tabs.length - 1}
                            onClick={() => moveTab(n, 1)}
                          >
                            <ArrowDown aria-hidden />
                          </button>
                          <button
                            type="button"
                            aria-label="Remove"
                            onClick={() =>
                              edit((p) => ({
                                ...p,
                                tabs: p.tabs.filter((_, i) => i !== n),
                              }))
                            }
                          >
                            <Trash2 aria-hidden />
                          </button>
                        </span>
                      </div>
                      <div className={s.row}>
                        <label>
                          Subtab name
                          <input
                            className={s.input}
                            value={t.label}
                            maxLength={40}
                            onChange={(e) =>
                              editTab(n, (v) => ({
                                ...v,
                                label: e.target.value,
                              }))
                            }
                          />
                        </label>
                        <label>
                          Map
                          <select
                            className={s.input}
                            value={t.base}
                            onChange={(e) =>
                              editTab(n, (v) => ({
                                ...v,
                                base: e.target.value as StyleId | "",
                              }))
                            }
                          >
                            <option value="">The screen&apos;s own</option>
                            {STYLE_IDS.map((id) => (
                              <option key={id} value={id}>
                                {STYLE_META[id].label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Shape
                          <select
                            className={s.input}
                            value={t.fit}
                            onChange={(e) =>
                              editTab(n, (v) => ({
                                ...v,
                                fit: e.target.value as FitId,
                              }))
                            }
                          >
                            {FITS.map((f) => (
                              <option key={f.id} value={f.id}>
                                {f.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        {simpleOpts(d).map((o) => (
                          <label key={o.key}>
                            {o.label}
                            {o.type === "select" && o.choices ? (
                              <select
                                className={s.input}
                                value={t.opts[o.key] ?? String(o.def)}
                                onChange={(e) =>
                                  editTab(n, (v) => ({
                                    ...v,
                                    opts: {
                                      ...v.opts,
                                      [o.key]: e.target.value,
                                    },
                                  }))
                                }
                              >
                                {o.choices.map(([k, l]) => (
                                  <option key={k} value={k}>
                                    {l}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input
                                className={s.input}
                                inputMode={
                                  o.type === "number" ? "decimal" : undefined
                                }
                                value={t.opts[o.key] ?? String(o.def)}
                                maxLength={40}
                                onChange={(e) =>
                                  editTab(n, (v) => ({
                                    ...v,
                                    opts: {
                                      ...v.opts,
                                      [o.key]: e.target.value,
                                    },
                                  }))
                                }
                              />
                            )}
                          </label>
                        ))}
                      </div>
                      {Object.keys(t.opts).some(
                        (k) => !simpleOpts(d).some((o) => o.key === k),
                      ) && (
                        <p className={s.hint}>
                          Also set in the Social Corner:{" "}
                          {Object.entries(t.opts)
                            .filter(
                              ([k]) => !simpleOpts(d).some((o) => o.key === k),
                            )
                            .map(([k, v]) => `${k} ${v}`)
                            .join(", ")}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ol>
              <div className={s.go}>
                <button
                  type="button"
                  className={s.make}
                  onClick={save}
                  disabled={busy || !dirty || clash}
                >
                  {busy ? "Saving…" : dirty ? "Save pages" : "Saved"}
                </button>
              </div>
              {note && <p className={s.note}>{note}</p>}
            </div>

            {preview.length > 0 && (
              <div className={`panel ${s.controls}`}>
                <h2 className={x.h}>
                  Preview <small>as visitors see it</small>
                </h2>
                <ScreenTabs tabs={preview} />
              </div>
            )}
          </>
        ) : (
          <div className={`panel ${s.controls}`}>
            <p className={s.hint}>Make a page to start.</p>
            {dirty && (
              <button
                type="button"
                className={s.make}
                onClick={save}
                disabled={busy}
              >
                Save pages
              </button>
            )}
            {note && <p className={s.note}>{note}</p>}
          </div>
        )}
      </div>
    </div>
  );
}
