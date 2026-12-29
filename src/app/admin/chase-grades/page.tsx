import type { Metadata } from "next";
import {
  Area,
  Banner,
  Bars,
  Card,
  Keys,
  Meter,
  Note,
  Page,
  Split,
  Stack,
  Tile,
  Tiles,
  TONE,
} from "@/components/admin/Dash";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { getColors } from "@/lib/colors/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { chaseDay, type ChaseDay } from "@/lib/chase/engine";
import { loadGrades, loadSeasonNote } from "@/lib/chase/gradeRun";
import {
  OUTCOMES,
  letter as letterOf,
  letterColor,
  summarize,
  type DayGrade,
} from "@/lib/chase/grading";
import { CAT_NAMES } from "@/lib/chase/score";
import { gradeNow, regrade, reviewDay, reviewSeason } from "./actions";
import {
  Calibration,
  Columns,
  DayMap,
  HailScatter,
  LetterChip,
  Meters,
  OutcomeDot,
  Pill,
  Ring,
  SeasonGrid,
  Within,
} from "./charts";
import { TargetLog } from "./TargetLog";
import s from "./Grades.module.css";

export const metadata: Metadata = {
  title: "Outlook accuracy · Admin · StormSync Media",
};
export const dynamic = "force-dynamic";
const now = () => Date.now();
const ago = (iso: string) => {
  const m = Math.max(0, Math.round((now() - Date.parse(iso)) / 60000));
  return m < 60
    ? `${m} min ago`
    : m < 2880
      ? `${Math.round(m / 60)} h ago`
      : `${Math.round(m / 1440)} days ago`;
};
const pc = (x: number | null) => (x == null ? "n/a" : `${x}%`);
const tone = (g: number | null) =>
  g == null ? TONE.info : g >= 72 ? TONE.good : g >= 56 ? TONE.warn : TONE.bad;
const dateLabel = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
const RANGES = [
  ["30", "Last 30 days"],
  ["90", "Last 90 days"],
  ["all", "Whole season"],
] as const;

/**
 * How the Storm Chasing Outlook did (A4). Every chase day's two targets are graded against
 * the Local Storm Reports of that day, the way a chaser would judge them: was there something
 * to see near the target, was it the country's best, did it come when we said, and was the
 * bust call honest. Written daily by /api/cron/chase-grade; read here, never on a public page.
 */
