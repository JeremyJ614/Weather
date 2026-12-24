# Multi-App Upgrade & Fix List (owner doc, Dec 2026)

Master tracker for the owner's "Multi App Upgrade & Fix List". Covers Weather, Jay, VD (SSWX Studio) and Spectra (RPG).
Read this first in any session that continues the list. Update it every time work is pushed.

## Fix it Upgrade Document 4 (owner, 2026-12-14): the list now in force
Session branch `claude/pensive-edison-9lxnqk` (every repo; ship workflows take `claude/*`). Dropped by the owner:
Tornado Debris Signature Detector, Body Weather page, Storm Day Replay Theater, Jay goals with progress rings,
advertising (Z11) and the RPG (Z9) for now. Owner's order: A1, A2, A5, A12, A13, A14, A15, B2, then A3, A4, A6 to
A11, B1, B3, C1 to C3, then stop.
- A1 Jet Stream Ribbon + Gulf Moisture Return videos: [x] (2026-12-14)
- A2 Wildfire Smoke Drift video: [x] (2026-12-14)
- A3 Best Time Finder page | A4 Farm & Garden Weather | A5 Space Station & Satellite Passes: [skipped by the owner] [x] [x]
  - A4 (`/farm-garden`, Daily life menu, Basic plan, module `farm`): growing degree days for six crops from the planting
    date (ACIS records plus the forecast) with crop stages and the next stage's date; spray now and 3 day hour strip
    with windows (wind, gusts, rain, inversion from 80 m over 2 m, heat, dry air); frost and freeze nights; soil
    temperature and moisture at four depths with planting temperatures; field workability by day; rain against plant
    water use. Colors `farm:*`. Open-Meteo and ACIS are called from the browser, so it costs the server nothing.
- A6 Black Ice Risk + Lake Effect Snow Bands | A7 Storm Mode Forecast | A8 Hodograph Shape Classifier: [x] [x] [x]
  - A6 (`lib/engines/winter.ts`, Extras → Weather Engines, new Winter section with Blizzard): Black Ice Risk reads the
    HRRR every 2 hours to 17 hours plus the last 6 hours of analyses: freezing rain, wet roads or snowmelt refreezing
    within 6 hours (drying lowers it), freezing fog and frost on road surfaces (skin temperature; bridges 1.5 °C
    colder, scored half), interstates brightened. Lake Effect Snow Bands follows the 850 mb wind upwind from every
    shore cell across open water (fetch 40 km or more, starting within 90 km), lake at least 13 °C warmer than 850 mb,
    and adds the HRRR's own snowfall at 10 to 20:1; spots name the lake, peak rate and contrast. Both run in about
    5 to 8 seconds, refreshed from October to April by the engines job like Blizzard. Colors `engine:ice:*`,
    `engine:lake:*`; confidence starts at New Engine.
  - A7 Storm Mode Forecast (`lib/engines/mode.ts`, Extras → Forecast): this evening's 21Z, 00Z and 03Z from the newest
    HRRR; at every point storms can form, odds of pulse storms, multicells, a squall line and discrete supercells from
    0 to 6 km shear, its angle to the boundary (smoothed surface dew point edge), CAPE, 0 to 1 km helicity, model
    updraft helicity, an estimated DCAPE (700 mb dryness, 700 to 500 mb lapse rate, surface dryness) and how much of
    the area the model fills with storms; high shear low CAPE favors lines; odds flattened toward real skill. Two
    views (most likely mode, supercell chance), places listed by supercell chance with all four odds. Colors
    `engine:mode:*`, unit tests `tests/storm-mode.test.ts`.
  - A8 Hodograph Shape Classifier (`lib/soundings/hodoShape.ts`, tests `tests/hodo-shape.test.ts`): short, looped,
    straight (splitting supercells, or lines when storms move along it), curved counterclockwise (left movers),
    curved clockwise (right movers) and curved low down with 0 to 1 km helicity 150+ (tornadoes), from how far the
    path bows off the surface to 6 km line, its turning and whether it crosses itself (dense balloon data averaged to
    500 m first). On the 3D Soundings Hodograph view as a "Hodograph shape" card, and as an Extras engine
    (`lib/engines/hodo.ts`) reading this evening's HRRR at 10 m, 80 m, 925, 850, 700 and 500 mb wherever MUCAPE is
    250+, majority filtered for the map, places listed by low level helicity where the tornado shape shows.
    `/extras` is now 169.4 of 170 kB (explainer text); the next Extras addition must trim first.
