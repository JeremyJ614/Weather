/**
 * How long a warning counter video runs (Jay's Social Corner): the owner picks a speed, either
 * seconds of video per day of warnings or "the whole window in N seconds". The Social Corner asks
 * this before the page is open (to make a clip exactly that long) and the screen asks it to pace
 * itself, so both read the options the same way and never disagree.
 */
export const WARN_INTRO = 1.2;
export const WARN_HOLD = 4.3;
/** The shortest and longest stretch the warnings play over, in seconds. */
const RUN_MIN = 8;
const RUN_MAX = 75;
const DAY = 86_400_000;
/** The longest window a counter covers. */
export const WARN_MAX_DAYS = 730;

type Opt = Record<string, string | number | boolean | undefined>;

/** Seconds of video per day of warnings, for the named speeds. */
const PER_DAY: Record<string, number> = {
  crawl: 6,
  slow: 3,
  normal: 1.5,
  fast: 0.75,
  rapid: 0.35,
};

export const WARN_DEFAULT_SPEED = "slow";

/** The speeds offered in the options: [value, label]. */
export const WARN_SPEEDS: [string, string][] = [
  ["crawl", "Very slow (6 seconds per day)"],
  ["slow", "Slow (3 seconds per day)"],
  ["normal", "Medium (1.5 seconds per day)"],
  ["fast", "Fast (0.75 seconds per day)"],
  ["rapid", "Very fast (0.35 seconds per day)"],
  ["fit20", "The whole window in 20 seconds"],
  ["fit30", "The whole window in 30 seconds"],
  ["fit45", "The whole window in 45 seconds"],
  ["fit60", "The whole window in 60 seconds"],
];

/** The days choices: the last few days, or as far back as two years. */
export const WARN_DAYS: [string, string][] = [
  ["1", "24 hours"],
  ["2", "2 days"],
  ["3", "3 days"],
  ["5", "5 days"],
  ["7", "7 days"],
  ["10", "10 days"],
  ["14", "14 days"],
  ["21", "3 weeks"],
  ["30", "30 days"],
  ["45", "45 days"],
  ["60", "60 days"],
  ["90", "90 days"],
  ["120", "4 months"],
  ["180", "6 months"],
  ["270", "9 months"],
  ["365", "1 year"],
  ["540", "18 months"],
  ["730", "2 years"],
];

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const day = (v: unknown) =>
  DATE.test(String(v ?? "").trim())
    ? Date.parse(`${String(v).trim()}T00:00:00Z`)
    : NaN;

/** How many days the video covers: the last N days, or from the typed day to the typed day. */
export function warnDays(opt: Opt, rawNow: number) {
  // The hour, as the screen reads it, so the two never differ by a moment.
  const now = Math.floor(rawNow / 3_600_000) * 3_600_000;
  const days = Math.min(WARN_MAX_DAYS, Math.max(1, Number(opt.days) || 7));
  const from = day(opt.from);
  if (!Number.isFinite(from)) return days;
  const to = day(opt.to);
  const end = Math.min(
    now,
    from + WARN_MAX_DAYS * DAY,
    Number.isFinite(to) ? to + DAY : from + days * DAY,
  );
  return Math.max(1 / 24, (end - from) / DAY);
}

/** Seconds the warnings play over, between the title and the last held picture. */
export function warnRun(opt: Opt, now: number) {
  const speed = String(opt.speed ?? WARN_DEFAULT_SPEED);
  const fit = /^fit(\d+)$/.exec(speed);
  const run = fit
    ? Number(fit[1])
    : warnDays(opt, now) * (PER_DAY[speed] ?? PER_DAY[WARN_DEFAULT_SPEED]);
  return Math.round(Math.min(RUN_MAX, Math.max(RUN_MIN, run)) * 2) / 2;
}

/** The whole clip: the title, the run, and the picture held at the end. */
export const warnClip = (opt: Opt, now = Date.now()) =>
  WARN_INTRO + warnRun(opt, now) + WARN_HOLD;
