"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { ArrowLeft, Play, UserRound } from "lucide-react";
import { useBadgeIcons } from "@/components/BadgeIcon";
import { Button } from "@/components/ui/Button";
import { useDesign } from "@/features/designs/Designs";
import { Globe, orderFor, tierColor } from "@/features/badges/Globe";
import {
  scenePicture,
  sceneFor,
  STOCK,
  stockPicture,
} from "@/features/badges/globe/pick";
import type { SceneId } from "@/features/badges/globe/scene";
import type { Ready } from "@/features/badges/news/types";
import { Shelf } from "@/features/badges/Shelf";
import { RARITIES, type Badge } from "@/lib/badges";
import { MAX_GOAL, RULES, ruleWords } from "@/lib/badge-rules";
import type { Colors } from "@/lib/colors/pick";
import { countRule, deleteBadge, publishBadge } from "./actions";
import s from "./Workshop.module.css";

const Reveal = dynamic(
  () => import("@/features/badges/news/Reveal").then((m) => m.Reveal),
  { ssr: false },
);
const Corner = dynamic(
  () => import("@/features/badges/news/Corner").then((m) => m.Corner),
  { ssr: false },
);
const Comb = dynamic(() =>
  import("@/features/badges/Comb").then((m) => m.Comb),
);

export type Page = { slug: string; label: string };
type Draft = {
  name: string;
  rarity: string;
  scene: SceneId;
  icon: string;
  grp: string;
  /** "" is a badge given by hand; "page" goes with `page`. */
  rule: string;
  page: string;
  goal: number;
  /** Written by hand; null follows the rule. */
  says: string | null;
};
const KEY = "sswx-badge-draft";
const SCENES = Object.keys(STOCK) as SceneId[];
const EMPTY: Draft = {
  name: "",
  rarity: "rare",
  scene: "quiz-taker",
  icon: "Award",
  grp: "General",
  rule: "trivia",
  page: "radar-model-runs",
  goal: 50,
  says: null,
};