- A9/A10 history and chase log performance (z04 a05 and c03 remain; the rest were done) | A11 (owner: only two of its four): [x] [x] (2026-12-14)
  - Embeds and public data endpoints: `/embed/history?year=&state=&theme=` (tornado track map widget, national or one
    state, EF colors through `ef:*`, backlink to Severe Weather History) in the Widgets maker; `/api/public/tornadoes`
    (`?year=&state=&min=&format=csv|json`, CORS open, rate limited, attribution, Link header and a source column) with
    the docs and link builder page `/open-data` (Google Sheets formula, columns, credit); linked from Press and Widgets.
  - Chase stats and season summary: Season Wrapped on the Chase Log (`chasing-log/SeasonWrapped.tsx`, math in
    `chasing-log/stats.ts`): miles driven, storms intercepted, tornadoes seen, chase days, ratings seen, best chase,
    closest approach, longest day, busiest month, and a 1080×1350 share card (Web Share or download).
- A12 Data Glass base map in every map's admin list: [x] (2026-12-14)
- A13/A14 Storm Chasing Outlook z12 01, 02, 04, 05, 15 (10, 16, 19 done): [x] [x] (2026-12-14)
  - z12 01: the scan reads NOAA's HRRR and RRFS (3 km) directly through Open-Meteo's per model fields, averages the two,
    falls back to the blend where neither reaches, and keeps their agreement. The two models are the ensemble; a time
    lagged HRRR set would need GRIB decoding on the server, left out to stay inside the free function limits.
  - z12 02: a quarter degree block (8 points) around each of the five best coarse areas, 40 more points a day.
  - z12 04: initiation chance per hour, a neighborhood probability (both models, points within 25 miles, the hour
    either side) blended with the cap, lifted index and 700 mb lift; it moves the score by up to 12 points.
  - z12 05: storm mode reads the deep shear against the boundary found in the dew point pattern of the finer block,
    and how much of the area the models fill with storms; lines cost points and shrink the hail call.
  - z12 15: grades also count NWS warnings, radar mesocyclones, tornado vortex signatures and radar hail (IEM) and
    surveyed tornado tracks (NWS Damage Assessment Toolkit) within 50 miles.
- A15 Social Corner server render starts at once and runs faster, then a free limit audit (GitHub, Vercel, Supabase): [x]
  - Start: GitHub's hourly schedule ran only two or three times a day, so a lost start left a job waiting up to 13 hours (12-12). A job still queued a minute after it was sent is now sent again, at most every 90 seconds (`kicked_at`, claimed in one write so two open pages never double up). The dispatch itself was checked end to end (a run starts in about 20 seconds).
  - Speed: the frame loop keeps each map picture as the map draws it, so a still map is no longer repainted every frame in software and a moving one draws once a frame instead of twice; frames are encoded and posted while the next one draws (up to three at a time).
  - Free limits (2026-12-14): see docs/11-FREE-TIER-AUDIT.md, "Free limit check".
- Jay: B1 receipt and document scanner | B2 Projects rebuild (bento, custom fields, progress modes) | B3 Asset Stats: [ ] [x] [ ]
- VD: C1 click to edit, client simulator, live theme designer | C2 email templates, save and finish later, drag and
  bulk actions | C3 speed dashboard, deposit in form, self hosted fonts, image optimizing, static public pages: [ ] [ ] [ ]

## Owner's Build Rules (apply to every session on this list)
1. Push after every completed step, then continue without stopping until the whole list is done.
2. Never prompt the owner for permission (SQL, deploys, anything). Use the tokens in the owner's Account Details
   file, kept only in the session scratchpad (never in a repo). The owner granted blanket approval.
3. Never make the owner merge a PR or promote on Vercel. Every push must land on `main` and in production by itself.
   Session branch is `jay/great-planck-bjx4zs`; `auto-merge-prod.yml` must trigger on `jay/**` (done in step 0).
4. Minimize token and session usage while keeping the highest quality. Clean (compact) context near 60%.
5. THE PROMISE: before each checkpoint below, tell the owner "I will do my absolute best work, no shortcuts,
   world-class, wow-factor quality", and state that every build rule above is being followed:
   - before the Additions section
   - before starting each new section (A, B, C, D)
   - halfway through each section after Additions
   If a checkpoint was missed, do it at once. The owner stops the session otherwise.

## Order of work
1. Familiarize with the apps (done) -> 2. Build rules (done) -> 3. Additions section (done, owner picked 2026-12-11)
   -> 4. Picks added below (done) -> 5. Build: A Weather fixes, then Weather picks (W), then B Jay, then C VD, then
   D Spectra RPG LAST.
**D (Spectra RPG) rule:** before starting any D item, STOP everything and tell the owner "about to start the RPG" so
they can raise the model from Sonnet to Opus and raise the effort. Do not start D until they confirm.