export default async function ChaseGradesPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string; day?: string; note?: string }>;
}) {
  await requireAdmin("chase-grades");
  const q = await searchParams;
  const range = RANGES.some(([k]) => k === q.range) ? q.range! : "all";
  const [all, season] = await Promise.all([
    loadGrades().catch(() => [] as DayGrade[]),
    loadSeasonNote().catch(() => null),
  ]);
  const today = chaseDay();
  const cut =
    range === "all"
      ? ""
      : new Date(Date.parse(`${today}T12:00:00Z`) - Number(range) * 86400_000)
          .toISOString()
          .slice(0, 10);
  const days = all.filter((d) => d.day >= cut);
  const S = summarize(days);
  const sel = all.find((d) => d.day === q.day) ?? null;
  const back = `?range=${range}${sel ? `&day=${sel.day}` : ""}`;
  const href = (day: string) => `?range=${range}&day=${day}#day`;
  const year = Number(today.slice(0, 4));
  const grid = new Map(
    all.map((d) => [
      d.day,
      { letter: d.letter, grade: d.grade, quiet: d.nation.quiet, tag: d.tag },
    ]),
  );
  const last = all[all.length - 1];
  const note = (q.note ?? "").slice(0, 200);

  // Every look the scanner took at the day (ZW5). Only here: the public outlook has none of it.
  const logDay = /^\d{4}-\d{2}-\d{2}$/.test(q.day ?? "") ? q.day! : today;
  const [row, colors] = await Promise.all([
    supabaseAdmin()
      .from("chase_days")
      .select("data")
      .eq("day", logDay)
      .maybeSingle(),
    getColors(),
  ]);
  const looks = row.data?.data as ChaseDay | undefined;
  const log = looks ? (
    <section aria-label={`Target log for ${dateLabel(logDay)}`}>
      <p className="mono text-xs">
        {logDay === today ? "Today" : dateLabel(logDay)}
      </p>
      <TargetLog day={looks} colors={colors} />
    </section>
  ) : null;

  const hidden = <input type="hidden" name="back" value={back} />;
  const act = (
    action: (fd: FormData) => Promise<void>,
    label: string,
    extra?: React.ReactNode,
  ) => (
    <form action={action}>
      {hidden}
      {extra}
      <button className={s.act} type="submit">
        {label}
      </button>
    </form>
  );

  if (!all.length)
    return (
      <Page
        title="Outlook accuracy"
        lead="How the Storm Chasing Outlook's targets did against what was reported."
      >
        {note && <p className={s.flash}>{note}</p>}
        <Banner
          color={TONE.info}
          title="Nothing graded yet"
          detail="A day is graded once its 24 hours of storm reports are in."
        />
        {act(gradeNow, "Grade the days now")}
        {log}
      </Page>
    );

  // 7-day rolling average of the day grades, for the trend.
  const trend = days.map((_, i) => {
    const w = days.slice(Math.max(0, i - 6), i + 1);
    return Math.round(w.reduce((a, d) => a + d.grade, 0) / w.length);
  });
  const t1 = S.outcomes.t1;
  const t2 = S.outcomes.t2;
  const n1 = t1.reduce((a, o) => a + o.n, 0) || 1;
  const n2 = t2.reduce((a, o) => a + o.n, 0) || 1;
  const sevDist = S.dist.reduce((a, d) => a + d.sev, 0);
  const near50 = S.dist.slice(0, 3).reduce((a, d) => a + d.sev, 0);

  return (
    <Page
      title="Outlook accuracy"
      lead="Each chase day's two targets, graded against the storm reports of that day, the way a chaser would judge them."
    >
      {note && <p className={s.flash}>{note}</p>}
      <Banner
        color={tone(S.overall)}
        title={`Overall ${S.letter}${S.overall == null ? "" : ` (${Math.round(S.overall)} of 100)`} across ${S.days} days`}
        detail={`Target 1 had severe weather within 50 mi on ${pc(S.hit.t1[1])} of days · ${S.torCaught} of ${S.torDays} tornado days caught${last ? ` · latest day graded ${dateLabel(last.day)}` : ""}`}
      />
      <div className={s.bar}>
        {RANGES.map(([k, label]) => (
          <Pill key={k} href={`?range=${k}`} on={range === k}>
            {label}
          </Pill>
        ))}
        {act(gradeNow, "Grade new days")}
        {act(reviewSeason, "Ask Gemini for a season report")}
      </div>

      {sel && (
        <section id="day">
          <Card
            title={`${dateLabel(sel.day)} · ${sel.tag}`}
            meta={`${sel.final ? "settled" : "reports still settling"}${sel.backfill ? " · targets rebuilt from archives" : ""}`}
          >
            <div className={s.hero}>
              <Ring value={sel.grade} letter={sel.letter} caption="Day grade" />
              <div className={s.subjects}>
                <p>{sel.verdict}</p>
                {sel.parts.map((p) => (
                  <div key={p.id} className={s.subj}>
                    <span>{p.label}</span>
                    <b>{p.score == null ? "n/a" : Math.round(p.score)}</b>
                    <Meter
                      f={(p.score ?? 0) / 100}
                      color={
                        p.score == null
                          ? TONE.info
                          : letterColor(letterOf(p.score))
                      }
                    />
                    <small>{p.note}</small>
                  </div>
                ))}
              </div>
            </div>
            <DayMap g={sel} />
            <Keys
              items={[
                { label: "Target + 50 mi", color: "#e8bb4d" },
                { label: "Country's biggest clusters", color: "#f8fafc" },
                { label: "Tornado reports", color: "#ef4444" },
                { label: "Large hail", color: "#e8bb4d" },
                { label: "Strong wind", color: "#c084fc" },
              ]}
            />
            <div className={s.targets}>
              {sel.targets.map((t) => (
                <div key={t.rank} className={s.tcard}>
                  <h3>
                    <OutcomeDot o={t.outcome} />
                    Target {t.rank}: {t.place.replace(/^near /, "")}
                  </h3>
                  <small>
                    Score {t.score} · SPC {CAT_NAMES[t.spcCat]} ({t.spcTorn}%
                    tornado) · {t.mode} · bust said {t.bustPct}%{" "}
                    {t.bust ? "(it busted)" : "(it did not)"}
                  </small>
                  <Within t={t} />
                  <small>
                    {t.nearest
                      ? `Nearest severe report: ${t.nearest.type.toLowerCase()} at ${t.nearest.where}, ${t.nearest.mi} mi away.`
                      : "No severe report anywhere in the country."}{" "}
                    {t.nationalRank != null
                      ? `Ranked #${t.nationalRank} of the day's severe clusters.`
                      : ""}{" "}
                    {t.toBestMi != null
                      ? `${t.toBestMi} mi from the biggest cluster.`
                      : ""}
                  </small>
                  {t.evidence && (
                    <small>
                      {t.seen ??
                        "No warnings, radar rotation or surveyed tornadoes within 50 miles."}
                      {t.evidence.sources.length < 3
                        ? ` (Not read this time: ${["warnings", "radar", "surveys"].filter((x) => !t.evidence!.sources.includes(x)).join(", ")}.)`
                        : ""}
                    </small>
                  )}
                </div>
              ))}
            </div>
            <Note>
              Country that day: {sel.nation.tor} tornado, {sel.nation.hail} hail
              and {sel.nation.wind} wind reports ({sel.nation.severe} severe).{" "}
              {sel.nation.hotspots[0]
                ? `Biggest cluster: ${sel.nation.hotspots[0].place || "unnamed"} (${
                    [
                      sel.nation.hotspots[0].tor
                        ? `${sel.nation.hotspots[0].tor} tornado reports`
                        : "",
                      sel.nation.hotspots[0].maxHail
                        ? `hail to ${sel.nation.hotspots[0].maxHail}"`
                        : "",
                      sel.nation.hotspots[0].maxWind
                        ? `gusts to ${sel.nation.hotspots[0].maxWind} mph`
                        : "",
                    ]
                      .filter(Boolean)
                      .join(", ") ||
                    `${sel.nation.hotspots[0].severe} severe reports`
                  }).`
                : ""}
            </Note>
            {sel.debrief ? (
              <div className={s.read}>
                <h3>Gemini&apos;s note</h3>
                <p>{sel.debrief.text}</p>
                <span className={s.by}>
                  {sel.debrief.by} · {ago(sel.debrief.at)}, from the numbers
                  above
                </span>
              </div>
            ) : null}
            <div className={s.bar}>
              {act(
                reviewDay,
                sel.debrief
                  ? "Ask Gemini again"
                  : "Ask Gemini to review this day",
                <input type="hidden" name="day" value={sel.day} />,
              )}
              {act(
                regrade,
                "Grade this day again",
                <input type="hidden" name="day" value={sel.day} />,
              )}
              <Pill href={`?range=${range}`} on={false}>
                Close
              </Pill>
            </div>
          </Card>
        </section>
      )}

      {log}

      <Card
        title="Chaser's report card"
        meta={`${S.days} days · ${S.quietDays} quiet${S.rebuilt ? ` · ${S.rebuilt} rebuilt from archives` : ""}`}
      >
        <div className={s.hero}>
          <Ring value={S.overall} letter={S.letter} caption="Overall" />
          <div className={s.subjects}>
            {S.card.map((c) => (
              <div key={c.id} className={s.subj}>
                <span>{c.label}</span>
                <span>
                  {c.score == null ? (
                    "n/a"
                  ) : (
                    <>
                      <b>{Math.round(c.score)}%</b>{" "}
                      <LetterChip letter={letterOf(c.score)} />
                    </>
                  )}
                </span>
                <Meter
                  f={(c.score ?? 0) / 100}
                  color={
                    c.score == null ? TONE.info : letterColor(letterOf(c.score))
                  }
                />
                <small>{c.note}</small>
              </div>
            ))}
          </div>
        </div>
        <Keys
          items={S.letters.map((l) => ({
            label: `${l.l}: ${l.n} days`,
            color: letterColor(l.l),
          }))}
        />
      </Card>

      <Card
        title="Gemini's season report"
        meta={
          season
            ? `${season.by} · ${ago(season.at)} · ${season.days} days`
            : "none yet"
        }
      >
        {season ? (
          <div className={s.read}>
            <p className={s.head}>{season.headline}</p>
            <h3>Does well</h3>
            <ul>
              {season.strengths.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
            <h3>Falls short</h3>
            <ul>
              {season.weaknesses.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
            <h3>Change this</h3>
            <ul>
              {season.advice.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
            <span className={s.by}>
              Written from this page&apos;s own numbers; it is asked not to
              invent any.
            </span>
          </div>
        ) : (
          <Note>
            No report yet. It is written weekly after the daily grading, or
            press &ldquo;Ask Gemini for a season report&rdquo; above.
          </Note>
        )}
      </Card>

      <Tiles>
        <Tile
          hero
          label="Severe within 50 mi"
          value={pc(S.hit.t1[1])}
          sub={`target 1 · target 2 ${pc(S.hit.t2[1])}`}
          color={tone(S.hit.t1[1])}
        />
        <Tile
          label="Tornado days caught"
          value={`${S.torCaught}/${S.torDays}`}
          sub="a tornado within 100 mi"
          color={TONE.pink}
        />
        <Tile
          label="Score vs outcome"
          value={S.scoreCorr == null ? "n/a" : S.scoreCorr.toFixed(2)}
          sub="rank correlation, 1 is perfect"
          color={TONE.violet}
        />
        <Tile
          label="Best streak"
          value={S.streak.best}
          sub={`B or better · now ${S.streak.current}`}
          color={TONE.info}
        />
      </Tiles>

      <Card title="The season, day by day" meta="tap a day to open it">
        <SeasonGrid year={year} days={grid} selected={sel?.day} href={href} />
        <Keys
          items={[
            ...["A", "B", "C", "D", "F"].map((l) => ({
              label: l,
              color: letterColor(l),
            })),
            { label: "Faded: a quiet day nationally", color: "#475569" },
          ]}
        />
      </Card>

      <Card title="Grade trend" meta="7-day average">
        <Area
          values={trend}
          from={days[0]?.day ?? ""}
          to={days[days.length - 1]?.day ?? ""}
          label="Seven-day average day grade"
          color={TONE.info}
        />
        <Columns
          h={96}
          max={100}
          cols={S.months.map((m) => ({
            label: [
              "Jan",
              "Feb",
              "Mar",
              "Apr",
              "May",
              "Jun",
              "Jul",
              "Aug",
              "Sep",
              "Oct",
              "Nov",
              "Dec",
            ][m.m],
            sub: `${m.n} d`,
            bars: [{ v: m.grade, color: tone(m.grade) }],
          }))}
        />
      </Card>

      <Card
        title="Was there severe weather at the targets?"
        meta="share of days, by distance"
      >
        <Columns
          max={100}
          fmt={(v) => `${v}%`}
          cols={[25, 50, 100].map((r, i) => ({
            label: `Within ${r} mi`,
            bars: [
              {
                v: S.hit.t1[i],
                color: TONE.warn,
                title: `Target 1, ${r} mi: ${pc(S.hit.t1[i])}`,
              },
              {
                v: S.hit.t2[i],
                color: TONE.info,
                title: `Target 2, ${r} mi: ${pc(S.hit.t2[i])}`,
              },
            ],
          }))}
        />
        <Keys
          items={[
            { label: "Target 1", color: TONE.warn },
            { label: "Target 2", color: TONE.info },
          ]}
        />
        <Note>
          Severe means a tornado, hail of 1 inch or more, or wind of 58 mph or
          more (or wind damage), as reported to the NWS within the radius during
          the SPC day (12Z to 12Z).
        </Note>
      </Card>

      <Card title="What was within 50 miles" meta="best thing reported">
        <Split>
          <div>
            <p className="mono text-xs">Target 1</p>
            <Stack
              parts={t1.map((o) => ({
                value: o.n,
                color: o.color,
                label: o.label,
              }))}
            />
            <Note>
              {t1
                .filter((o) => o.id !== "none" && o.id !== "sub")
                .reduce((a, o) => a + o.n, 0)}{" "}
              of {n1} had severe weather.
            </Note>
          </div>
          <div>
            <p className="mono text-xs">Target 2</p>
            <Stack
              parts={t2.map((o) => ({
                value: o.n,
                color: o.color,
                label: o.label,
              }))}
            />
            <Note>
              {t2
                .filter((o) => o.id !== "none" && o.id !== "sub")
                .reduce((a, o) => a + o.n, 0)}{" "}
              of {n2} had severe weather.
            </Note>
          </div>
        </Split>
        <Keys
          items={OUTCOMES.map((o) => ({ label: o.label, color: o.color }))}
        />
        <Bars
          rows={OUTCOMES.map((o, i) => ({
            label: o.label,
            value: t1[i].n + t2[i].n,
            text: `${t1[i].n} + ${t2[i].n}`,
            color: o.color,
          }))}
        />
      </Card>

      <Card
        title="Does a higher chase score mean a better chase?"
        meta="target 1, by score"
      >
        <Columns
          max={100}
          fmt={(v) => `${v}%`}
          cols={S.score.map((b) => ({
            label: `${b.lo}–${b.hi}`,
            sub: `${b.n} d`,
            bars: [
              {
                v: b.hit,
                color: TONE.warn,
                title: `Severe within 50 mi: ${pc(b.hit)}`,
              },
              {
                v: b.tor,
                color: "#ef4444",
                title: `Tornado within 50 mi: ${pc(b.tor)}`,
              },
            ],
          }))}
        />
        <Keys
          items={[
            { label: "Severe within 50 mi", color: TONE.warn },
            { label: "Tornado within 50 mi", color: "#ef4444" },
          ]}
        />
        <Note>
          Rank correlation between the score and what happened:{" "}
          {S.scoreCorr ?? "n/a"} (0 is no better than guessing, 1 is perfect).
        </Note>
        <Meters
          rows={S.separation.map((x) => ({
            label: `${x.name}`,
            right: pc(x.hit),
            f: (x.hit ?? 0) / 100,
            color: x.name.startsWith("Chase")
              ? TONE.good
              : x.name.startsWith("Maybe")
                ? TONE.warn
                : TONE.bad,
            note: `${x.n} days had severe weather within 50 mi of target 1 that often. The whole country averaged ${x.nation ?? 0} report points on those days; around target 1, ${x.local ?? 0}.`,
          }))}
        />
      </Card>

      <Card title="Is the bust call honest?" meta="said vs happened">
        <Split>
          <Calibration
            xLabel="Bust chance we said"
            yLabel="Busted"
            points={S.bust.map((b) => ({ x: b.said, y: b.bust, n: b.n }))}
          />
          <Bars
            rows={S.bust.map((b) => ({
              label: `Said ${b.lo}–${b.hi}% · ${b.n}`,
              value: b.bust ?? 0,
              text: `busted ${pc(b.bust)}`,
              color: TONE.violet,
            }))}
          />
        </Split>
        <Note>
          Bust here means no severe report within 50 miles of the target. On the
          dashed line is honest; above it, the day busted more often than we
          said. Brier score {S.bustBrier ?? "n/a"} against {S.bustBase ?? "n/a"}{" "}
          for always saying the average (lower is better).
        </Note>
      </Card>

      <Card title="How far off were we?" meta="nearest report to the target">
        <Columns
          cols={S.dist.map((d) => ({
            label: `${d.label} mi`,
            bars: [
              {
                v: d.sev,
                color: TONE.warn,
                title: `Nearest severe report ${d.label} mi: ${d.sev}`,
              },
              {
                v: d.tor,
                color: "#ef4444",
                title: `Nearest tornado ${d.label} mi: ${d.tor}`,
              },
            ],
          }))}
        />
        <Keys
          items={[
            { label: "Nearest severe report", color: TONE.warn },
            { label: "Nearest tornado", color: "#ef4444" },
          ]}
        />
        <Note>
          {sevDist
            ? `${Math.round((near50 / sevDist) * 100)}% of targets had a severe report within 50 miles.`
            : "No severe reports yet."}
        </Note>
      </Card>

      <Card
        title="Did it happen when we said?"
        meta="severe reports vs the peak hour"
      >
        <Columns
          mark={[4, 5, 6, 7, 8, 9, 10]}
          cols={S.tHist.map((t) => ({
            label: t.h === 0 ? "peak" : `${t.h > 0 ? "+" : ""}${t.h}`,
            bars: [
              {
                v: t.n,
                color: TONE.info,
                title: `${t.h} h from the peak: ${t.n} reports`,
              },
            ],
          }))}
        />
        <Note>
          Shaded: 2 hours before to 4 hours after the peak hour we named.{" "}
          {S.tMedian == null
            ? ""
            : `The typical severe report came ${Math.abs(S.tMedian)} h ${S.tMedian < 0 ? "before" : "after"} it.`}
        </Note>
      </Card>

      <Card title="Hail size" meta="named vs reported within 50 mi">
        <HailScatter points={S.hail} />
        <Note>
          {S.hail.length
            ? `${S.hailOk} of ${S.hail.length} targets (${Math.round((S.hailOk / S.hail.length) * 100)}%) were within ¾ inch (the shaded band).`
            : "No days with hail yet."}
        </Note>
      </Card>

      <Card title="Against the rest of the country" meta="target 1">
        <Bars
          rows={S.rankBins.map((b, i) => ({
            label:
              b.label === "#1"
                ? "The country's best cluster"
                : b.label === "Nothing"
                  ? "No severe weather there"
                  : `Ranked ${b.label}`,
            value: b.n,
            text: `${b.n} days`,
            color: i === 0 ? TONE.good : i === 4 ? TONE.bad : TONE.info,
          }))}
        />
        <Note>
          Rank among the day&apos;s separate severe-weather clusters (at least
          150 mi apart). The country had {S.nation.tor.toLocaleString("en-US")}{" "}
          tornado reports and {S.nation.severe.toLocaleString("en-US")} severe
          reports over these days.
        </Note>
      </Card>

      <Card title="Where it works" meta="severe within 50 mi, by region">
        <Meters
          rows={S.regions.map((r) => ({
            label: r.label,
            right: pc(r.hit),
            f: (r.hit ?? 0) / 100,
            color:
              (r.hit ?? 0) >= 55
                ? TONE.good
                : (r.hit ?? 0) >= 40
                  ? TONE.warn
                  : TONE.bad,
            note: `${r.n} targets · ${pc(r.tor)} had a tornado within 50 mi`,
          }))}
        />
      </Card>

      <Card title="Storm type we named" meta="both targets">
        <Meters
          rows={S.modes.map((m) => ({
            label: m.mode,
            right: pc(m.hit),
            f: (m.hit ?? 0) / 100,
            color: TONE.violet,
            note: `${m.n} targets · severe within 50 mi ${pc(m.hit)} · the type matched the reports ${pc(m.right)}`,
          }))}
        />
      </Card>

      <Card title="By SPC category" meta="the day's risk at the target">
        <Meters
          rows={S.spc.map((c) => ({
            label: `SPC ${c.label}`,
            right: pc(c.hit),
            f: (c.hit ?? 0) / 100,
            color: TONE.info,
            note: `${c.n} targets · tornado chance said ${pc(c.torSaid)}, a tornado within 25 mi on ${pc(c.torDid)}`,
          }))}
        />
        <Note>
          Tornado within 25 miles is SPC&apos;s own definition of its tornado
          percent.
        </Note>
      </Card>

      <Split>
        <Card title="Best days">
          <div className={s.list}>
            {S.best.map((d) => (
              <a key={d.day} href={href(d.day)} className={s.li}>
                <LetterChip letter={d.letter} />
                <span>{dateLabel(d.day)}</span>
                <span className={s.when}>{d.grade}</span>
                <small>{d.tag}</small>
              </a>
            ))}
          </div>
        </Card>
        <Card title="Worst days">
          <div className={s.list}>
            {S.worst.map((d) => (
              <a key={d.day} href={href(d.day)} className={s.li}>
                <LetterChip letter={d.letter} />
                <span>{dateLabel(d.day)}</span>
                <span className={s.when}>{d.grade}</span>
                <small>{d.tag}</small>
              </a>
            ))}
          </div>
        </Card>
      </Split>

      <Card
        title="Recent days"
        meta={`${Math.min(25, days.length)} of ${days.length}`}
      >
        <div className={s.list}>
          {[...days]
            .reverse()
            .slice(0, 25)
            .map((d) => (
              <a key={d.day} href={href(d.day)} className={s.li}>
                <LetterChip letter={d.letter} />
                <span>
                  {dateLabel(d.day)} · {d.tag}
                </span>
                <span className={s.dots}>
                  {d.targets.map((t) => (
                    <OutcomeDot key={t.rank} o={t.outcome} />
                  ))}
                </span>
                <small>{d.verdict}</small>
              </a>
            ))}
        </div>
      </Card>

      <Note>
        How it is graded: a day is judged on five things: <b>on the money</b>{" "}
        (the best of the two targets had a tornado, big hail or wind, or any
        severe report within 50 mi, or on a quiet day, the outlook did not
        oversell it; 35%), <b>found the country&apos;s best</b> (how close the
        better target got to the day&apos;s biggest cluster; 25%), <b>timing</b>{" "}
        (reports inside the window around the peak hour; 15%), <b>bust call</b>{" "}
        (Brier score of the bust % against whether it busted; 15%) and{" "}
        <b>right order</b> (target 1 had more than target 2; 10%). A quiet day
        is fewer than 10 severe reports and no tornado in the whole country.
        Reports are IEM Local Storm Reports for 12Z to 12Z; a grade made before
        the reports settle is redone automatically. Days rebuilt from archives
        are graded the same way. Data: Iowa Environmental Mesonet.
      </Note>
    </Page>
  );
}
