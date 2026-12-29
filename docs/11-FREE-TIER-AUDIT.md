# Free-tier audit (Fix it List #39, step 3, 2026-11-24)

How close Weather is to the free limits of Vercel (Hobby), Supabase (Free) and GitHub (Free),
checked from live numbers, not estimates, wherever a number could be read. Vercel's limits are
for the whole Hobby account: Weather shares them with Academy, Sports, VD, Jays School,
Goathouse, lesson-generator and the rest.

## How each number was read (so a later check can repeat it)

- **Vercel**: `GET https://api.vercel.com/v2/usage?teamId=team_mYhMQhL7zzdGg6fY96EWaT7y&type=<requests|builds|cron_jobs|data_cache>&from=…&to=…`
  with the owner's account token (Account Details). Hobby can't use `/v1/usage`, billing
  charges or Observability queries (Pro only). Active CPU isn't in that API on Hobby: it comes
  from the app's own meter, `npx tsx --conditions=react-server scripts/jobs/run.ts usage` on
  Actions (dispatch `jobs.yml` with job `usage`).
- **Supabase**: the owner lost the account's email, so no dashboard, SQL or connector (the
  Supabase connector reaches only Academy and Jays-education). The database and file sizes come
  from the storage watchdog's daily snapshots (`jobs.yml` job `sizes`, read through the site's
  relay with GitHub's OIDC token).
- **GitHub**: the REST API (`gh api repos/JeremyJ614/Weather`, Actions run lists).

## Vercel (Hobby), November 1 to 24, whole account

| Limit (a month) | Used so far | Month at this pace | Share |
| --- | --- | --- | --- |
| CDN requests, 1,000,000 | 250,296 | ~305,000 | 31% |
| Function invocations, 1,000,000 | 179,883 | ~218,000 | 22% |
| Provisioned memory, 360 GB-hrs | 30.7 | ~37 | 10% |
| Fast Data Transfer, 100 GB | 2.07 GB | ~2.5 GB | 2.5% |
| Image transformations, 5,000 | 0 (library images are `unoptimized`) | 0 | 0% |
| Active CPU, 4 hours | Weather's metered routes: ~0.14 h a month | (pages not metered) | ~3.5% metered |
| Deployments, 100 a day | peak 95 on Nov 18 (Academy 79) | | **95% on the worst day** |
| Cron jobs (daily only) | 4 daily (`vercel.json`) | | fine |

Weather is about 61% of the account's function time and 21% of its bandwidth. Exceeding a
Hobby limit blocks that feature until the 30-day window passes (Vercel paused this project once
for it, 2026-11-02, before the model maps moved onto the viewer's device).

## Supabase (Free), the Weather project

| Limit | Used | Share |
| --- | --- | --- |
| Database, 500 MB | 26.2 MB (growing ~0.3 MB a day) | 5% |
| File storage, 1 GB | 10.4 MB | 1% |
| Egress, 5 GB a month | not readable without the dashboard | low: the database is 26 MB, visitors' data calls are a handful a day, and the only files served from Supabase are the owner's own news-post images |

## GitHub (Free, public repository)

- Actions minutes: free and unlimited for a public repository.
- Repository: 34 MB. The new `data` branch is replaced each day (one commit), so it never grows.
- The default branch is `ccr-f5e0b71a-4vr2wk`, not `main`: GitHub starts schedules (and manual
  runs) only from workflows on the default branch, so new workflows need a sync PR from main.

## The app's own usage meter (Weather only)

`jobs.yml` job `usage`, last 7 days: ~5,500 metered calls a month and **0.14 CPU-hours a month
(3.5% of 4)**. Almost all of it is the database scheduler calling the cron routes (engines,
surge, notify, weather news, outdoor, brief, SSWXcon); real visitors' data-route calls are a
handful a day. The meter covers the data routes and crons only, not page rendering or
`/api/me`, and Vercel doesn't report Active CPU on Hobby, so this is the part that can be
measured; with memory time at 10% of its limit, CPU has room.

## What the new features (Fix it List #39) cost

Nothing on Vercel or Supabase. The History Globe's storm archive (~1.7 MB a visit, formerly
served by Vercel) and the 7-day rain and snow maps are built on GitHub Actions, kept on the
`data` branch and read by browsers from jsDelivr (pinned to the commit), with only
`latest.json` (under 1 KB) from GitHub's raw host. The 7-day frames are colored on the
viewer's device. The `data` branch never deploys on Vercel: each of its commits carries its own
`vercel.json` with deployments off (bug 165; Vercel reads that file from the commit itself).

## Risks, worst first

1. **Deployments a day (Vercel, whole account)**: 100 a day; Nov 18 reached 95, Academy 79 of
   them (430 of the account's ~590 builds this month, from pushes to its production branch
   `claude/virtual-academy-rebuild-istti1` and `ccr-*` previews). On a day like that a Weather
   release can be refused until the next day. Fix (Academy repository): switch off preview
   builds for `ccr-*` and `claude/*` branches in its `vercel.json`, as Weather does, and push
   to its production branch in fewer, larger commits.
2. **Supabase account access**: the owner lost the login email, so Supabase's warnings (quota,
   inactivity pause) can't be read and a paused project can't be restored from the dashboard.
   The project stays active (the database scheduler runs every few minutes) and is far under
   its limits, but recovering the account through Supabase support is worth doing.
3. **Hobby is for non-commercial use** (flagged in B11): Weather takes Stripe payments.
4. **Scheduled jobs on Actions run less often than written**: 106 scheduled runs from Nov 16
   to 24 against ~260 a day configured; GitHub delays and drops frequent schedules. No cost
   risk (Actions is free here), but the engine maps refresh less often than designed.
5. **Public repositories' schedules stop after 60 days without activity**: the daily data job
   pushes every day and the owner commits often, so this shouldn't trigger.

## Fine

Requests, invocations, memory time, bandwidth and images are all under a third of their
limits for the whole account; Supabase's database is at 5% and its files at 1%; GitHub
Actions is free and unlimited for this public repository.

## Functions Storage (owner's Vercel email, 2026-12-11): what it was and what changed

Vercel keeps every retained deployment's function bundles (Functions Storage) and build output
(Deployment Storage); a Hobby team gets 10 GB of it, shared by all eight projects, and an email
arrives at 75%. Readings (usage API, Observability and billing are Pro only, so size came from the
build's own file traces, `.next/server/**/*.nft.json`):

- Every one of 124 of 286 routes packed `sharp`'s native libraries (~45 MB: libvips for glibc and
  musl plus the wasm build). Vercel serves `/_next/image` itself, so no function needs them, yet
  each function group in each retained deployment carried a copy. Fixed in `next.config.ts`
  (`outputFileTracingExcludes`) in all five repositories.
- Branch pushes also built a preview deployment of `jay/*` (the production deployment comes from
  `main` after auto-merge, so the preview was pure waste). Previews are now off in the Vercel
  project settings for all eight projects and `vercel.json` skips `jay/*` and `agent/*`; seven
  existing previews were deleted.
- Retention was already the Hobby floor (previews 1 day, production 14 days, last 3 kept).
- `scripts/bundle-budget.mjs` (CI, after the build) fails when a function bundle holds sharp, `@img`,
  swc, typescript or esbuild, grows past 30 MB, or all traced files pass 70 MB.
- The Social Corner is not part of it: its finished files live in Supabase Storage (bucket
  `social-renders`), never in a deployment. The server render's safety-net schedule moved from every
  10 minutes to hourly (a request still starts it at once), because each empty run woke a Vercel
  function; ffmpeg now encodes at the `medium` preset, and the ffmpeg install skips `apt-get update`.