## Additions: owner picks (2026-12-11) and answers
Owner answers: A5 background job runs on a SERVER (finishes even if the app is closed); finished file waits for
download about 2 hours; A6 builds BOTH styles (US map of daily highs for the week + one city's week with a glowing
temperature line); A2 3D terrain is AUTO (on for fast phones/computers, off for slower ones, always a 3D toggle); B2
brings only Golden Slate; Z10 only Data Glass; default basemap for visitors stays as today, new styles are added to
the list. Extra: all Social Corner videos (new ones included) must look amazing, world-class, true wow factor.

## Section A: Weather Center fixes (always built)
- [x] A1 Social Corner Model Runs (HRRR/GFS/RRFS): allow every parameter and cycle the public Models page has
- [x] A2 Severe Weather History: basemap change keeps tracks/warnings sharp and visible; Winter Center and Flooding
      next-7-days playbacks keep data when basemap changes; better-looking tracks/warnings, clearer selection, softer
      glow (no white dot at low zoom); 3D terrain (auto) with tracks following elevation
- [x] A3 Social Corner: scrolling option lists pulls the page and refreshes (fix)
- [x] A4 Admin Outlook Accuracy: audit and fix scoring logic (see Z12 picks; 10, 16, 19 done here, 01/02/04/05/15 are in W)
- [x] A5 Social Corner: faster gif/video prep + server-side "make the gif / make the video" job (2 h download window)
- [x] A6 Social Videos: "Temperature through the next days" in two styles (US highs map, one-city week)
- [ ] A7 (widened 2026-12-12 by the owner) Historical Tornado Archive and Chasers Log lag, then ALL the Weather Center picks (Z1, Z2 videos, Z3, Z4, Z5, Z11 in-app, Z12 remaining, Z10 Data Glass)

## Section W: Weather Center picks
Z10: [ ] z10-glass Data Glass base map (added to the list, default unchanged)
Z4 performance: [x] a01 memoize warning polygons | [x] a02 publish monthly warnings once per batch | [x] a05 pause hidden
tab panels (React Activity on Severe Weather History and the Official Tornado Archive) | [x] a09 non scaling strokes |
[x] c01 playback clock out of React state | [x] c02 range fetch only needed radar sweeps | [~] c03 pre render radar into
images: replaced by c04 + c13 below (the mosaic is already server-made images, Level II decodes in a worker, and stored
frames for every chase would eat the 1 GB Supabase storage) | [x] c04 decoded tile cache + next scan prefetch | [x] c05 no
radar reload on map move while playing | [x] c13 service worker keeps archived radar tiles (400, on the phone) | [x] c14
playhead and clock read the clock at 30 and 8 Hz, not every frame | [x] c15 frame budget governor: drawing density
follows the frame rate (2x cap on phones, steps to 1x while playing slow, sharp again on pause), slow devices logged to
the Error inbox. Also: clock driven lines written at 30 Hz with empty sources skipped, timezone read once a minute,
duplicate timeline keys fixed (Super Outbreak). Measured on a 2.75x phone profile: 3.3 fps before, about 10 fps after
(software GPU in the container; a real phone GPU does better).
Z12 outlook: [ ] 01 HRRR/RRFS fields directly | [ ] 02 finer adaptive grid | [ ] 04 convective initiation | [ ] 05 storm
mode | [x] 10 stop silent SPC failures | [ ] 15 verify with warnings/rotation/surveys | [x] 16 incomplete feed guard |
[x] 19 region labels
Z2 videos (all must be world-class): [x] 01 Tornado Season Race | [x] 03 Yesterday in 15 Seconds | [x] 04 Outbreak Track
Draw-On | [x] 05 On This Day Storm | [x] 09 Jet Stream Ribbon | [x] 10 Gulf Moisture Return | [x] 11 Three Day Severe
Risk | [x] 12 Lightning Night | [x] 14 Hurricane Track and Cone | [x] 15 Wildfire Smoke Drift | [x] 16 River Crest Wave |
[x] 17 Tonight's Sunset Score | [x] 18 Stargazing Tonight | [x] 19 Week Ahead in 20 Seconds | [x] 21 Breaking Warning
Card | [x] 23 Forecast vs Reality | [x] 25 Season Wrapped
Z1 pages: [ ] 01 Storm Day Replay Theater | [ ] 22 Best Time Finder | [ ] 26 Body Weather | [ ] 27 Farm and Garden
Weather | [ ] 30 Space Station and Satellite Passes
Z3 engines: [ ] 01 Tornado Debris Signature Detector | [ ] 02 Hodograph Shape Classifier | [ ] 03 Storm Mode Forecast |
[ ] 05 Lake Effect Snow Bands | [ ] 09 Black Ice Risk
Z5 features: [ ] a01 season timeline scrubber | [ ] a03 compare mode | [ ] a15 embeds and public data endpoints |
[ ] c01 chase stats and season summary
Z11 advertising (in-app parts + a ready-to-use kit): Weather [ ] w03 embeddable widgets | [ ] w04 press and data
reports | [ ] w08 classroom pack | [ ] w10 Product Hunt/HN/directories launch copy | [ ] w12 newsjack explainers |
[ ] w14 QR flyers and decals. Academy [ ] a01 free lessons front door | [ ] a06 Skywarn and EMA | [ ] a10 course
directories. VD [ ] v01 free site scan lead magnet | [ ] v14 footer badge on client sites.