function start(b?: Badge): Draft {
  if (b) {
    const m = b.rule_metric ?? "";
    return {
      name: b.name,
      rarity: b.rarity,
      scene: sceneFor(b),
      icon: b.icon,
      grp: b.grp,
      rule: m.startsWith("page:") ? "page" : m,
      page: m.startsWith("page:") ? m.slice(5) : EMPTY.page,
      goal: b.rule_goal ?? 1,
      says: b.description,
    };
  }
  try {
    return { ...EMPTY, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    return EMPTY;
  }
}
const keep = (d: Draft | null) => {
  try {
    if (d) localStorage.setItem(KEY, JSON.stringify(d));
    else localStorage.removeItem(KEY);
  } catch {
    /* private mode: the draft lives as long as the page */
  }
};

/**
 * The badge workshop: pick the storm, the tier and what earns it, see it exactly the way a
 * member will, and publish. A new badge that isn't published yet waits on this device.
 */
export function Workshop({
  badge,
  list,
  members,
  colors,
  pages,
  onClose,
}: {
  badge?: Badge;
  list: Badge[];
  members: number;
  colors: Colors;
  pages: Page[];
  onClose: () => void;
}) {
  const [d, setD] = useState(() => start(badge));
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [done, setDone] = useState<{ gave: number; kept: boolean } | null>(
    null,
  );
  const [play, setPlay] = useState<Ready | null>(null);
  const [there, setThere] = useState<Badge | null>(null);
  const icons = useBadgeIcons();
  const comb = useDesign("badge-wall") === "honeycomb";
  const put = (x: Partial<Draft>) => {
    const next = { ...d, ...x };
    setD(next);
    setErr("");
    setThere(null);
    if (!badge) keep(next);
  };
  const rule = RULES[d.rule];
  const metric = d.rule === "page" ? `page:${d.page}` : d.rule;
  const goal = rule?.goal ? d.goal : 1;
  const auto = metric
    ? ruleWords(metric, goal, pages.find((p) => p.slug === d.page)?.label)
    : "";
  const says = d.says ?? auto;
  const look = { ...d, auto_key: null };
  const now: Badge = {
    id: badge?.id ?? "draft",
    name: d.name.trim() || "Badge name",
    description: says,
    icon: d.icon,
    rarity: d.rarity,
    grp: d.grp,
    scene: d.scene,
  };
  const have = useCount(metric, goal);

  const finished = async () => {
    const m = await import("@/features/badges/globe/maker");
    return {
      m,
      order: orderFor({ ...look, name: now.name }, null, colors).order,
    };
  };
  const showIt = async () => {
    setBusy("Painting it…");
    const { m, order } = await finished();
    const pic = await m.globePicture(order, { draft: true }).catch(() => null);
    setBusy("");
    setPlay({
      ...now,
      auto_key: null,
      scene: d.scene,
      awarded_at: new Date().toISOString(),
      storm: null,
      held: Math.max(1, have?.have ?? 1),
      members,
      sealed: null,
      pic,
    });
  };
  const publish = async () => {
    setErr("");
    if (!d.name.trim()) return setErr("Give the badge a name first.");
    const fd = new FormData();
    for (const [k, v] of Object.entries({
      ...(badge ? { id: badge.id } : {}),
      name: d.name,
      description: says,
      rarity: d.rarity,
      scene: d.scene,
      icon: d.icon,
      grp: d.grp,
      metric,
      goal: String(goal),
    }))
      fd.set(k, v);
    if (!stockPicture(look)) {
      setBusy("Painting its finished picture…");
      const { m, order } = await finished();
      const pics = await m.finishedPictures(order).catch(() => null);
      if (pics) {
        fd.set("big", pics[0], "big.webp");
        fd.set("small", pics[1], "small.webp");
      }
    }
    setBusy(badge ? "Saving…" : "Publishing…");
    const r = await publishBadge(fd).catch(() => ({
      error: "It couldn't be saved. Check your connection and try again.",
    }));
    setBusy("");
    if ("error" in r) return setErr(r.error);
    if (!badge) keep(null);
    setDone(r);
  };

  return (
    <div
      className={s.shop}
      style={{ "--tier": tierColor(d.rarity, colors) } as React.CSSProperties}
    >
      <button type="button" className={s.back} onClick={onClose}>
        <ArrowLeft aria-hidden /> All badges
      </button>
      <div className={s.stand}>
        <span className={s.glow} aria-hidden />
        <Globe
          badge={{ ...look, name: now.name }}
          colors={colors}
          size={196}
          draft
        />
      </div>
      {done ? (
        <section className={s.done} role="status">
          <h2>{badge ? `${d.name} is saved` : `${d.name} is live`}</h2>
          <p>
            {done.gave > 0
              ? `${done.gave} ${done.gave === 1 ? "member" : "members"} just earned it and will see it the next time they open the app.`
              : metric
                ? "Members get it the moment they reach the goal."
                : "Give it to someone from their page in Members."}
            {!done.kept &&
              " Its finished picture couldn't be stored, so each phone paints its own."}
          </p>
          <div className={s.row}>
            {!metric && (
              <Link href="/admin/members" className={s.link}>
                Open Members
              </Link>
            )}
            <Button type="button" onClick={onClose}>
              Back to all badges
            </Button>
          </div>
        </section>
      ) : (
        <>
          <div className={s.row}>
            <button
              type="button"
              className={s.see}
              disabled={!!busy}
              onClick={showIt}
            >
              <Play aria-hidden /> Play the moment
            </button>
            <button
              type="button"
              className={s.see}
              aria-pressed={!!there}
              disabled={!!busy}
              onClick={() => setThere(there ? null : now)}
            >
              <UserRound aria-hidden /> On their page
            </button>
          </div>
          {there && (
            <section className={s.page} aria-label="How it looks on My Profile">
              <h3>My Profile</h3>
              {comb ? (
                <Comb
                  badges={beside(there, list)}
                  toEarn={[]}
                  fresh={[there.id]}
                  colors={colors}
                  home={null}
                  own={false}
                />
              ) : (
                <Shelf
                  badges={beside(there, list)}
                  fresh={[there.id]}
                  colors={colors}
                  home={null}
                  own={false}
                />
              )}
            </section>
          )}

          <fieldset className={s.set}>
            <legend>Name and tier</legend>
            <input
              value={d.name}
              maxLength={40}
              onChange={(e) => put({ name: e.target.value })}
              placeholder="Badge name"
              aria-label="Badge name"
              className={s.name}
            />
            <div className={s.tiers} role="radiogroup" aria-label="Tier">
              {RARITIES.map((r) => (
                <button
                  key={r}
                  type="button"
                  role="radio"
                  aria-checked={d.rarity === r}
                  style={
                    { "--tier": tierColor(r, colors) } as React.CSSProperties
                  }
                  onClick={() => put({ rarity: r })}
                >
                  <i aria-hidden />
                  {r[0].toUpperCase() + r.slice(1)}
                </button>
              ))}
            </div>
            <p className={s.hint}>
              {d.rarity === "epic" || d.rarity === "legendary"
                ? "Arrives with lightning over the whole screen."
                : "Arrives as a small card in the corner."}
            </p>
          </fieldset>

          <fieldset className={s.set}>
            <legend>The storm inside</legend>
            <div className={s.scenes} role="radiogroup" aria-label="Storm">
              {SCENES.map((x) => (
                <button
                  key={x}
                  type="button"
                  role="radio"
                  aria-checked={d.scene === x}
                  aria-label={`The storm from ${STOCK[x][1]}`}
                  onClick={() => put({ scene: x })}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={scenePicture({ ...look, scene: x }, true)}
                    alt=""
                    width={76}
                    height={76}
                    loading="lazy"
                    decoding="async"
                  />
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset className={s.set}>
            <legend>What earns it</legend>
            <select
              value={d.rule}
              aria-label="What earns it"
              className={s.field}
              onChange={(e) =>
                put({
                  rule: e.target.value,
                  goal: RULES[e.target.value]?.goal ?? 1,
                })
              }
            >
              <option value="">Nothing: I give it to people myself</option>
              {Object.entries(RULES).map(([k, r]) => (
                <option key={k} value={k}>
                  {r.name}
                </option>
              ))}
            </select>
            {d.rule === "page" && (
              <select
                value={d.page}
                aria-label="Which page"
                className={s.field}
                onChange={(e) => put({ page: e.target.value })}
              >
                {pages.map((p) => (
                  <option key={p.slug} value={p.slug}>
                    {p.label}
                  </option>
                ))}
              </select>
            )}
            {rule?.goal && (
              <label className={s.goal}>
                How many
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={MAX_GOAL}
                  value={d.goal || ""}
                  onChange={(e) =>
                    put({
                      goal: Math.min(
                        MAX_GOAL,
                        Math.max(0, Math.floor(Number(e.target.value))),
                      ),
                    })
                  }
                  className={s.field}
                />
              </label>
            )}
            {metric && have && (
              <p className={s.hint} aria-live="polite">
                {!have.have
                  ? "Nobody has done this yet."
                  : `${have.have === have.members ? "Every member has" : `${have.have} of ${have.members} members have`} already done this${badge ? "." : ", so they get it the moment you publish."}`}
              </p>
            )}
          </fieldset>

          <fieldset className={s.set}>
            <legend>What it says</legend>
            <textarea
              value={says}
              maxLength={160}
              rows={2}
              onChange={(e) => put({ says: e.target.value })}
              aria-label="What it says"
              placeholder="How it is earned"
              className={s.field}
            />
            {auto && says !== auto && (
              <button
                type="button"
                className={s.quiet}
                onClick={() => put({ says: null })}
              >
                Write it for me
              </button>
            )}
          </fieldset>

          <details className={s.more}>
            <summary>Icon for the older plate design</summary>
            <div className={s.icons} role="radiogroup" aria-label="Icon">
              {Object.entries(icons ?? {}).map(([k, I]) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={d.icon === k}
                  aria-label={k}
                  onClick={() => put({ icon: k })}
                >
                  <I />
                </button>
              ))}
            </div>
          </details>

          {(err || busy) && (
            <p role={err ? "alert" : "status"} className={s.say}>
              {err || busy}
            </p>
          )}
          <div className={s.row}>
            <Button
              type="button"
              disabled={!!busy || (!!rule?.goal && d.goal < 1)}
              onClick={publish}
              className="flex-1"
            >
              {badge ? "Save changes" : "Publish"}
            </Button>
            <button
              type="button"
              className={s.quiet}
              disabled={!!busy}
              onClick={async () => {
                if (!badge) {
                  setD(EMPTY);
                  setThere(null);
                  return keep(null);
                }
                if (
                  !confirm(`Delete ${badge.name}? Members who have it lose it.`)
                )
                  return;
                setBusy("Deleting…");
                const r = await deleteBadge(badge.id, badge.name);
                setBusy("");
                if (r.error) setErr(r.error);
                else onClose();
              }}
            >
              {badge ? "Delete" : "Start over"}
            </button>
          </div>
        </>
      )}
      {play &&
        (play.rarity === "epic" || play.rarity === "legendary" ? (
          <Reveal
            badges={[play]}
            colors={colors}
            onShow={() => {}}
            onDone={() => setPlay(null)}
            demo
          />
        ) : (
          <Corner
            badges={[play]}
            colors={colors}
            onShow={() => {}}
            onDone={() => setPlay(null)}
          />
        ))}
    </div>
  );
}

/** The badge first, then a few others, the way a member's shelf would look. */
const beside = (b: Badge, list: Badge[]) =>
  [b, ...list.filter((x) => x.id !== b.id && x.auto_key).slice(0, 5)].map(
    (x) => ({ ...x, at: new Date().toISOString() }),
  );

/** How many members have done it already; asked once the typing stops. */
function useCount(metric: string, goal: number) {
  const [got, setGot] = useState<{
    of: string;
    have: number;
    members: number;
  } | null>(null);
  const of = `${metric} ${goal}`;
  useEffect(() => {
    if (!metric || goal < 1) return;
    let live = true;
    const t = setTimeout(async () => {
      const r = await countRule(metric, goal).catch(() => null);
      if (live && r) setGot({ of, ...r });
    }, 700);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [metric, goal, of]);
  return got?.of === of ? got : null;
}
