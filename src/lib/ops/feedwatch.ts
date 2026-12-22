/**
 * Feed watch rules (A1, 2026-12-08). Pure, so they are tested alone; the cron route
 * (/api/cron/feed-watch) runs the checks, stores this state and sends the emails.
 *
 * The owner hears about a radar or model feed that stays down, not about one dropped request:
 * a feed must fail three checks in a row (about 15 to 30 minutes), is then reported once, is
 * reported again only after six hours of staying down, and a "back up" note follows when it
 * recovers. Two days of history are kept for the admin chart.
 */
export type Check = {
  id: string;
  label: string;
  ok: boolean;
  ms: number;
  detail: string;
  /** Checks that serve the same picture: while one of them answers, viewers lose nothing. */
  group?: string;
};

export type Health = {
  at: string;
  checks: Check[];
  /** Consecutive failures by check id. */
  fails: Record<string, number>;
  /** When each down feed was last reported to the owner. */
  alerted: Record<string, string>;
  /** Ids that were failing, at each check. */
  history: { at: string; bad: string[] }[];
};

/**
 * Is a failing check covered by a healthy source that shows the same thing? The site switches to
 * it by itself, so the owner isn't alerted: System health still lists the source as down (W3).
 */
export const covered = (c: Check, all: Check[]) =>
  !c.ok && !!c.group && all.some((o) => o.ok && o.group === c.group);

export const FAILS_BEFORE_ALERT = 3;
export const REALERT_MS = 6 * 3600_000;
export const KEEP_HISTORY = 300;

export const EMPTY: Health = {
  at: "",
  checks: [],
  fails: {},
  alerted: {},
  history: [],
};

export function advance(
  prev: Health | null,
  checks: Check[],
  now: Date,
): { next: Health; alertNow: Check[]; recovered: Check[] } {
  const p = prev ?? EMPTY;
  const fails: Record<string, number> = {};
  const alerted = { ...p.alerted };
  const alertNow: Check[] = [];
  const recovered: Check[] = [];
  for (const c of checks) {
    fails[c.id] = c.ok ? 0 : (p.fails[c.id] ?? 0) + 1;
    const last = alerted[c.id] ? Date.parse(alerted[c.id]) : null;
    if (!c.ok && fails[c.id] >= FAILS_BEFORE_ALERT && !covered(c, checks)) {
      if (last === null || now.getTime() - last >= REALERT_MS) {
        alertNow.push(c);
        alerted[c.id] = now.toISOString();
      }
    }
    if (c.ok && last !== null) {
      recovered.push(c);
      delete alerted[c.id];
    }
  }
  const bad = checks.filter((c) => !c.ok).map((c) => c.id);
  return {
    next: {
      at: now.toISOString(),
      checks,
      fails,
      alerted,
      history: [...p.history, { at: now.toISOString(), bad }].slice(
        -KEEP_HISTORY,
      ),
    },
    alertNow,
    recovered,
  };
}

/** Is a cached verdict recent enough to answer with, rather than checking again? */
export const fresh = (h: Health | null, now: number, ms = 4 * 60_000) =>
  !!h?.at && now - Date.parse(h.at) < ms;