## Section B: Jay's Dashboard
- [ ] B1 Weekly Checklist Statistics: completed vs not completed and more visuals
- [x] B2 Golden Slate map style added to the Weather Center at highest resolution, terrain/elevation/3D kept
- [ ] B3 Projects: multiple checklist sections per project
- [ ] B4 New "Tasks" page: same as Weekly Checklist, for free-form checklists
- Z6 picks: [ ] z06-06 goals with progress rings | [ ] z06-14 receipt and document scanner

## Section C: SSWX Studio (VD), picked Additions
Z7: [ ] 01 click to edit on the live site | [ ] 05 test as a client simulator | [ ] 10 live theme designer |
[ ] 11 drag everything, bulk actions | [ ] 20 save and finish later | [ ] 23 email template editor
Z8: [ ] 01 make public pages static again | [ ] 03 optimize every image | [ ] 04 self host fonts | [ ] 09 deposit
payment inside the form | [ ] 16 speed and health dashboard

## Section D: Spectra RPG (LAST, stop and tell the owner first, see rule above)
Z9 (22): 01 replace tile / select all of a type | 03 shape tools | 04 symmetry and mirror | 06 smart select | 09
decoration layer | 10 elevation levels | 14 light sources | 18 palette presets | 19 much bigger tile/prop/building
kit | 21 prefab library | 22 NPC sprite uploads and animation | 27 pinch zoom and two finger pan | 31 minimap and
bookmarks | 40 bigger maps | 41 world map editor | 42 procedural town/dungeon wizard v2 | 43 map templates and starter
packs | 44 cutscene camera editor | 46 dialogue editor with portraits | 47 character and monster editor | 49 balance
dashboard | 55 share and publish a playable link (all unchecked)

## Diagnostics from the inventory pass (starting points, verify before editing)
- A1: Social Corner `optFields` (SocialCorner.tsx ~103) keeps only select/text/number, so Model Runs `field` and `run`
  option types are hidden. Scenes in `src/features/tv/scenes/index.ts` ~1220. Param lists `src/lib/models/params.ts`
  (HRRR 24, GFS 40, RRFS 13 + probability fields). Future radar video hard-codes `refc` (RainBuild.tsx).
- A3: `src/features/motion/pull.ts` (injected by `src/app/layout.tsx`) only checks window scrollY on touchstart, not the
  scrollable ancestor. `.groups` list in Social.module.css. Fix: check nearest scrollable ancestor + overscroll-behavior.
- A2: UsMap.tsx rasterizes the SVG overlay to one PNG (UsGl.tsx) = blur, thick strokes, white blob (geo-unit glow).
  SevenDayMap uses blob: URLs that `svgImage` never inlines. Plan: native MapLibre GeoJSON vector layers for tracks and
  warnings; terrain code in `src/features/map/basemap.ts` (`setTerrain`), DEM sources in styles/mapbox.ts + maplibre.ts.
- A7 ranked causes: unmemoized polys in Warnings.tsx re-raster; useMonths re-sort; basemap picture pipeline; per path
  calc(var(--px)); unmemoized HistoryView lists; HomeTabs keeps panels mounted. Chasers Log: useClock.ts sets state
  every rAF; Level II full-file fetch in level2/scan.ts.
- A4/Z12: grading.ts Pulse hit nearly automatic; mixed 50/100 mi radii; "found best" by distance alone; LSR only;
  engine.ts silent SPC `.catch(()=>[])`; gradeRun partial feed overwrites; units ignored; backfill 16 pts vs 60;
  regionOf Ohio; timing clamp; loadGrades limit(800) ascending. Score formula score.ts:62-89.
- A5/A6: pipeline `src/features/social/make.ts`, `src/features/tv/capture.ts`, `src/features/share/motion.ts`. Renders
  on device (gifenc, WebCodecs + mp4-muxer). Scenes list `scenes/index.ts`. Existing Swing = RainBuild mode "swing".
- B: Jay checklist stats `src/components/checklist/ChkStats.tsx`; projects `ProjectView.tsx` + `src/lib/projects/*`,
  tables chk_tasks/chk_recurring/chk_history/project_milestones; basemaps `src/lib/maps/basemaps.ts`.
