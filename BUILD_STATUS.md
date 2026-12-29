# BUILD_STATUS

One page: where things stand and what is next. Finished work is in `docs/archive/` (`STATUS-2026.md` is the old, long version of this page). Keep this one under 60 lines: replace lines, don't add rounds.

**Objective:** StormSync Weather (weather.sswx.space): one mobile-first PWA + Android .apk for the team's weather tools. Free to run until revenue.

## Now (2026-12-29)
- **Second upgrade list** (all apps): Weather W1, W2 live; W3 (chases over several days: each route stop has its day, nights are waited out and leapt in the replay, filed under the picked date; `chases.day_from/day_to`) live. W4 (Intercept Point: one stop marked where the tornado was first seen; the survey times it, the rest of the route is retimed from it, a shaded arrow points at the tornado, kept in `payload.intercept`) live. W5 (version notes 3.3 to 3.5; `/join` shows every running offer as a ticket, takes it off the price with `dealFor`, codes on the Pay step, Back walks the steps with `useBackSteps`), W6 (edit a saved chase: `ChaseEdit.tsx`, `chaselog/edit.ts`), W7 (start and end times on the date map) and W8 (1,000 stops, draft kept on the phone) shipped together. Next: Dashboard J3, J5, then the ads and feature images, Spectra 16 to 19, then a quick check here and the free-limit check.
- **Multi App Upgrade List**, building in order without stopping. The plan, with the owner's notes and what each step means: `docs/16-UPGRADE-PLAN.md` (tick each step there). Every pick: `docs/prototypes/upgrade-2026-12/PICKS.md`.
- Done: phases 1 to 13 (all of Weather; the sweep opened 79 pages at 412, 820 and 1440 with no page errors). The bolder home (zzw11:22) is on: the owner picked it in Admin → Designs. The Newsroom and the Target log are for admins only (owner, 2026-12-26).
- After Weather: Dashboard (14 to 17), Studio (18 to 22), then stop at Spectra and wait for the owner's content.

## How to work here
- Push after every step to `claude/*`; the ship job merges it to `main` (production). Never open a PR, never wait for Vercel: start the next step.
- Checks: types, lint on what changed, the related tests, then push. GitHub CI runs everything else. The owner has asked three times for less checking time.
- Look at things on `SSWX_DEV_OPEN=1 npx next dev -p 3100` with the two public Supabase values set (members' pages open, no account needed).
- The live maps are Mapbox, local ones MapLibre: after `remove()` Mapbox has no container, canvas or handlers. Anything that cleans up after a map must not ask the map for them.
- Vercel's free processor time is the tight limit (4 h in 30 days for every app). Real reading: `npx vercel@latest billing usage`; what was cut and why: end of `docs/11-FREE-TIER-AUDIT.md`. No `maxDuration` in routes; pg_cron calls send `x-sswx-db`.
- Page weight: 170 kB a page and its own limit in `scripts/page-weights.json`; `npm run perf:save` after a build that is heavier on purpose.
- Database changes that drop or delete make the Supabase tool ask the owner: write migrations that only add or replace.
- Bugs fixed go in `docs/05-BUILDPLAN.md` §10 (next row 565); decisions in `docs/04-DECISIONS.md`; anything that could cost in `docs/11-FREE-TIER-AUDIT.md`.

## Site-wide pieces to reuse
- Loading: `Wait` (shapes) and each page's `loading.tsx` (`PageWait`). Down: `Down` (`src/features/down`). Long lists: `Rows`. Moving things: `everyFrame`/`everyMs`. Glass: `--glass`, `--frost`, `--dim`.
- Text sizes: write plain px; the build adds the 11px floor and the member's size (`scripts/css/text-size.mjs`).
- Designs the owner can switch: `src/features/designs`, Admin → Designs. Share pictures and clips: `src/features/share/cast`.
- Admin on a phone: `src/features/admin` (`Swipe` rows, `useMany` + `ManyBar` for bulk edits, `Sheet`, `useUndo`, the tabs). A form's Save floats by itself (`SaveNear`).

## Waiting on the owner
- In-site checkout and Apple Pay: Admin → Pricing → Pay inside the site (paste Stripe's publishable key, tap Turn on Apple Pay).
- GitHub token for "Server" clips needs Actions and Contents write on this repository.
- The scheduler's log grows about 5 MB a month and nothing tidies it. Paste once in Supabase → SQL editor (weather project): `select cron.schedule('cron-history-prune', '23 6 * * *', $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$);`
- `GOOGLE_POLLEN_KEY` in Vercel turns on real pollen counts and plant photos.