### The rule from now on (owner, 2026-12-12)

Nothing we build may push GitHub, Vercel or Supabase past a free limit. Before each push, check the
step against these ceilings and say so in the status file: Vercel Hobby (10 GB deployment +
functions storage, 4 CPU-hours, 1 M invocations, 360 GB-hrs memory, 100 deployments a day, 5,000
image transformations), Supabase Free (500 MB database, 1 GB files, 5 GB egress), GitHub Free
(public repository: Actions and Pages free; keep the repository under 1 GB). A step that adds a
dependency, a bundled data file, a cron, a poll or a stored file needs a line here on what it costs.

## Season videos on SPC's tornado list (2026-12-12)
`/api/history/season?year=` reads SPC's `1950-YYYY_actual_tornadoes.csv` (about 9 MB, too big for Next's fetch cache, so one copy is kept in function memory for 6 hours and the answer is cached a week at the CDN for a finished year). The year in progress also reads one small SPC file a day (`YYMMDD_rpts_filtered_torn.csv`, about 2 KB, up to 346 per cold fill, each kept in Next's data cache a week, the last three days half an hour) and answers for an hour. No new dependency, table, cron or stored file; Vercel function time per cold fill is about 8 s.


## Super Outbreak videos (2026-12-12)

No new dependency, cron, poll or stored file. `/api/history/season` gained an optional two-date window (a finished year back to 1950, at most 8 days): it reads the same in-memory copy of SPC's database file as before and returns about 20 to 55 KB for a Super Outbreak, cached a week at the CDN. The three day risk by hazard makes four more small SPC GeoJSON requests (already cached 10 minutes by the outlook route).

## Wave Forecast 3D (2026-12-12)

No new dependency, cron, poll, stored file or server route: the video reads the same `/api/maps/waves` grid as the flat wave video and draws it with the 2D canvas (about 11,000 faces a frame at most; the render worker has no extra cost beyond the flat wave clip).

## Data audit fixes (2026-12-12)
No new dependency, cron or poll. Rebuilt data files only: `src/lib/climo/{hurricane,tornado}.json` (same size) and `src/data/tornado/` (same 12 MB, multi-state tornadoes no longer counted twice). Warning month files move from `warnings/v2/` to `warnings/v3/` in the private `history` bucket (about 1 percent more polygons, each a dot or a few points); old v2 objects are unused and can be deleted. The JTWC and NHC fetches keep their caches; a warning older than 12 hours is dropped after the read.

## Hurricane Track and Cone video (Z2 14)
One new static file, `public/maps/basin-land.json` (77 KB of simplified Natural Earth 50m land for the Atlantic and East Pacific; served from the CDN, not read by any function). One new function route, `/api/tropical/clip` (reads NHC's public a-deck and b-deck files through the existing `decks.ts`; cached 30 minutes for a live storm and a day for a finished one; no new dependency, cron or poll; the scene asks for it once and again every 30 minutes only while it is on screen). Functions Storage budget unchanged in the CI check.

## Jet Stream Ribbon and Gulf Moisture Return videos (Z2 09, 10)
No new dependency, cron, poll, stored file or server route. Both read NOAA's public GFS (half degree) or HRRR files on the device through the existing frame worker and the existing `/api/models/run` and `/api/tv/spc` routes (already cached).

## Wildfire Smoke Drift video (Z2 15)
No new dependency, cron, poll, stored file or server route. HRRR smoke is read from NOAA on the device through the frame worker; fires come from the existing cached `/api/fire/map`.

## Space Station & Satellite Passes page (Upgrade A5)

- New dependency `satellite.js` 7 (SGP4 orbits, about 60 KB, loaded only on `/satellite-passes`).
- New route `/api/sky/sats`: three small CelesTrak text files (stations, Hubble, brightest satellites), cached at the edge 6 hours with 2 days stale while revalidate, rate limited. About 4 function runs a day per region; no cron, nothing stored.
- Passes, the live globe and the sky dome are worked out in the browser. Clouds reuse the cached `/api/sky/here` route.

## Farm & Garden Weather page (Upgrade A4)

- No dependency, route, cron or stored data. The page calls Open-Meteo (one forecast with soil fields) and ACIS GridData (the season's highs and lows) straight from the browser, so the calls count against each visitor's address, not the server. Crop and planting date stay in the browser (localStorage).

## Black Ice Risk and Lake Effect Snow Bands engines (Upgrade A6)

- No dependency or new route: two more ids on `/api/engines/field` (same 5 minute edge cache and stored maps). Each run reads about 110 small HRRR byte ranges from NOAA's public AWS bucket and takes 5 to 8 seconds. Refreshed after each HRRR run from October to April by the existing GitHub Actions engines job (Weather is public, so minutes are free), otherwise only when someone opens them.

## Storm Mode Forecast engine (Upgrade A7)

- No dependency or new route: one more id on `/api/engines/field`. A run reads 39 HRRR byte ranges (three evening hours, one at a time to keep memory near 120 MB) and takes about 3 seconds; refreshed only when someone opens it, like the other evening engines.

## Hodograph Shape Classifier (Upgrade A8)

- No dependency or new route: one more id on `/api/engines/field` (19 HRRR byte ranges, about 3 seconds, only when opened); the Soundings card is worked out in the browser from the sounding already loaded.

## Data Glass base map (Upgrade A12)

- No new tiles or services: the same vector and elevation sources the other styles use (Mapbox, or OpenFreeMap and AWS Terrarium on MapLibre).

## Storm Chasing Outlook models and grading evidence (Upgrades A13 and A14)

- The daily scan asks Open-Meteo for three models at once (HRRR, RRFS and the blend) and makes one more request for the finer block (about 40 points). About 1,300 of Open-Meteo's 10,000 free daily call units, once a day; no new cron.
- Grading reads three more free sources once per graded day: IEM's warning archive, IEM's NEXRAD storm attributes for the two radars nearest each target (under 1 MB), and the NWS Damage Assessment Toolkit. Cached a day once final; nothing stored beyond the grade row.

## Social Corner start and speed (Upgrade A15)

- A queued render still waiting after a minute is sent to GitHub again, at most every 90 seconds, only while the owner has Admin, Social Corner open (it rides on the list refresh that already runs). New column `social_jobs.kicked_at`; no new cron or poll.
- `satellite.js` is pinned to 6.0.2: version 7 stalls Turbopack's production build (Vercel build hung 24 minutes, 2026-12-14).

## Free limit check (2026-12-14)

- GitHub: Weather is public (Actions minutes free), 156 MB of the 1 GB repository guide. Private repositories this month: Spectra 181 runs (about 180 minutes on the first 100), VD 26, Jay 13, Academy 1, together well under the 2,000 free minutes. Sizes: Academy 48 MB, Spectra 12 MB, Jay 9 MB, VD 1 MB.
- Vercel (Hobby): 5 deployments in the last 24 hours (limit 100 a day); the billing API reports no charges for the last 30 days. Function and CPU totals are not readable through the API on Hobby; check Usage in the Vercel dashboard for those.
- Supabase (Free, two projects, the most the free plan allows): Weather database 31 MB of 500 MB and files 16 MB of 1 GB; Jay database 30 MB and files 148 MB.


## Replay lag (Document 4 A9/A10, 2026-12-14)
- No new dependency, server call, cron or stored file. Archived radar tiles are kept on the phone by the service worker (`sswx-radar-v1`, 400 entries, a few MB) and decoded tiles in memory (96); the next scan is prefetched from IEM only while playing, one scan ahead.

## Vercel limits fix (2026-12-14, owner's 75% Runtime Cache Writes email)
Usage for the ~10 days of team data: Active CPU 2.30 of 4 h (projected over the cap), Fast Origin Transfer 2.67 of 10 GB, invocations 122k of 1M, edge requests 171k of 1M, Runtime Cache writes 75% of 200k.
- Runtime Cache writes: every `fetch` with `next.revalidate` stores its answer on each miss. Per place fetches (NWS points, Open-Meteo, air, places, water, sky grid, point alerts) now go through `placeCache` (`src/lib/net/cache.ts`): under six hours they are not stored. API routes that already set `s-maxage` (the CDN cache, which costs no writes) fetch with `no-store`. Short lived feeds (storm reports, ProbSevere, lightning, tropical satellite, IR times, warning text) are `no-store`; `stormReportsBetween` built a new URL every minute, so each call was a write.
- Active CPU: the home page rebuilt every 5 minutes (a regular visitor every 10 minutes meant a ~0.5 s rebuild each time). News posts, app updates and Weather News now refresh hourly and on change by tag (editor saves, the collector, admin), and the 10 minute notify job refreshes `news` when a scheduled post goes live (`scheduledPostsDue`). Home page ISR is now 1 h.
- Pages that stay ISR keep their fetch caches (no-store would make them dynamic, which costs more CPU).

## A11 embeds, open data and chase stats (2026-12-14)
- `/embed/history` and `/api/public/tornadoes`: no new dependency, cron or stored file. Both read the same NWS DAT query the archive already caches (finished years a week, this year an hour), answer with CDN cache headers for the same times, and sit behind the heavy rate limit (90 a minute per address). The proxy skips `/api/public/`, so no session refresh runs on them. Embed HTML is about the size of one year's tracks at one decimal (state outlines rounded to whole units).
- Chase Log Season Wrapped: reads each saved chase's payload once (five at a time, only on the signed in log, only for chases not measured before) and remembers the numbers in the browser (`sswx-chase-facts-v1`), so a returning visit costs no extra database reads. The share card is drawn in the browser; nothing is uploaded or stored.

## Power outages from the utilities (W2, 2026-12-22)
- Started on time by the site (bug 481): `/api/cron/notify`, which already runs every 10 minutes, sends one small request to GitHub on the hour and the half hour (48 a day, after its answer). No new cron or poll. `/api/outages` sends one only when a read was missed, at most every 10 minutes per server.
- New GitHub job `outages.yml`, twice an hour, about 20 seconds a run (public repository, so Actions minutes are free). Keeps one stored file, `outages.json` (about 190 kB), as the only commit of the `outages` branch, replaced each run, so the repository does not grow. The branch never deploys on Vercel (its own `vercel.json` and the main one say so).
- `/api/outages` reads that file at most once per 10 minutes per edge region (`s-maxage=600`), `no-store`, so no Runtime Cache writes. Replaces most of the ODIN reads below.
- Share pictures (W5), the previous-week players (W4) and radar failover (W3) run in the visitor's browser: no dependency, cron, poll, function call or stored file added.

## Power outages source move (N6, 2026-12-15)
- `/api/outages` fetches ODIN's county GeoJSON export from ORNL's open data portal (about 3 MB raw, about 370 kB after it is summed per county and rounded) plus the dataset's metadata, at most once per 10 minutes per edge region (`s-maxage=600`, `stale-if-error`). No new dependency, cron, poll or stored file. `no-store` on the fetch, so no Runtime Cache writes.

## Storm chasing verification video (N1, 2026-12-15)
- `/api/tv/chase?days=1` (one select of the saved chase days plus a bucket list, CDN 1 hour) and `?day=` (one row, or one archived year file read in memory for older days; public IEM storm reports and warning polygons and the NWS survey query, each cached by fetch revalidate). Final days with every source answering are kept at the CDN for good, so a day is built once. Heavy rate limit. No new dependency, table, cron, poll or stored file.

## Social Corner screens from list W3 and W4 (Session 2, 2026-12-15)
- No new dependencies, crons or stored files. New static data, bundled and never fetched at run time: `src/lib/lightning/county-grid.json` (130 KB, 3,109 counties run length coded on the lightning frame grid), `src/lib/climo/stripes.json` (35 KB), `src/lib/tropical/ace-history.json` (33 KB). Rebuild scripts are in `scripts/`.
- New routes, all read only and cached at the edge: `/api/tv/cities` (10 min, the ASOS file the extremes page already reads), `/api/tv/ace` (3 hours, NHC b-decks), `/api/tv/lightning-board` (10 min, about 21 small NOAA lightning density frames), `/api/tv/wall` (10 min, one profiles query with only labels returned), `/api/tv/wind` (15 min, the same ASOS file). They only run when a Social Corner screen is on display.
- Database: `profiles.show_on_wall boolean default false` (migration `20261215120000`), no new table, RLS unchanged.

## Weather polish list W6 (Session 2, 2026-12-15)
- No new dependencies or crons. New public read `/api/warnfx` (the `warn_fx` row in `app_config`, cached 2 minutes) and the migration `20261215130000_warn_fx.sql` (one row, RLS: public select, `can_admin('colors')` update). Layout now reads that same row once per request through the tagged cache.
- New static file `public/sky/moon-1k.webp` (82 KB, NASA LROC moon map), loaded only on Astronomy and Star Gazing and cached by the browser. The shading is computed in the browser, no server cost.
- Storm Reports now re-asks `/api/reports?hours=N` every 3 minutes while the tab is visible. The answer is CDN cached for 10 minutes (`s-maxage=600`), so a poll is almost always an edge hit and not a function run.
- List W7 live components: no new dependencies, crons, polls or stored files. Everything is browser side. The only canvas is the Winter Center snow strip (about 70 px tall, stops off screen, off on low tier). Settings choices (`sswx-fx-*`, `sswx-lines`) live in localStorage only.

## Live component switches (owner, 2026-12-15)
- `/api/warnfx` removed: the owner's switches are read once by the root layout (the same cached `app_config` row, refreshed when saved) and passed down, so no browser fetch. No new dependency, table, cron, poll or stored file.

## Social Corner video redesigns and combined warning counter (owner, 2026-12-15)
- Four redesigned videos (rows 312): no new dependency, cron, poll or stored file. `/api/tv/cities` and `/api/tv/ace` read the same sources as before; a finished ACE season is read from the bundled history, so it costs no outside fetch.
- Combined warning counter (N5, row 313): `/api/history/warnlog` takes several kinds at once (`kind=TO,SV,FF`) and filters the same filed month, so a mix makes one request per month instead of one per kind. No new dependency, cron, poll or stored file.
- Rain and Snow, Last 7 Days video (N3, row 314): reads the daily build's existing files (meta, the 28 rain or 7 snow step files) from the CDN in the viewer's browser, as the 7 day pages already do. No new dependency, cron, poll, server route or stored file; nothing runs on Vercel or Supabase.
- Sounding explainer video (N2, row 316): reads only what "Sounding: Today's Highest Risk" already reads (chase target or SPC risk, then the HRRR or balloon sounding, through the same cached feeds); it does not ask for the written forecaster's read. No new dependency, cron, poll or stored file.
- Members' page teasers (W8-3, row 319): `src/lib/nav/blurbs.json` (about 11 KB, each page's own search words) is bundled with the teaser and sitemap only. Teasers are static (revalidated daily), so guests on a members' page cost a cached page instead of a homepage render; `/version.json` no longer runs the proxy.
- Four step join flow (W9-1, row 325): Stripe.js (js.stripe.com) loads in the browser only when the payment sheet opens; no new server routes. Needs `STRIPE_PUBLISHABLE_KEY` in Vercel for the in-site sheet (falls back to Stripe's hosted page without it) and the domain registered for Apple Pay in Stripe.
- Gift a plan (W9-11, row 329): one small JSON file per gift and per paid gift checkout in the private ops bucket (`perks/gifts/`, `perks/gift-sessions/`), one Resend email per gift; no new tables, crons or polls.
- City forecast pages (W10-8, row 330): `src/lib/geo/cities.json` (55 KB) bundled; 100 pages prebuilt and the rest ISR on first visit, revalidated every 6 hours (one NWS, SPC and ACIS read per page per 6 hours at most, all cached by the existing fetch caches). The `/weather/*` function bundle includes the 12 MB tornado data, like the tornado database routes.
- Packed archive events (W4B-1, row 331): 54 `.bin` files (1.17 MB total) added beside the archive JSON in public/archive; static files, served from the CDN.
- 2026-12-15 W5-6 Winter "How We Did": no new cron (rides the hourly `verify` job). Stores `winter-verify/<date>.json` (20 to 60 KB, snow forecast days only) plus a 40 row index in the private ops bucket; at most about 3 MB a winter. One IEM LSR fetch a day. `/api/winter/verify` is CDN cached an hour.
- 2026-12-15 W5-19 Follow me: four columns on `notify_prefs`; one server action per member at most every 20 minutes while the app is open, and only for members with following on and location already allowed. No new cron (the 10 minute notify job reads the point).
- 2026-12-15 W1-4 Storm Systems Tracker: no new cron (rides the hourly `verify` job, rebuilds when over 6 hours old). Each build: one WPC text fetch and two Open-Meteo multi point requests (420 points, 6 hourly, 7 days) from the GitHub runner, about 3,400 Open-Meteo calls a day. Stores `systems/latest.json` (about 60 KB) in the private ops bucket. `/api/storm-systems` is CDN cached 30 minutes.
- W1-19 Warning Scorecard (2026-12-15): rides the hourly jobs runner, reads IEM Cow at most two years a run (once per past year, monthly for the current one); stores `cow/y<year>.json` (about 60 KB each, 19 files) and `cow/scorecard.json` in the ops bucket; the API is cached 6 hours at the edge.
- W2-15 Outbreak Size Forecast (2026-12-15): bundled `src/data/outbreak-analogs.json` (349 KB) in one function; reads SPC outlook GeoJSON on demand, cached 10 minutes at the edge. No cron.
- W2-18 Long Track Tornadoes (2026-12-15): bundled `src/data/long-tracks.json` (20 KB); one more HRRR field engine computed on demand like STP (12 fields a run hour). No cron.
- W2-19 Night Tornado Danger (2026-12-15): bundled `src/data/county-housing.json` (150 KB, 3,222 counties from Census ACS 2023 5 year B25024 and B01003 plus the 2023 Gazetteer); one more HRRR field engine computed on demand (STP fields at 6 hours). No cron.
- W2-22 Rapid Intensification (2026-12-15): reads NHC SHIPS text files on demand, cached 10 minutes at the edge. No cron, nothing stored.
- W3-2 People Under Warnings (2026-12-15): bundled `src/data/pop-grid.json` (267 KB, 2020 Census tract population centers in a 0.05 degree grid) and `src/data/us-cities.json` (95 KB, 2,361 cities of 15,000 or more) in one function; reads the NWS warnings map service on demand, cached 60 seconds at the edge; stores `people/history.json` (under 2 KB, one sample per 10 minutes, 3 hours kept) in the ops bucket. No cron.
- W3-3 Storm of the Day Card (2026-12-15): reads one SPC reports CSV a day on demand (15 minutes cached at the edge for recent days, 30 days for old ones); the radar portrait proxies one IEM archive image per card, cached a month at the edge. New table `storm_card_collection` (RLS, a few bytes a row). No cron.
- W3-6 Model Showdown (2026-12-15): one Open-Meteo call per showdown (64 points, two or three models), cached 3 hours at the edge; the hourly verify job adds one Open-Meteo call per report card town a day (25 a day) and one IEM daily summary per town a day. New table `model_scores` (RLS, about 125 rows a day, 120 days kept).
- W3-11 The SSWX Times (2026-12-15): built once a day on the first view (one AI call through the router, an SPC reports CSV, one IEM warnings GeoJSON, the ASOS currents feed, the NWS records list and the SPC day 1 outlook) and stored as `times/<day>.json` (about 4 KB a day) in the ops bucket; the lead photo is one IEM radar image a day through the cached radar proxy. No cron.
- W4-3 Polar Plunge and W4-4 Heat Dome (2026-12-15): one more step in the daily data workflow (`scripts/thermal.py`: 7 small GFS 1 degree NOMADS downloads twice a day in GitHub Actions) publishes `thermal/thermal.json` (about 440 KB) to the data branch, read from jsDelivr like the jet stream winds. No Vercel functions, no storage.
- 2026-12-15 (W4-9): data job step `scripts/hail.py` downloads 24 MRMS MESH files (about 70 KB each) per run and stores `hail/hail.json` (about 100 to 300 KB on a hail day) on the data branch, replaced daily. No new dependency.
- 2026-12-21 (W12C): data job step `scripts/lakefx_snow.py` downloads NOHRSC's 48 hour snowfall analysis (one GeoTIFF, about 650 KB) per run and stores `lakefx/snow.png` (about 8 KB) and `lakefx/snow.json` (about 1 KB) on the data branch, replaced daily. Lake Effect From Space reads them from jsDelivr; no Vercel function, cron or dependency added.
- 2026-12-15 (W4-12): data job step `scripts/earth24.py` reads about 144 GLM files (200 to 450 KB each) per run and stores `earth24/earth.json` (about 130 KB) on the data branch, replaced daily. New pip package in the data job only: h5py. The video loads NASA GIBS tiles and one Black Marble image straight from NASA (no Vercel bandwidth).
- 2026-12-15 (W4-14): `/api/tv/lakefx` (Lake Effect From Space video) makes 5 NOAA CO-OPS calls, one Open-Meteo call and one IEM call, cached 15 to 60 minutes at the CDN; only runs when the video plays. Satellite and radar tiles load from NASA and IEM directly.
- 2026-12-15 (W4-16): data job step `scripts/gefs_lows.py` range reads 651 GEFS sea level pressure messages (about 190 KB each, about 125 MB a run, from AWS) and stores `gefs/lows.json` (about 6 KB) on the data branch, replaced daily. `/api/tv/spaghetti` reads NHC's outlook and a-deck, cached 30 minutes at the CDN, only when the video plays.
- 2026-12-15 (W4-24): `/api/tv/fire-growth` reads NIFC WFIGS, three NASA FIRMS 7 day CSVs (no key, about 1 to 10 MB each) and one Open-Meteo call, cached 30 minutes at the CDN; only runs when the video plays.
- 2026-12-15 (W4-25): `/api/tv/chase-replay` reads two small Supabase rows (the founder role and one chase), cached 15 minutes at the CDN; radar tiles and pictures come from IEM.
- 2026-12-15 (Opus, W4-30): bundled data file `src/lib/climo/tornado-weeks.json` (114 KB, built once a year by `scripts/tornado_weeks.py` from the already bundled tornado database; loaded only with the Tornado Alley video's own chunk). No new dependency, cron, poll or stored file.
- 2026-12-15 (Opus, W4-26): Sounding Morph reuses the existing HRRR sounding route and its 30 minute cache; no new dependency, cron, poll, bundled data or stored file.
- 2026-12-15 (Opus, W6-5, W6-12): moving icons are inline SVG and CSS (no files, no requests). The tropics globe example loads NASA GIBS tiles straight from NASA in the browser (no Vercel function, no storage) and reuses the cached NHC outlook; admin only for now. No new dependency, cron, poll or stored file.
- 2026-12-15 (W6-16): 3D wind spiral uses the three package already in dependencies, loaded on demand in the browser only. No new dependency, route, cron or stored file.
- 2026-12-15 (W2-26): New workflow ml-train.yml (monthly plus by hand; public repository, free minutes) stores one release file, ml-model.tgz (a few MB, replaced each run). The daily data job gains one step (pip lightgbm) that adds ml/outlook.json (about 70 KB) and ml/verify.json (365 days kept, under 100 KB) to the data branch, which is replaced each day. The page reads them from jsDelivr and SPC's outlook through the existing /api/spc/outlook route (cached 10 minutes). No Vercel function, cron, Supabase table or npm dependency added.
- 2026-12-16 (fix list 8): `src/lib/warnings/ugc-centroids.json` (175 KB, 7,261 land county and zone middles from the IEM UGC file), bundled only into `/api/history/warnlog`. Zone families read the IEM VTEC CSV once per window (about 1 MB a week), edge cached 30 minutes, or 7 days once the window has ended. No new cron, poll or stored file.
- 2026-12-16 (owner: Runtime Cache writes used up): `cache-handler.cjs` + `cacheHandler` in next.config.ts keep Next's data cache in each function instance's memory (64 MB cap, tagged admin answers at most 2 minutes), so no `fetch` revalidate ever writes to Vercel's Runtime Cache again. CDN caching (s-maxage, ISR) unchanged.
- 2026-12-16 (fix list 16): `/api/tropical/models` reads NCAR RAL's open a-deck (about 15 MB) and b-deck for West Pacific, Indian Ocean and Southern Hemisphere storms, only when Model Tracks opens on one; cached at the CDN like the NHC decks. No new dependency, cron or stored file.
- 2026-12-16 (fix list 20, full audit): measured from the usage meter, 750 to 1,000 metered function calls a day (about 30,000 a month of 1 M) and 2 to 8 CPU minutes a day (about 2.5 of the 4 CPU-hours a month, shared with the other apps, so the largest line to watch); Supabase at 33 MB of 500 MB database and 18 MB of 1 GB files; repository 163 MB of 1 GB; every Actions schedule is on the public repository (free minutes); Vercel crons are daily only. Found and fixed: the usage meter left about 450 per-instance files a day in Storage (each a database row, on course for about 250 MB a year) because it folded a day only when someone opened System health; the daily storage watchdog now folds every finished day.
- 2026-12-16 (owner: Vercel email, Fluid Active CPU at 75%): Vercel usage API checked hour by hour. Runtime Cache (Data Cache) traffic is zero from 06:00 UTC on, when the in-memory cache handler went live. Weather is 80 to 99% of the team's function invocations during busy hours (2,000 to 4,000 an hour while people use it) and about 60% when idle (about 80 an hour). The four pg_cron jobs that still called the stood-down engine routes on Vercel (engine-maps, engine-surge, engine-outdoor, engine-verify; GitHub Actions runs them) are unscheduled.
- 2026-12-17 (fix list 2, #1): data job step `scripts/fall_npn.py` fetches the season's USA-NPN fall color reports (about 1.5 MB) twice a day and stores `fall/report.json` (about 100 KB) on the data branch; the Dashboard reads it from jsDelivr, so no Vercel function waits on the network.
- 2026-12-17 (fix list 2, #10): new route `/api/geo/address` (US Census address finder, no key) used only by the admin place finder when a query starts with a house number; each answer is CDN cached for a month and rate limited as heavy. City and state lookups use the existing cached `/api/geo/search`. A few calls a week at most.
- 2026-12-17 (fix list 2, #14): GitHub Actions job `chase` (jobs.yml, 20:21 UTC daily) rescans the Storm Chasing Outlook after SPC's 2000Z outlook so retargets are recorded. Runs on Actions (public repo, free); only its two database calls pass through the `/api/jobs/sb` relay on Vercel.
- 2026-12-17 (screen pages): one app_config row `screen_pages` (a few kB) read with the public key through the data cache (1 h, refreshed on save); `/screens/<name>` pages are static (ISR) and each subtab is the existing `/tv` page in a frame, so no new functions, polls or stored files.
- 2026-12-17 (roads on every map): the road network uses the vector tiles each basemap already loads (OpenFreeMap or Mapbox Streets), drawn on the device; no new requests, functions or stored files.
- 2026-12-21 W3: public/extras/spc-tracks (SPC Tornado Database 1950-2025, 4.5 MB static, CDN only; no function, cron or DB use). Rebuild yearly with scripts/build-spc-tracks.py.
- The SSWX Times bulletin (W12F, 2026-12-21): each day's stored edition JSON gains the day's storm report spots (at most 600, about 15 KB), so about 5 MB a year in the ops store. No new fetch: the SPC report CSV is already read for the edition and cached by Next.
- 2026-12-21 W13 (test players auto-play): runs inside the existing 13:20 UTC game cron (no new cron); 2 SPC GeoJSON fetches and about 11 guess rows + 33 trivia answer rows a day (well under 1 MB a year). Admin → Leaderboard switch.
- 2026-12-21 W1 (Her Daily Brief, founder-only admin page): no new dependency, cron or poll; opening the page makes one forecast fetch and 4 SPC Day 1 GeoJSON fetches (cached 15 min). The picture, GIF and video are made on the phone, never stored on the server; settings and up to 30 kept texts sit in 2 app_config rows (under 150 KB).
- 2026-12-22 Social Corner server renders: no shared run queue any more (each request gets its own GitHub runner at once). The repository is public, so Actions minutes are free; nothing new on Vercel (one GitHub call per request, one retry on a blip).
- 2026-12-22 W6: Atmospheric Parameters asks for seven more variables in its existing Open-Meteo call (no new call, still cached 30 minutes). Lightning Monitoring reads the existing `/api/tv/lightning-board` (edge-cached 10 minutes, shared by everyone; polled every 15 minutes while visible). No new dependency, cron or stored file.
- 2026-12-22 W7: one new route, `/api/history/first` (the Severe Weather History page's first picture, drawn from the bundled track files): one edge copy per year, map and color set, fresh for an hour and served stale for a day while it renews, so a few dozen short runs a day at most, and it replaces work every phone used to do. New static files, CDN only: `public/geo/us-counties.json` (386 KB, 98 KB on the wire, admin color previews only), `public/samples/spc-20250315.json` (8 KB, same), `public/sky/moon-hd.webp` (149 KB, the TV Astronomy screen only). No new cron, poll, dependency or stored data; feeds that carry colors gain a `cv` in their address, which changes only when colors are saved.
- 2026-12-22 W8: the River & Flood Gauges page makes 7 to 9 small NOAA queries per remake (was 2), only named fields now instead of every column, and is still remade every 10 minutes at most. A gauge's flood impacts and record crests come with `/api/rivers/gauge` (edge-cached 15 minutes; that lookup is held 6 hours). No new route, dependency, cron, poll or stored file.
- 2026-12-22 W10: five new screen designs, all drawn on the device from feeds the screens already read. `/api/tv/chase` returns two more numbers from the row it already loads (storm motion), and the new designs read the existing `/api/weather` once for a place's time zone. No new route, dependency, cron, poll or stored file.
- 2026-12-22 W10A/W11: the new chase map reads two feeds the site already serves from the edge (`/api/storm-systems`, `/api/tv/spc`) and the shipped city list; `/api/tv/chase` returns a few more numbers from the row it already loads. An Excessive Rainfall day with no risk makes one small extra WPC request, held 30 minutes. The high resolution front bulletin replaces the old one in the same hourly job (one request, not two). No new route, dependency, cron, poll or stored file.

## Free limit review (W14, 2026-12-22)

| Limit (free) | Reading | Risk |
| --- | --- | --- |
| Vercel Active CPU, 4 h a month for every project | Our own meter: 1.10 h of data feeds alone this month; Vercel warned at 75% on 2026-12-16 | High, fixed below |
| Vercel ISR writes, 200,000 a month (8 KB each) | Worst case with one page always open: Warnings & Reports 5.9 M, SSWXCon 881k, Mesoscale 763k, Earth Watch 438k, seven more over 180k | High, fixed below |
| Vercel function calls, 1 M a month | About 12 gate runs per page opened (61,913 for 5,258 pages since 2026-11-26) | Medium, fixed below |
| Supabase database 500 MB, files 1 GB, downloads 5 GB a month | 36 MB, 21 MB, well under 60 MB a day | Low |
| GitHub private build minutes, 2,000 a month; repository 1 GB | Jay 27, VD 39 (Weather is public, so free); Weather 162 MB | Low |

What changed, with nothing taken away from any page:
- Pages are stored for a day and rebuilt on a saved change; their live numbers come from `/api/live/<page>`, held at the edge, so a page's text is no longer rewritten every few minutes. `lib/pages/{copy,live}.ts`, `features/live/Live.tsx`. City pages are drawn on demand and held at the edge (no stored writes).
- The members' gate skips public pages, files and feeds, loads the sign-in library only for someone signed in, and remembers an open page for a minute. Links load a page when touched, not when seen. One signed-in visit went from about 47 server calls to about 10, and 1 or 2 when reopened.
- Local forecasts and alerts come to the phone straight from the National Weather Service (rounded to about a mile), so they cost nothing here. The visit counter and notices go straight to the database.
- Feeds share one answer per server (`lib/net/shared.ts`). The national warnings map asks NOAA only for alerts it hasn't drawn: a refresh is 0.2 s and 7 ms of CPU, from 11 s and 321 ms, with the same shapes.
- No new dependency, cron, poll or stored file. New route: `/api/live/[page]` (edge 2 to 60 minutes) replaces work the pages did themselves.
- Vercel's own totals can't be read from here (the saved token is refused): look at Vercel → Usage once a week.
- 2026-12-22 (W15): the Storm Chase Replay reads NOAA Level III scans straight from the public archive (`unidata-nexrad-level3.s3.amazonaws.com`, no key, open data) into the owner's browser or the GitHub render: about 20 to 35 MB for one film, none of it through Vercel or Supabase, only while that one admin video is open. Warnings come from IEM's archive the same way. `/api/tv/chase-replay` is unchanged (two small rows, 15 minutes at the CDN). No new dependency, cron, poll or stored file.
- 2026-12-22 (W15b): no new service. A chase film asks for its map before it plays (about 170 OpenFreeMap tiles, the ones it would have asked for while playing) and no longer reads elevation tiles (about 1,300 fewer files a film from the AWS open bucket). Nothing of it goes through Vercel.
- Storm Chase Replay 3D (W16): storm heights (EET, about 5 to 22 KB a scan) come from the same public NEXRAD Level III archive, straight to the browser; nothing stored, no new route, cron or dependency.
- Polar Plunge (W17): same thermal file on the data branch as before, drawn on the viewer's device; no new route, cron, file or dependency.
- Plain second download on every share (W18): drawn on the viewer's device from the map or chart already on screen; no new route, cron, stored file or dependency.
- Social Corner server videos (2026-12-23): the workflow may run up to 340 minutes instead of 120 so a long or Highest chase film can finish. Runner time is free on a public repository, clips are drawn about twice as fast as before, files are packed to fit the free plan's 50 MB a file (they were allowed 150 MB, which it refuses) and still go after two hours, and the clean-up reads the working rows instead of writing to them.
- 2026-12-23 (upgrade 1.1 to 1.3): no new service, cron, poll or stored file. The new logo files are under 1 MB in all and replace the old ones. A flat map on the open basemaps no longer loads the 3D ground's elevation tiles (about 105 tiles where it loaded 292). A server clip starts one GitHub run the second it is asked for (free on a public repository); the check `dispatch-check` runs only when started by hand.
- 2026-12-23 (upgrade 2.1, broadcast shares): pictures, GIFs and videos are drawn and encoded on the viewer's device from the map already on screen, so no second Mapbox load. The strongest echo is read from the same Iowa State radar tiles the page shows and the warnings from the National Weather Service, both straight from the device: nothing runs on Vercel. The owner's design switches are one more key in the cached `app_config` read; no new query, route, cron, stored file or dependency.
- 2026-12-23 (upgrade 2.2, Storm Diamonds): drawn on the device, nothing loaded until the menu shows. The site's defaults (menus, theme, designs) are read once more per release, one small Supabase row read and one cache write each.
- 2026-12-24 (upgrade 3.1, every retarget logged): the chase scans moved from one Vercel cron and one GitHub job to one database timer (`chase-scan`, 14:10, 17:10, 20:10 and 22:10 UTC) that calls `/api/cron/chase`. One look costs 0.3 to 0.6 seconds of processor time (measured), so about a minute and a half a month. A look too late in the day, or a second one on a quiet day, stops before it reads any model. At most five looks a day against Open-Meteo's 10,000 free calls (about 1,000 each). About 1 kB more per look in that day's `chase_days` row (under 2 MB a year of the 500 MB). No new dependency, table or stored file.
- 2026-12-24 (upgrade 3.2, How Close Was It? The Map): the day's radar is Iowa State's archived national composite (`mesonet.agron.iastate.edu`, no key, the same tiles the radar page loops), read straight into the owner's browser or the GitHub render: 32 to 72 pictures of at most 12 tiles for one film, 1 to 4 MB, only while that one admin video is open. `/api/tv/chase` is about 3 KB larger (the looks, paths and grade parts from the row it already loads) and still held an hour at the CDN. No new dependency, route, cron, poll or stored file.
- 2026-12-24 (upgrade 3.3, How Close Was It? The Numbers, and the Map film's radar): the Numbers film is drawn from the day file the Map film already loads (`/api/tv/chase`, held at the CDN) and asks no radar or map service for anything. The Map film now takes each scan as one picture from Iowa State's map service (about 50 asks for a film instead of 455, 4 to 8 MB), at most six at once, with the archive's tiles as the backup. No new dependency, route, cron, poll or stored file.
- 2026-12-24 (upgrade 4.1, Storm in Glass badges): 62 pictures and two letter fonts, 1.4 MB in all, plain files held a year by the browser and the CDN (no image service). Members' own globes are painted and kept on their device; the database only holds about 200 bytes of weather with each award (110 awards today). That weather is asked once per award day by the member's own device from Open-Meteo (at most 14 asks a visit, then never again). No new dependency, route, cron or poll.
- 2026-12-24 (upgrade 4.2, new badges announce themselves): one small database call (`badge_news`, about 100 ms in Postgres, straight from the member's device to Supabase, nothing on Vercel) when a signed-in member opens the app, at most every half hour per device, plus once after something that can earn a badge. With today's 21 members that is a few hundred calls a day; at 1,000 daily members about 10,000 small calls, no extra rows (one timestamp per award). The 62 badge pictures were repainted in the owner's colors under a new path (1.3 MB, the old set removed). The reveal and the honeycombs load only when they are used.
- 2026-12-24 (upgrade 4.3, badge workshop): a published badge stores two pictures, about 60 kB together, held a year by the browser. One small server function per publish and per rule tried in the workshop, owner only.
- 2026-12-24 (upgrade 5.1, map engine): Rotation Tracks are read from NOAA's bucket by the visitor's device (about 0.7 MB every 2 minutes while on), so the function that unpacked 98 million points for them is gone. Nothing new is stored or bundled.
- 2026-12-24 (upgrade 5.2, RRFS Ensemble on the phone): the last model the server drew. Every ensemble frame, zoom and city value was a Vercel function reading a 3 km field; now only the run list is (cached at the edge), plus the budgeted fallback.
- 2026-12-24 (upgrade 6.1, 21 radar maps): no server work at all. Each visitor's device reads NOAA's open bucket (free, no key, no limit published): one file (0.5 to 2.2 MB) per map opened, ten more only when Play is pressed. Two small pictures were added for the picker (`public/radar/storm.webp` 23 kB, `pictures.webp` 10 kB). No new dependency, cron or stored file.
- 2026-12-24 (upgrades 6.2 and 6.3, two models and 26 maps): no server work beyond the run list (cached at the edge) and two more lines in the feed check. Each visitor's device reads the files itself: the RRFS from NOAA's open bucket (0.2 to 2 MB a frame), the Euro from Google's public copy of ECMWF's open data (0.3 to 0.9 MB a frame), both free and keyless. A long run is fetched 14 frames ahead of the playhead, never all 85 at once. No new dependency, cron, bundled data or stored file.
- 2026-12-24 (upgrade 7.1, storm tracker): each open radar reads IEM's storm list (about 40 kB packed) every 2 minutes, straight from Iowa State, nothing on Vercel. Town squares (`/api/maps/cities?sq=`) are about 3 kB, one to four per storm opened, kept a week at the edge; there are at most 1,740 of them. No new dependency, cron or stored file.
- 2026-12-24 (upgrade 7.2, one radar live): no server work. Each visitor's device reads NOAA's open bucket of live pieces: a listing of about 1 kB every 2.5 to 5 seconds and about 0.5 MB per new picture of the chosen tilt, only while the map is on screen and the page is in front; about 5 MB more when Play is pressed. One small picture was added for the picker (`public/radar/site.webp`, 19 kB). No new dependency, cron or stored file.
- 2026-12-24 (upgrade 7.3, smooth loop): no server work. A loop reads up to 20 archived mosaic tiles per scan from Iowa State (13 scans, at most 14 asks at once, kept two weeks by the browser), and the page no longer loads its own ten older frames, so it asks for about as much as before. NOAA maps read the same files as before. Everything is put together and blended on the visitor's own graphics chip. No new dependency, cron or stored file.
- 2026-12-24 (upgrade 7.3, time machine): no server work. A replay reads Iowa State's archived mosaic tiles (at most 8 at once, about 24 a second, a rest when the server says it is busy; a few scans ahead of the playhead, every other scan at double speed), or NOAA's open MRMS and Level 2 buckets, and one list of reports and one of warnings a day. The calendar's counts are bundled (`src/lib/radar/days.ts`, 15 kB) and days after the last packed one are asked for once when it opens. One picture sheet was added (`public/radar/past.webp`, 304 kB, loaded only with the calendar). No new dependency, cron or stored file.
- 2026-12-24 (upgrade 7.4, inspector lens and live keys): no server work, no new dependency. The lens reads what the map already loaded; resting it on the national radar reads that spot's tile for each scan of the hour from Iowa State (13 small tiles, kept two weeks by the browser), and the key counts two to four small tiles when no loop has been played (skipped when the phone's data saver is on).
- 2026-12-24 (upgrade 8.1, page weight): less of everything. The Tornado Database's state files are packed (11.8 to 2.9 MB, unpacked when read), so the server functions hold about 59 MB of the 70 allowed, down from 69.9. Unchanged answers to the big repeated requests are empty 304s from the edge: less data moved, no extra function runs. No new dependency, cron or stored file.
- 2026-12-24 (upgrade 8.2, one clock and preload on press): no new dependency, poll or stored file. A press now loads the page it lands on a moment early, and only after a finger has rested 35 ms or a mouse 70 ms, so scrolling past links asks for nothing; the page would have been asked for anyway.
- 2026-12-24 (upgrade 8.3, loading shapes, the "isn't answering" card and text sizes): no new dependency, poll or stored file on the server. The card asks again more slowly than the page did, and only while it is on screen; the last good copies are the ones the service worker already kept on the phone.
- 2026-12-24 (upgrade 8.4, pay inside the site): one small row in `app_config`, read once when a member starts a checkout.
- 2026-12-24 (upgrade 8.4, packed rows and refresh by change): less of everything. About a hundred stored pages went from a daily rebuild to one when their data changes (or a week at most), the two feeds from every 30 minutes to when a story goes out, and the county pages from daily to when a survey lands near them. Forecast rows are about a third of their old size. Still open: the scheduler's own log (`cron.job_run_details`) is the one thing that really grows, about 5 MB a month; the line that tidies it is in `BUILD_STATUS.md` for the owner, since the agent's database tool asks before anything that deletes.
- 2026-12-24 (upgrade 9.1, Newsroom): two bundled map files, `public/geo/newsroom.json` (640 kB) and `newsroom-roads.json` (230 kB), served as static files and only to the Newsroom; both are built from public-domain Census, Natural Earth and NOAA data by `scripts/geo/build-newsroom.py`. No new dependency, cron, poll or stored file. The phone draws every board itself and reads NOAA's open buckets directly (Blend, HRRR, MRMS), so a show costs Vercel a handful of cached calls the site already had (forecast, conditions, outlook, alerts, reports).
- 2026-12-26 (Newsroom ground): two bundled pictures, `public/geo/newsroom-ground.webp` (1.4 MB) and `newsroom-lights.webp` (130 kB), static and only asked for by the Newsroom. `/dem/:z/:x/:y.png` passes a terrain file on from Amazon with no function; only used when the phone can't reach Amazon itself (about 5 MB a show at most, admins only).
- 2026-12-24 (upgrade 9.2a, Newsroom recording): no dependency, no server function, no upload, no stored file on our side. Video, sound, captions and the zip are made on the member's own device; the last take is kept in that browser's own storage.
- 2026-12-24 (upgrade 9.2b, Newsroom on camera): no npm dependency, no server function, no upload, nothing stored on our side. The optional cut-out helper (about 2.5 MB over the wire) comes from jsDelivr and Google's model storage straight to the member's browser, with fixed checksums, and only after "Cut me out" is chosen.
- 2026-12-25 (upgrade 10.2, real sky and two themes): no dependency, no server function, nothing stored. The sky is drawn on the phone and its forecast is asked straight from the National Weather Service, once an hour at most and shared with the page's own cards. Three small static files in `public/themes` (11 kB star chart, 2 × 49 kB frost) load only for members who pick those themes.
- 2026-12-25 (upgrade 10.3, Storm Dial, Wind Table, Ridge Week, Isobar Field): no dependency and no new server function. The dial, the mountains and the wind are worked out on the phone from the forecast it already has. The Wind Table asks AWS Open Data for up to nine elevation tiles (about 60 kB each, kept by the browser) straight from the phone. The six-hourly storm systems job reads one more GFS field (about 0.5 MB in, 6 kB kept in the same `systems/latest.json`), and the Forecast Discussion page reads that file through its 30-minute CDN copy.
- 2026-12-25 (upgrade 10.4, date, time and select wheels): no dependency, no server work, nothing stored. The wheels load only when a field is tapped; the select wheel is one small style sheet on the browser's own dropdowns.
- 2026-12-25 (upgrade 10.4, Storm Legends and Storm Stories pages): one new bundled file, `public/legends/legends.json` (49 kB, 17 kB sent, from the CDN), made by `scripts/build-legends.mjs` from the archive. The ghost cards are drawn on the phone with one graphics context for the whole deck; no server work, nothing stored. Story covers now load a page at a time instead of as you scroll through all 54.
- 2026-12-25 (upgrade 10.4, bolder home, off until approved): the phone asks NWS itself for the forecast and the alerts. `/api/brief` (already cached 10 minutes at the edge) is asked only when storms, smoke, haze or dust are in the next 24 hours. Nothing stored, no new job.
- 2026-12-25 (upgrade 11.1, phone-first admin): the tabs' numbers and a member's timeline are database functions the owner's phone calls directly, so no server time. No new table, job or poll: the numbers are read when an admin page opens. The Map & Data Colors page is about a seventh of the size it was. Stripe is asked for a member's payments only on a tap.
- 2026-12-25 (upgrade 11.2a, Free limits and the Money room): nothing new runs on a timer; the daily watchdog reads 45 more small rows. Both pages read their numbers only when an admin opens them: one database function, and three Stripe lists (at most 50 requests, none stored).
- 2026-12-25 (upgrade 11.2b, the post calendar): no new timer, table or poll. Planned posts and notices go out with the ten-minute alert job that already runs.
- 2026-12-25 (upgrade 11.2c, the page builder): one small table (`site_pages`, a page is at most 256 kB of text). Its pictures go in the existing `news` bucket at 1,600 px WebP. A page is drawn once and kept until it is saved again; YouTube's player loads only when a visitor taps it.
- 2026-12-25 (upgrade 12.1, the Social Corner): one small table (`social_recipes`, under 3 kB a row; recents nobody repeats go after 60 days) that the browser reads itself, so it costs no Vercel time. Videos on the way and files made in the last day stay on the owner's own device. A clip whose server stopped halfway is tried once more by itself, never twice; up to eight clips may wait at once (it was six), under the same storage cap.
- 2026-12-25 (upgrade 12.2, ten social posters): admin pages only, no new table, cron or stored file. New reads go straight from the browser to free public sources (ACIS records, IEM archive radar tiles and one `asos.py` file, NWS products and observations), so they cost no Vercel time; the rest use feeds that were already there.
- 2026-12-25 (upgrade 12.3, 3D films): twelve small survey files in `public/data/fly` (2 to 11 kB each, 75 kB in all, made once by `scripts/films/fly.py`). The ground is read by the browser straight from free public sources (AWS terrain tiles, USGS aerial photos); nothing passes through Vercel or Supabase.
- 2026-12-25 (upgrade 12.3, the other films): `public/data/films`, about 740 kB in all, made once by `scripts/films/{fires,storm_cubes,storm_pack}.py`: night lights and a year of fires (NASA GIBS), and fourteen radar scans of one storm (NEXRAD Level 2). Static files, loaded only when a film opens. The Atmosphere in Slices reads five GFS fields straight from NOAA on the device; Model Battle Royale reads one week of `model_scores` straight from Supabase.
- 2026-12-25 (upgrade 12.4, five more films): `public/data/films/us-night.webp` (232 kB, NASA Black Marble 2016), a static file loaded only when a film opens. Night Shift reads 152 small radar tiles and the trailer 104 from the Iowa mosaic, One Year one ACIS answer, all straight from the browser. No new dependency, cron, table or stored file.

## Vercel's own meter, read at last (2026-12-26, owner asked)

`npx vercel@latest billing usage --scope <team> [--breakdown daily | --group-by project]` works on Hobby and gives the real numbers (rolling 30 days). `vercel metrics vercel.function_invocation.function_cpu_time_ms --all --since 29m --group-by route` breaks the last half hour down by page and caller; older than 30 minutes is Pro only.

| Meter | Used | Free | |
| --- | --- | --- | --- |
| Active CPU | 5.35 h | 4 h | **Over.** Only up because Vercel gave the account three times the allowance until 2027-01-21 |
| Fast Origin Transfer | 6.1 GB | 10 GB | 61% |
| CDN requests | 392,000 | 1 M | 39% |
| Function invocations | 275,000 | 1 M | 28% |
| Provisioned memory | 48 GB-h | 360 GB-h | 13% |
| Fast Data Transfer | 6.8 GB | 100 GB | 7% |

CPU by app: Weather 4.18 h, Academy 0.44, Dashboard 0.35, Studio 0.32, the rest 0.06. The free plan is 8 minutes a day for everything; a quiet day used 7 to 9, a busy one 15 to 28. Our own meter (Admin → System health) sees about a sixth of it, because starting a server isn't counted there.

What was cut:
- **The old Supabase project** (before the November move) still calls every timer with an expired key, about 400 times a day, about 1.3 minutes of CPU. `next.config.ts` answers pg_net calls without `x-sswx-db` with a static file, so no server wakes. Every current timer sends the header (migration 20261226000000); a new one must too.
- **One program for all data routes.** `maxDuration` on 42 routes split them into several programs that each started cold. None sets it now (`tests/one-program.test.ts`), so the ten-minute timer keeps the one program warm.
- **The alert check** (every ten minutes) read the whole country's alerts for one member. Up to 25 places are now asked about one by one.
- **Climate Extremes** compared 2,600 stations with each other seven times over: 2.9 s an answer. It checks only the readings that could make the list; the answers are the same.
- **The Studio** redrew its pages every five minutes when visited; now hourly, and at once on a save.
- The target log moved to Admin → Outlook accuracy (one small row read with that page); `/api/admin/target-log` is gone, so one route fewer.

Left alone: the Academy's own timer (about 1.3 minutes a day), in a database this project can't reach.
- 2026-12-29 (chase editing, long routes, sign-up offers): nothing new runs on a timer and no new table. A chase still can't be saved over 120 KB (the table's own check), however many stops it has; roads and tornado surveys are read by the phone. A launch offer's second month costs two Stripe calls inside the webhook that already runs for that payment.
- 2026-12-29 (processor time): the Social Corner now reads its list of renders straight from the database (the owner's sign-in allows it) and asks the server only to start a waiting job or clear a finished one; the render job writes its progress every 8 seconds, not 2. Watching one video used to cost about 20 server runs a minute. No new table, job or poll. 30-day reading that day: 5.96 h of processor time against a normal 4 h (12 h until 2027-01-21), so read the meter again before then.