- Z10 renders were made with MapLibre + MapTiler vector/terrain (OpenMapTiles schema) at localhost; style recipes live
  only in the session scratchpad, rebuild from the descriptions (Data Glass: near black land #0b0f16, water #04060a,
  hairline state lines #4b5c78 with soft halo, faint hillshade, muted labels).

## Log
- Step 0 (setup): auto-merge-prod triggers on `jay/**` in Weather, Jay, VD, Spectra; this tracker created.
- Step 1 (additions): owner picked and answered (above). Promise made before Additions.
- A1 done: Social Corner Model Runs show the same Field (grouped by category, every HRRR/GFS/RRFS parameter) and Run pickers as Admin TV, via shared ModelPick.
- A3 done: pull-to-refresh ignores touches that start in any scrolling box (verified by touch emulation, old script reloaded, new does not); .groups has overscroll-behavior contain.
- A2 done: History and Warnings draw native MapLibre vector layers (sharp, pixel widths, softer glow, white halo only on picks, zoom to 11.5), 3D terrain Auto/On/Off + Tilt (terrain from zoom 4.6, tracks follow it); Winter Center/Flooding 7-day frames survive a basemap change (blob hrefs inlined). Verified at 412, 820 and 1440 wide, zero console errors from the app. Other UsMap pages keep the picture overlay until their data is handed over as `geo`.
- A4 done: audit of grading + engine. Fixed: SPC outage no longer saves a quiet plan (runs retry once then stop, backfill skips a bad day and carries on); settled days are graded only when the IEM feed holds at least 70% of SPC's own report count; regions (Ohio all Midwest, Pittsburgh/Philadelphia/DC Northeast, Ohio River as the Midwest line); report units normalized (mm, knots, m/s); mode hits judged on the same 50 mi as the score with real supercell/multicell/pulse tests; "found the best" credit fades 40 to 100 mi instead of a cliff at 60; newest grades kept past 800 days; rebuilt-from-archive days counted on the report card. Left for W: warnings/rotation/surveys verification (Z12 15), HRRR/RRFS fields (01), finer grid (02), convective initiation (04), storm mode (05).
- A5 done: GIFs and videos can be made on a server (default; pictures stay instant on the device). Admin queues a `social_jobs` row (`src/app/admin/social/jobs.ts`, validated by `src/lib/social/jobs.ts`), `dispatch("social-render")` starts `.github/workflows/social-render.yml` (also every 10 min as a safety net; `JOBS_OFF=1` pauses it), `scripts/social/render.mjs` claims the row, headless Chrome draws `/tv-render` (the same frame loop as the admin page, `makeFile` with a `sink` override), ffmpeg makes the MP4 (H.264 CRF 16, BT.709, faststart) or GIF (own palette), the file waits 2 hours in the private bucket `social-renders`, a web push says it is ready, and Social Corner lists every job with progress, Download, Make it again and Remove. On device, GIF coloring moved to a worker (`features/social/gifWorker.ts`) so the page keeps drawing while frames are colored. Local run: 2 s video 48 frames and 3 s GIF 38 frames came out right (1080x1350 H.264 yuv420p, GIF 512x640). Verified live on GitHub's runner (queued row, drawn, uploaded, done, then expired and removed from the bucket). Not tested here: the signed-in admin page (needs the owner's login), so the jobs panel was checked with a throwaway page at three viewports.
- A6 done: two new Social Corner videos. "The Week's Highs" (`WeekHighs.tsx`, 16.5 s): the lower 48 painted with the GFS forecast high for each of the next seven days (per day the highest of the three-hourly 0.5 degree fields, `drawMaxima` in `src/features/models/draw.ts`, 12Z to 12Z windows from `src/lib/map/highs.ts`), each day blending into the next, dimmed outside the country, 28 big cities counting from one day's high to the next, a weekday plate with a seven day rail, and the warmest and coldest high of the week at the end. "The Week Ahead, One City" (`WeekLine.tsx`, 16 s, any place): the whole hourly week (`/api/weather?hours=168`, default still 48) as a smooth curve (`src/lib/weather/weekLine.ts`, monotone so it never overshoots a real value) colored by the temperature itself, glowing pen with an hour readout, shaded nights, each day's high and low popping out, warmest and coldest hour at the end. Colors: `tv:highs:*` in Admin TV colors. New `/api/maps/conus` (state outlines for the whole country). Capture skips the map credit when a screen hides the map.
- Order change (owner, 2026-12-12): after A6, do B2 and B4 next, then A7 (all Weather Center picks), B1, B3, Z6, C, then the RPG last. Promise made before B.
- B2 done: `golden-slate` is a new basemap in the Weather Center (`src/features/map/styles`, Mapbox and MapLibre builders): one warm slate land under three-light sculpted relief (Mapbox 512 px terrain to zoom 14; Terrarium on MapLibre), black water and lakes, gold coast glow, cream state lines, own horizon for 3D. It is in every picker (Admin Maps, Social Corner) and has its own editable color group "Map · Golden Slate" (`map:slate:*`) with a live preview. Today's default (VIP Gold) is unchanged. 3D terrain works as on the other styles.
- B4 done (Jay, 2026-12-12): Tasks page with lists, items, multi tick counts, optional bonus items, due dates, stats and settings (`/tasks`, tables `task_lists` and `task_items`).
- A7 step c01 done: the replay clock lives outside React (`useClock` keeps an exact time in a store and a state copy about 5 times a second). `MapCanvas`, `LiveClock` and `LiveScrubBar` read the exact time themselves, so playing no longer re-renders the whole replay page; the map's per frame work (data layers, camera, storm target, sky) runs from a clock subscription. The scrub bar strip, warning lane, moment detents and zoom marker are memoized apart from the playhead. Measured on the Official Tornado Archive (Enderlin, 150x, 4x CPU throttle, production build, software GL): 179 frames in 12 s against 145, median frame 67 ms against 83 ms. What is left is map drawing.
- A7 steps c05 and c02 done: (c05) while a replay plays, a camera that only follows the storm no longer refetches radar tiles; `RadarLayer` remembers the tiles it asked for and reloads on a move only when the view has left them, then at most every 4 s, and once on pause if the view is not covered (`useRadar` passes `playing`). (c02) the lowest scan of a Level II volume is read in byte ranges (`level2/ranged.ts`): the first request is sized from what this radar needed last time (the end of the last record the scan used, plus 15%), then 400 KB steps asked for only when the reader wants more. A volume read dropped from about 8 MB to about 3.3 MB on the archive replay. Two asks for one volume share a single download (kept alive 2.5 s after the last caller leaves), a finished scan is kept even if the caller left, and a volume with nothing readable is remembered for a minute. A server that ignores `Range` is read as a plain stream.
- A7 steps a01, a02 and a09 done: Severe Weather History counts, tags and warning paths come from one memoized pass (`Warnings.tsx`), months load three at a time and publish once per batch, and strokes are non scaling (`History.module.css`). `UsMap` gets a `steadyData` prop so the data layer carries no per frame zoom variables (only the base map, labels and overlay do). Zoom test at 4x CPU throttle: worst frame 150 ms to 17 ms, style recalculation 3.6 s to 82 ms, same 3495 paths drawn.
- A7 Z2 videos 03, 11 and 19 done (Jay's Social Corner only): "Yesterday in 15 Seconds" (`YesterdayClip.tsx`, every storm report of the day popping onto the map by hour, with the biggest hail and gust), "The Week Ahead in 20 Seconds" (`WeekAhead.tsx`, seven animated day cards with count up highs, rain bars and WARMEST, COLDEST and WETTEST chips; pick any place) and "Three Day Severe Risk" (`ThreeDayRisk.tsx`, SPC day 1, 2 and 3 sweeping across the map with the highest risk and the states under it). They share `scenes/video/kit.tsx` and `icons.ts`. New `social` flag on a screen keeps it out of the Weather Center TV rotation and its admin list; the Social Corner and `?scene=` still play it. `/api/reports` takes `from` and `to` (up to 49 hours). New data colors under Admin, Map and data colors, TV Social videos.
- A7 Z2 videos 01 and 25 done (Jay's Social Corner only): "Tornado Season Race" (`TornadoRace.tsx`, 18 s: a year of tornado tracks landing on the map while the states race up a leaderboard, each bar built from its tornadoes by strength; a daily count marks the busiest day; the clip runs fast through quiet weeks and slows for outbreaks) and "Season Wrapped" (`SeasonWrapped.tsx`, 22 s: the year sweeps on in two seconds, then five big numbers, the map lighting what each is about: total, busiest day, strongest tornado, busiest state, toll; a recap closes it). Both take a Season option (latest, this year, last year, up to five years back) and share `video/season.ts` (year data, counts, clip clock) and `video/tracks.ts` (track drawing). New colors under Admin, Map and data colors, TV Social videos: tornado season.
- A7 Z2 video 21 done (Jay's Social Corner only): "Breaking Warning Card" (`WarningCard.tsx`, 14 s): a red BREAKING banner slams in, the map drops from the whole country onto the live warning's own shape with its counties and cities, the cities in its path light up one by one, and the card names the event, the time it runs until, the time left and what to do. Picks the most dangerous live warning the map can show, or a chosen kind (tornado, severe thunderstorm, flash flood, any storm warning); a zone warning outlines its state and says "parts of". Reads `/api/warnings` live; a quiet sky shows an honest empty screen. New colors under Admin, Map and data colors, TV Social videos: breaking warning.
- A7 Z2 video 17 done (Jay's Social Corner only): "Tonight's Sunset Score" (`SunsetScore.tsx`, 14 s, pick any place): a time lapse of the sky the forecast says is coming, the sun sliding down through soft high streaks, mid puffs and low cloud at the amounts the model gives for sunset, over a pine line, painted in the colors the score predicts (grey for a dull one, magenta and orange for a great one). A ring counts the score up with the verdict, four meters (clouds to light up, low cloud clear, clear horizon, dry air) and a plate with where to look, when to be out and when golden hour starts. Uses the Extras sunset engine's own factors; after sunset it shows tomorrow's. New `video/skyart.ts` (clouds, streaks, pines) and `video/skydata.ts` (sky feed, tonight's hours, sunset factors).
- A7 Z2 video 18 done (Jay's Social Corner only): "Stargazing Tonight" (`Stargazing.tsx`, 16 s, pick any place): the night sky as a time lapse from the evening's sunset to the best moment of the night. Stars (`video/night.ts`) show only down to the faintest the sky can give (darkness, air, moon glare and cloud, the same factors as the Star Gazing page), the Milky Way appears on a clean dark moonless sky, shooting stars cross on clear nights, the moon is drawn in its true phase and place, forecast cloud drifts across, and the planets that are up are named. A ring counts up the night's score (best two dark hours) with the band, four meters, an hour by hour chart with the best window marked and a moving time marker, and a list of the planets and moon with how high and where. Same score and bands as the Star Gazing page. Tests in `tests/sky-video.test.ts`.
- A7 Z2 video 14 done (Jay's Social Corner only): "Hurricane Track and Cone" (`HurricaneCone.tsx`, 18 s, pick a storm id and a forecast time or let it choose): a storm's National Hurricane Center forecast drawn the way NHC draws it (the cone is the union of NHC's own 2 in 3 probability circles, 2026 radii, along a smooth curve through the forecast points, grown out hour by hour with each forecast point and its wind popping as the cone reaches it), then the storm's real track (HURDAT/ATCF best track) drawn over it with every forecast point checked against where the center really was (green inside the cone, red outside, miles off) and a verdict plate (points inside the cone, average miss, forecast peak against real peak). With no storm picked it takes the strongest active storm's newest forecast, else the strongest Atlantic hurricane of the newest season with one, using the forecast made about three and a half days before its peak. A storm still going has no real track yet, so a storm marker rides the forecast line instead. Numbers: `src/lib/tropical/clip.ts` (tests in `tests/tropical-clip.test.ts`), data: `/api/tropical/clip`; land: `public/maps/basin-land.json` (Natural Earth 50m, Atlantic and East Pacific, 77 KB, served from the CDN).
- A7 Z2 video 16 done (Jay's Social Corner only): "River Crest Wave" (`RiverCrest.tsx`, 16 s, pick any place): the nearest river gauges with a flood stage drawn as a ridge plot of waves (each a gauge's stage as a share of its own flood stage, the last three days observed then the official forecast, dashed), stacked with the earliest crest on top so the crest reads as one wave rolling down the page. A bright edge sweeps through time; each wave marks its crest as the edge reaches it, the part above flood stage is filled in the color of how bad it gets (the River & Flood Gauges colors), and a gauge with no forecast says so. A card gives the verdict (no flooding expected up to major flooding), the highest crest with how far above or below flood stage, and every crest's arrival time. Same gauges, stages and categories as the River & Flood Gauges page. New helpers in `video/river.ts` with tests in `tests/river-wave.test.ts`; one new color under Admin, Map and data colors, TV Social videos: river crest.
- A7 Z2 video 23 done (Jay's Social Corner only): "Forecast vs Reality" (`ForecastReality.tsx`, 18 s), a severe weather check. It takes the Storm Prediction Center's own archived Day 1 outlook for the busiest of the last seven finished days (or the newest one, an option), sweeps the risk areas across the country, pushes the camera in on where the action was, then lands every tornado, wind and hail report on the map at the minute it happened with live counts and a "when they came in" chart. Each hazard's forecast probability sits above its report count (and how many fell inside that hazard's own outlook), and a verdict (NAILED IT, SOLID CALL, PARTLY CAUGHT, A SURPRISE, MOSTLY MISSED, or QUIET, AS FORECAST) counts up the share of reports inside a risk area, with one line on what stands out (for example tornadoes reported where the tornado outlook said under 2%). New `/api/verify/severe` (SPC archive outlooks plus SPC's filtered report list, each report placed in the outlook by point in polygon), `lib/verify/severe.ts` and its tests. New colors under Admin, Map and data colors, TV Social videos: forecast vs reality.
- A7 Z2 video 12 done (Jay's Social Corner only): "Lightning Night" (`LightningNight.tsx`, 16 s): NOAA's 15 minute lightning density frames for the last few hours over the lower 48 (`/api/lightning/loop`, about 20 KB, every frame packed as sparse 2x2 maxed cells by `src/lib/lightning/loop.ts`), played as a glowing time lapse on a dark map with sparks and short bolts at the hottest cells, a clock chip, the area with lightning counting up to a night rating (QUIET, ACTIVE, BUSY, ELECTRIC), an area-every-15-minutes sparkline with a playhead and its peak, and a "where it was worst" top three with numbered map markers. Colors editable under `tv:vl:*`. Tests: `tests/lightning-loop.test.ts`. Free limits: one cached read (5 minutes) of NOAA's public service, nothing stored.
- Free limits (owner, 2026-12-12, before the next video): Vercel's Functions Storage email led to excluding sharp from every function bundle, previews off, a CI budget (`npm run bundle:budget`), a quieter Social Corner (hourly safety-net schedule, no polling from a hidden tab, ffmpeg `medium`) and a **Keep for later** button on finished Social Corner files (up to 400 MB in all, then the two hour clock for the rest). The free-limit rule is Weather AGENTS rule 13; numbers in `docs/11-FREE-TIER-AUDIT.md`.
- A7 Z2 video 05 done (Jay's Social Corner only): "On This Day Storm" (`OnThisDayStorm.tsx`, 18 s): the storm NOAA's records feature for today's date (`/api/history/day`, about 2 to 12 KB, read from the stored `history_days` row by `src/lib/history/clip.ts`; any date with `?md=MM-DD`). The year spins back from the first on record to the event's year on a timeline of every year's count (tornadoes, or landfalls for a hurricane), the camera settles on the event, and its tornado tracks (Season EF colors, strongest ringed) or hurricane path (strength colors, spinning eye, landfall ping) or wind and hail reports draw on from west to east, then a card names the storm with one line and NOAA's facts. Words come out without dashes. Colors editable under `tv:vo:*`. Tests: `tests/history-clip.test.ts`. Free limits: one cached read (1 hour) of a stored row, nothing new stored.
- Faster Social Corner renders (owner, 2026-12-12): a Social Corner video (scene id `vid-...`) is now drawn by three browsers at once, each its own run of frames (`scripts/social/capture.mjs`, `lib.mjs` `shardsOf`/`rangesOf`; the page takes `from` and `to` frames and jumps its clock with `seek`, `src/features/tv/capture.ts`, `src/features/social/make.ts`). Every other screen keeps one browser. Free limits: the Weather repo is public (Actions minutes are free) and a job's running time drops, so a private repo would use fewer minutes; three page loads per job instead of one; nothing more stored.
- A7 Z2 video 04 done (Jay's Social Corner only): "Outbreak Track Draw-On" (`OutbreakDrawOn.tsx`, 16 s, option: season): the year's busiest tornado day (`video/outbreak.ts`), zoomed in. Every track is drawn on along its real survey path (`video/outbreak.ts` `polysOf`/`partOf`), west to east, in its strength color with a bright head and a ring for the strong ones, while the camera follows the front of the outbreak east and pulls back to the whole day at the end; a tally by strength fills as the tracks land, and the last card gives the strongest, the longest track, lives lost, injured and the states. Colors: Season EF colors and `tv:vb:gold`. Tests: `tests/outbreak.test.ts`. Free limits: the same cached season read as the other season videos, nothing stored.
- Social Corner fixes (owner, 2026-12-12): Week Ahead no longer shows a map behind it; Warning Counter PDS and Emergency tags move off the dots and keep a leader line; renders use one browser by default (measured faster on the runner). Also done: Three Day Severe Risk by hazard (tornado, hail, wind: likelihood then intensity, Day 3 combined), On This Day tracks draw while the year spins, Outbreak Track Draw-On gains the 1974 and 2011 Super Outbreaks (checked against SPC's database). This Week's Highs cards now follow the map (pan, zoom, tilt) and hang above their cities, with a 3D tilt camera option. New Social Corner video "Wave Forecast 3D" (`vid-waves-3d`): the WaveWatch III heights as a 3D sea block, rising with the forecast, a slowly turning camera, a column of light on the biggest wave, the same panel and clock as the flat video (drawn with the 2D canvas in `video/sea3d.ts`, no new dependency; the note on screen says the height is exaggerated and the ripples are for look only).
- Data fix (owner, 2026-12-12): the season videos (Season Race, Season Wrapped, Outbreak Draw-On) counted the NWS damage survey, which misses a fifth or more of Plains tornadoes, and said Illinois led in 2024 and 2025 (SPC: Oklahoma 151, Texas 125). They now read `/api/history/season`: SPC's own database for a finished year (state, strength, deaths, injuries identical to SPC for 2024 and 2025, real paths borrowed from the survey), and for the year in progress the survey plus SPC's preliminary reports, labelled preliminary ("SPC preliminary", "LEADS ... SO FAR"). Each video opens with its source. Tests: `tests/spc-tornado.test.ts`. A full data audit of every other statistic follows (agents' findings are fixed one by one below).
