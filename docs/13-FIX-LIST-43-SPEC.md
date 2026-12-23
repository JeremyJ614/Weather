# Fix lists #42 + #43: full build spec

This file is enough on its own to build everything the owner approved in review lists #42 and #43,
in order, with no other context. Owner review pages: #42 https://claude.ai/artifact/8HEBZr69fxFBs3wTKWDAmk,
#43 https://claude.ai/artifact/7pKm4qzrRngHmXTx7wR2bW. Working prototypes (real data, tested) are in
`docs/prototypes/fix43/` (see its README). Port them; don't redesign them.

## 0. Rules that apply to every phase

- Read `AGENTS.md` first. Next.js 16.3 has breaking changes: read `node_modules/next/dist/docs/` before writing routes.
- **Free only.** No paid plan or paid API. Every feature lists its budget. Honor the free tiers in §0.3.
- **Colors:** every map, data or globe color goes through `pick(colors, key, default)`
  (`src/lib/colors/pick.ts`) and is listed in a group in `src/lib/colors/registry.ts`, with a preview in
  `src/app/admin/colors/Preview.tsx` when a map draws it. `tests/color-registry.test.ts` must pass.
- **Theme:** dark surfaces. The theme primary (`--lit`/accent) is text, outline and glow, never a fill.
  No component branches on the active theme.
- **Motion:** animate only `transform`/`opacity` in CSS. Respect `prefers-reduced-motion` and the device
  tier (`src/lib/device/tier.ts`, `document.documentElement.dataset.tier` = high|mid|low).
- **Secrets:** server-only env vars. Never `NEXT_PUBLIC_` a secret and never commit one. The only public
  key is `NEXT_PUBLIC_MAPBOX_TOKEN` (a `pk.` token).
- **Mapbox ToS:** keep the Mapbox logo and attribution visible in the app (the prototypes hide them only for stills).
- **No placeholders/mock data.** When a feed is down, show an honest "data unavailable" state.
- **RLS on every new table.** Write `select` policies per key/table; writes go through the service role
  or `can_admin('<module>')`. Run SQL through the Supabase Management API with the access token
  (owner standing order: don't prompt). Never print the token.
- **After each phase:** `npm run verify` (typecheck, lint, format, test, build, budget), plus a Playwright
  check at 412×915 (zero console errors, `scrollWidth - innerWidth === 0`). Log every bug in
  `docs/05-BUILDPLAN.md` §10, update `BUILD_STATUS.md`, commit and push to `ccr-947b5e18-ihufs8`,
  keep the PR open, then start the next phase.

### 0.1 Existing pieces to reuse (don't duplicate)

| Need | Use |
|---|---|
| Every map | `src/features/map/WeatherMap.tsx` (Mapbox first, MapLibre fallback; `onReady({map, provider})`) |
| Mapbox budget | `claimMapbox()` in `src/features/map/provider.ts` (RPC `count_map_load`, 50k/month) |
| Settings store | `app_config` table (key → jsonb). Pattern: `src/lib/colors/server.ts` (`getColors`, cache tag) |
| Colors | `src/lib/colors/{pick,registry,server}.ts`, Admin → Map & data colors |
| Daily data without deploys | `.github/workflows/data.yml` → `data` branch, read via `src/lib/data/branch.ts` (jsDelivr pinned by `latest.json`; 20 MB/file, 50 MB/ref) |
| Heavy scheduled jobs | `.github/workflows/jobs.yml` (Actions → Vercel relay `/api/jobs/sb` via OIDC) |
| AI | `src/lib/ai/gemini.ts` (model chain with waits) |
| Places | `usePlaces()` (`src/features/location/usePlaces`) → `active.lat/lon` |
| Share | `src/features/share/*` (CardButtons, MotionShare, card.ts, motion.ts) |
| Tabs/hero | `HomeTabs` subtabs + `PageHero`, `Card`/`.panel`, `Beam` |
| Admin guard | `requireAdmin("<module>")` (`src/lib/auth/admin-guard`) + `can_admin()` in SQL |
| Engines | `src/lib/engines/*`, `src/features/engines/EnginesTab.tsx`, `/api/cron/engine-verify` |
| Tropical | `src/lib/tropical/atcf.ts` (`ROSTER`), `src/features/tropical/ModelBattle.tsx` (Model Tracks tab) |
| Nowcast | `src/features/models/Nowcast.tsx` (RadarView model tab `"now"`) |

### 0.2 New env vars (server-only unless noted)

| Name | What | Where it comes from |
|---|---|---|
| `OPENROUTER_API_KEY` | OpenRouter (free models only) | account details file |
| `GEMINI_NOWCAST_KEY` | Gemini key for the NowCast second opinion | owner sends a new key |
| `PIRATE_WEATHER_KEY` | Pirate Weather (10k calls/month free) | owner creates at pirateweather.net |
| `GITHUB_DISPATCH_TOKEN` | fine-grained PAT, repo `JeremyJ614/Weather`, Actions: read/write or Contents: read/write (either one works, since 2026-12-23). Lets Vercel start StormScope/HQ-share workflows | owner creates. Without it, requests queue and the next scheduled jobs run picks them up |

Add each to Vercel (Production + Preview) and, where a workflow needs it, to GitHub Actions secrets.
Add each to `docs/05-BUILDPLAN.md` §9 "Waiting on the owner" until it is set.

### 0.3 Free-tier budget (the whole list together)

| Service | Free limit | What this list adds | Guard |
|---|---|---|---|
| Mapbox | 50k map loads/month (tiles included) | new styles reuse the same loads; TV = 1 load per session; Panorama only when in view | existing counter → MapLibre fallback |
| Vercel Hobby | 100 GB/month bandwidth | small JSON only; big files go via jsDelivr/Supabase/NOAA/NASA direct | `Cache-Control: s-maxage` on every new API |
| GitHub Actions | unlimited (public repo) | StormScope builds, MRMS 3D, rotation tracks, jet winds, HQ shares, SEO | concurrency groups; run only during active weather |
| jsDelivr | 20 MB/file, 50 MB/ref | `data`, `scope/<event>`, `scope-live`, `mrms3d` branches | each branch < 45 MB, force-pushed single commit for live branches |
| Supabase free | 1 GB storage, 5 GB egress | tables (KBs), HQ shares bucket (auto-delete after 24 h) | cleanup job |
| OpenRouter free | 20 req/min, 50 req/day (no credit) | copilot (owner only), SEO (≤ 30/day), NowCast fallback | daily counter in `ai_usage`, hard stop at 45 |
| Gemini free | per-model quotas | NowCast opinion | cache 1 per grid cell per model hour |
| Pirate Weather | 10k calls/month | 25 towns × 1/day = 750 | — |
| Open-Meteo | free non-commercial (already used) | ensemble, flood, previous-runs | server cache 1–6 h |
| ODIN, NWS, IEM, USGS, EONET, GDACS, NASA GIBS, NOAA AWS | free public | | cache 2–10 min |

## 1. Phase order

| # | Phase | Section |
|---|---|---|
| F1 | Map style system: VIP Gold, Satellite 3D, Dot Matrix, Night Lights, GOES; globe view toggle; Admin → Maps | §2 |
| F2 | Satellite Studio page + GOES "Readable" | §3 |
| F3 | StormSync Panorama hero (homepage) | §4 |
| F4 | Globe engine: Planet Pulse, Jet Stream, Map Globe, Merged, Storm Season; Admin → Globes | §5 |
| F5 | Power Outage Map (Hazards & Droughts tab 2) | §6 |
| F6 | GloFAS River Outlook (Flooding Outlook) | §7 |
| F7 | Ensemble plumes (Dashboard + NowCast bottom) | §8 |
| F8 | AI layer (OpenRouter free + Gemini fallback router) + NowCast redesign + second opinion | §9 |
| F9 | SEO copy job + Admin Copilot (OpenRouter free primary) | §10 |
| F10 | Pirate Weather forecast-engines report card | §11 |
| F11 | Rotation Tracks overlay (Radar) | §12 |
| F12 | StormScope viewer + /stormscope (History with El Reno 2013) | §13 |
| F13 | StormScope pipeline: Actions builds, Live (warning-triggered), Owner Lab | §14 |
| F14 | National 3D Radar (MRMS 3D): Radar "3D" button + StormScope landing | §15 |
| F15 | Model Spaghetti Lab (Tropical → Model Tracks) | §16 |
| F16 | High-quality shares (Cartopy picture, HQ GIF, HQ MP4) | §17 |
| F17 | Weather Center TV (/tv) | §18 |
| F18 | AR Storm View | §19 |
| F19 | Sweep: every touched page at 412×915 and 1280×860, BUILD_STATUS, bug log | — |

Out of scope (owner skipped): Stadia isochrones/routes, RadrView on Railway, wind-particle map layer, Py-ART
TDS on live radar (Actions), Contour Lines map, Visual Crossing, MapTiler, DocHost, TanStack, Zustand, s3fs,
Figma MCP, Next-Hour Rain, Hail Swath, Watch Box Explainer, Heat Safety, Storm Reports Live Map, Road Ice,
Lightning Distance Timer, Damage Survey, Fog, Snow Squall. Still undecided (don't build): Signature map,
Lit Relief, Radar Time Machine, Debris Signature Alerts, Radar Cross-Section, AtticRadar, xarray, Pillow
(Pillow only inside jobs if needed).

---

## 2. F1 Map style system

### 2.1 Files
- `src/features/map/styles/index.ts`: `export type StyleId = "vip-gold" | "satellite-3d" | "satellite-night" | "dot-matrix" | "night-lights" | "goes" | "classic"`; `STYLE_META` (label, description, needs3d, mapbox-only flags);
  `buildStyle(id, provider, colors, opts) → StyleSpecification` where `opts = { terrain?: boolean, readable?: boolean, accent?: string, labels?: boolean }`.
- `styles/vip.ts`, `styles/satellite.ts`, `styles/dots.ts`, `styles/lights.ts`, `styles/goes.ts`, `styles/shared.ts` (borders, glow, labels, fog), `styles/maplibre.ts` (fallback equivalents).
- `src/lib/map/settings.ts` (types, `cleanMapSettings`, `styleFor`, `MAP_PAGES`) + `src/lib/map/settings-server.ts` (`getMapConfig()`: settings + `map:` color overrides, cache tags `map-settings` + colors). The root layout writes them as JSON into `<script id="sswx-map-config">` (no JS on pages without maps); `src/features/map/config.ts` reads it. Style builders and the basemap runtime load lazily (`src/features/map/runtime.ts`) to stay inside the 170 kB route budget.
- Built (F1): `styles/{types,palette,mapbox,maplibre,dots,index}.ts`, `basemap.ts` (page layers go under `DATA_ANCHOR`; style swaps keep page sources/layers/images), `StylePicker.tsx`, Admin → Maps (`src/app/admin/maps`), migration `20261130020000_map_settings.sql`, `scripts/maps/dot_grid.py` → `public/maps/dots/` (served without the sign-in gate: `maps/` is in the proxy matcher's exclusions), tests `tests/map-styles.test.ts` (every style validated against both libraries' style specs).
- `WeatherMap` gets `page?: string` (page id = nav slug, sub-tab as `slug:tab`, e.g. `hazards-droughts:outages`) and `style?: StyleId` (forced). Resolution: `style` prop → `settings.pages[page]` → `settings.default` → `"vip-gold"`. Pages keep adding their own layers in `onReady`; insert data layers **below** the `"labels-anchor"` layer id that every style exposes (an empty `background`-free `symbol` placeholder or the first label layer), so labels stay on top.
- A small style picker button (Layers icon) on every WeatherMap (bottom-right, above attribution): lists the styles; the viewer's pick is saved per page in `localStorage` (`sswx-map-style:<page>`, try/catch). Admin default and per-page settings set the starting style.
- Globe toggle (#42 "Globe view option on maps"): a "Globe" chip in the same menu. Mapbox: `map.setProjection("globe")`/`"mercator"`; MapLibre: `map.setProjection({ type: "globe" | "mercator" })`. Fog/sky comes from the style. Off on `tier=low`.

### 2.2 VIP Gold (`vip-gold`, the default; "Dashboard quality" in VIP colors)
Port `docs/prototypes/fix43/web/pro.html` style `vip` exactly. Sources:
`mb` vector `mapbox://mapbox.mapbox-streets-v8,mapbox.country-boundaries-v1,mapbox.mapbox-terrain-v2`;
`dem` raster-dem `mapbox://mapbox.mapbox-terrain-dem-v1` (tileSize 512, maxzoom 14);
`elev` raster Terrarium `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png` (256, maxzoom 13);
glyphs `mapbox://fonts/mapbox/{fontstack}/{range}.pbf`.
Layers in order:
1. `bg` background `map.vip.land` `#0c0e1a`.
2. `hypso` raster on `elev`: `raster-color` interpolate on `raster-value` with stops (meters → color, keys `map.vip.hypso0..8`):
   -50 `#0c0e1a`, 150 `#10142a`, 500 `#161d3a`, 1000 `#20294c`, 1600 `#313d66`, 2300 `#56648c`, 2900 `#97a3c2`, 3400 `#d8deef`, 3900 `#ffffff`;
   `raster-color-mix [65280, 255, 0.00390625, -32768]`, `raster-color-range [-50, 3900]`, `raster-resampling linear`.
3. `relief-wide` hillshade (only when not 3D) maxzoom 7, exaggeration interp zoom 2→1, 6.5→0, direction 300, anchor map, shadow `rgba(0,0,0,0.85)`, highlight `map.vip.highlight` `rgba(255,236,200,0.30)`, accent transparent.
4. Three hillshade lights (anchor map; `hillshade-exaggeration` must be ≤ 1): ex = 0.75 (0.55 in 3D)
   dir 315 shadow `rgba(0,0,0,0.80)` highlight = highlight accent `#121732` ex;
   dir 200 shadow `rgba(0,0,0,0.30)` highlight/accent transparent ex×0.6;
   dir 60 shadow `rgba(0,0,0,0.18)` highlight `rgba(255,255,255,0.05)` ex×0.4.
5. `water` fill `water` `map.vip.water` `#04050b`.
6. `mask` fill `country_boundaries` non-US (worldview US) `#04050a` opacity 0.5.
7. 3D only: `rivers3d` line `waterway` `#04050b` width z8 1 → z13 3.
8. *(page data layers go here)*
9. `county` line admin_level 2 US, minzoom 5, `rgba(accent,0.12)` 0.5 px.
10. `state` line admin_level 1 US `rgba(#cdbf9a,0.62)` width z3 0.6, z8 1.3, z12 2.
11. `nation` line admin_level 0 non-maritime `rgba(#f1e5c8,0.7)` z3 0.8, z8 1.6.
12. `coast-glow` line on US `country_boundaries` polygon: accent, opacity 0.55, width z2 3, z4 5, z8 9, blur z2 2.5, z4 4, z8 8.
13. `coast` line accent, width z2 0.6, z4 0.9, z10 1.6, opacity 0.95.
14. Labels `place_label` city/town/village, US, by `symbolrank`: tiers (z0–6 rank ≤ 8, z6–9 ≤ 12, z9+ ≤ 16); font `DIN Pro Medium`; size z3 11, z8 13, z13 16; color cream `#f1e5c8`; halo `#07080e` 1.5 blur 0.4; padding 12; sort key symbolrank.
Fog: color `#0b0c14`, high `#1b1e33`, space `#02030a`, horizon-blend 0.06 (3D 0.1), star-intensity 0.32.
3D (`opts.terrain`): `setTerrain({ source: "dem3d", exaggeration: 1.45 })` with a separate `dem3d` source; maxPitch 85; off on `tier=low`.
`opts.accent`: when Admin → Maps "follow theme accent" is on for this style, the accent keys take the theme's `--accent` value (read the computed CSS var, no branching on the theme id).

### 2.3 Satellite 3D (`satellite-3d`) and night tint (`satellite-night`)
`sat` raster `mapbox://mapbox.satellite` (512). `satellite-3d`: contrast 0.05; terrain on by default (exaggeration 1.45).
`satellite-night` (the dark-theme blend): brightness-max 0.62, saturation −0.35, contrast 0.18, hue-rotate 6.
No water/mask layers. State lines `rgba(255,240,210,0.6)`, coast glow opacity 0.35. Same labels.
MapLibre fallback: Esri World Imagery (already in `src/features/replay/map/styles.ts`), with its attribution.

### 2.4 Dot Matrix (`dot-matrix`)
Equal-area dot grid (EPSG:5070) carrying elevation `e` (m). Build with `scripts/maps/dot_grid.py` (port `prototypes/fix43/tools/terrain_vec.py`): sample Terrarium DEM at each dot.
Levels: 30 km (whole US incl. AK/HI, z < 4.5), 14 km (z 4.5–6.5), 7 km chunks per 5°×5° (z ≥ 6.5, loaded when in view).
Files: `public/maps/dots/30.json`, `14.json`, `7/<lon>_<lat>.json` as `[[lon*100|0, lat*100|0, e/10|0], …]` (decode to GeoJSON client-side).
Layer: `circle` radius z3 1.6, z5 2.35, z7 2.8; color interpolate `e`: 0 `#34364c`, 400 `#4a4c6c`, 1200 `#77739f`, 2000 `#a89ad8`, 2800 accent, 3600 `#ffffff` (keys `map.dots.*`); opacity 0.95.
Background `#11121a`, land `#14151e`, neighbors at 0.35 opacity, state lines `rgba(255,255,255,0.14)`, white city dots (r 3, stroke bg 1.5) + labels. In 3D: dotted contour lines (`contour` source-layer, accent 0.5, dasharray [0.1, 2.2], round caps).

### 2.5 Night Lights (`night-lights`)
NASA Black Marble `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png` (256, maxzoom 8, ~500 m/pixel: crisp to state zoom).
Mapbox: `raster-color` on luminance: `raster-color-mix [0.3, 0.59, 0.11, 0]`, range [0,1], stops 0 transparent, 0.12 transparent, 0.25 `rgba(accent,0.35)`, 0.55 `rgba(accent,0.85)`, 0.9 `#ffffff`. Background `#07070c`, land `#121220`, non-US mask at 0.72.
MapLibre fallback (no `raster-color`): same tiles with `raster-saturation -1`, `raster-brightness-max 0.9`, then an accent-tinted `fill` on land at low opacity.

### 2.6 GOES (`goes`)
NASA GIBS GOES-East tiles (no egress for us): `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/<LAYER>/default/<TIME>/GoogleMapsCompatible_Level7/{z}/{y}/{x}.png`, where `<TIME>` = `default` (latest) or an ISO time on a 10-minute step (`2026-11-29T23:50:00Z`), maxzoom 7. Layers: `GOES-East_ABI_GeoColor` (default), `GOES-East_ABI_Band2_Red_Visible_1km`, `GOES-East_ABI_Band13_Clean_Infrared`, `GOES-East_ABI_Air_Mass`, `GOES-East_ABI_Dust`, `GOES-East_ABI_FireTemp`.
Background `#020305`. **Readable** toggle (`opts.readable`, default on when the page adds data layers): GOES raster brightness-max 0.5, saturation −0.6, contrast 0.1; raster overlays (radar) get a dark halo copy drawn first (same image source, `raster-brightness-max 0`, opacity 0.55; the job/API can also ship a pre-blurred `*_halo.png`); vector overlays get a black casing (7 px, opacity 0.75, blur 1.5) under their lines; SPC fills at 0.32.

### 2.7 MapLibre fallback (`styles/maplibre.ts`)
OpenFreeMap vector (`https://tiles.openfreemap.org/planet`, OpenMapTiles schema: `water`, `boundary` admin_level 2/4, `place`, `waterway`), glyphs `https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf` (`Noto Sans Regular`).
Relief: Terrarium raster-dem (`encoding: "terrarium"`) with `color-relief` layer (`color-relief-color` interpolate on `["elevation"]`, same hypso stops) + `hillshade` with `hillshade-method: "multidirectional"` and the three directions/colors above. Terrain: `setTerrain({ source, exaggeration: 1.45 })`. Coast glow from `boundary` admin_level 2 + water outline. Same colors through `pick`.

### 2.8 Admin → Maps (`/admin/maps`, module `maps`)
- `app_config` key `map_settings`: `{ "v": 1, "default": StyleId, "pages": { "<pageId>": StyleId }, "accent": { "<StyleId>": boolean } }`.
- Migration: insert the key `{"v":1,"default":"vip-gold","pages":{},"accent":{}}`; policy `select to anon, authenticated using (key = 'map_settings')`; update policy with `can_admin('maps')`. Add `maps` to the admin modules list (`src/lib/admin/*`, next to `colors`).
- Page: "App default map" select (with a live mini preview `WeatherMap` at 412-wide), a list of every page that renders `WeatherMap` (generate the list from a `MAP_PAGES` constant: id + label; add an entry whenever a page gets a map) with "Use default" or a style, a "Reset all to default" button, per-style "Follow the theme accent" switches, and a link to each style's color group in Map & data colors.
- Server action saves, then `revalidateTag("map-settings")`.
- Registry groups: `map-vip`, `map-sat`, `map-dots`, `map-lights`, `map-goes` (each stop, border, glow, label, water, fog color as its own key). `Preview.tsx` draws each with a tiny Mapbox/MapLibre map or a swatch strip.

Acceptance: every existing WeatherMap page loads VIP Gold by default with its data on top, labels above data, no console errors; the style picker and globe chip work at 412×915; MapLibre fallback (force via `?maplibre=1` dev flag) looks equivalent.

---

## 3. F2 Satellite Studio (`/satellite-studio`, nav group with Radar & Model Runs, icon `Satellite`)
- Top: `WeatherMap page="satellite-studio" style="goes"`. Product chips = the 6 GIBS layers in §2.6.
- Time loop: last 2 h at 10-min steps (12 frames), play/pause, scrubber, speed. Frame `t_i = floor((now − 20 min)/10 min)·10 min − i·10 min`. Preload each frame's tiles as separate raster sources; swap `raster-opacity` (0/1) per frame, never rebuild the style. Low tier: 6 frames.
- Overlays (checkboxes): Radar (IEM n0q composite, already in `src/lib/radar/products.ts`), SPC Day 1, warnings, state lines. "Readable" switch (on when any overlay is on).
- "More bands" section: NOAA STAR CDN still images (no map), `https://cdn.star.nesdis.noaa.gov/GOES19/ABI/CONUS/<PRODUCT>/1250x750.jpg` for bands 01–16 and RGBs (`GEOCOLOR`, `AirMass`, `Sandwich`, `DayNightCloudMicroCombo`, `FireTemperature`, `Dust`); a short "what this band shows" line each (store in `src/lib/sat/bands.ts`). Hot-linked: no egress for us. Note: the sandbox test browser gets 403 from NOAA image hosts; real browsers are fine (BUILD_STATUS sandbox note).
- Share: existing map Share/Download.

## 4. F3 StormSync Panorama (homepage hero)
- Component `src/features/map/Panorama.tsx`, mounted on the homepage under the hero, created only when scrolled into view (IntersectionObserver, rootMargin 200 px) so it doesn't cost a map load per visit.
- Style = VIP Gold + Black Marble gold glow (`hero` in pro.html: stops 0 transparent, 0.14 transparent, 0.3 `rgba(accent,0.45)`, 0.6 `rgba(#ffe3a3,0.9)`, 1 `#ffffff`) + live radar (IEM n0q image source over bbox [-126,24,-66,50]) + SPC Day 1 (fill 0.08, glow line width 12 blur 9 opacity 0.7, line 2.6 px, TSTM dashed `#9be3a6`).
- Camera: center [-93.5, 36.4], zoom 4.05 (phone: 3.3), pitch 58, bearing −14; terrain exaggeration 7 (phone 5, high tier 9); fog with stars 0.32.
- Slow orbit: `bearing += 2°/s` via `requestAnimationFrame` + `map.rotateTo`, paused when offscreen/hidden, on touch, or with reduced motion. Tier low: static (pitch 0, no terrain, no orbit).
- Storm days (SSWXCon ≥ 3, from `/api/sswxcon`): fly to the highest SPC risk centroid at zoom 5.35, pitch 62.
- Caption chip: "Live radar · SPC Day 1 · <time>".

---

## 5. F4 Globes

### 5.1 Engine
Port `docs/prototypes/fix43/site43/globe2.js` (`window.WCGlobe2(el, o)`) to `src/features/globe/Globe.tsx` + `engine.ts` (three r184, ES module, dynamic import).
Options: `look: "dots" | "map" | "merge"`, `concept: "pulse" | "jet" | "tracks" | "none"`, `labels: boolean`, `level` (jet), `autoRotate`.
- Dots look: Fibonacci-sphere land dots (`public/globe/land_dots.json`, from the prototype), fresnel atmosphere, real subsolar point lighting (day/night terminator).
- Map look: equirectangular `public/globe/world_vip.webp` (Mapbox VIP render, from the prototype) on the sphere.
- Merge: map texture dimmed + dots on top.
- Labels: HTML labels with screen-space collision boxes; states at camera distance 1.6–3.3; cities by population vs distance (`public/globe/mapinfo.json`).
- Pointer: drag rotate (inertia), pinch/wheel zoom (dist 1.35–4), double-tap reset; pauses auto-rotate 6 s after touch.
- Performance: `pixelRatio = min(devicePixelRatio, tier high 2 / mid 1.5 / low 1)`; particles high 6000 / mid 3000 / low 1200; render only when visible (IntersectionObserver + `visibilitychange`); dispose on unmount.

### 5.2 The five globes (GlobeId)
| GlobeId | Name | Data | Notes |
|---|---|---|---|
| `pulse` | Planet Pulse (= #42 "Live Hazard Globe") | `/api/globe/hazards` (new): USGS `https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson`, EONET `https://eonet.gsfc.nasa.gov/api/v3/events?status=open&days=30`, GDACS `https://www.gdacs.org/gdacsapi/api/events/geteventlist/MAP?eventtype=<EQ|TC|FL|VO|DR|WF>` (one call per type; it needs `eventtype`) | pulsing rings sized by severity; tap → card (title, time, magnitude/alert, source link). Cache `s-maxage=600` |
| `jet` | Jet Stream | `globe/winds.json` on the `data` branch: GFS 1° u/v at 250, 500, 850 mb and 10 m, from NOMADS `filter_gfs_1p00.pl` (`var_UGRD`,`var_VGRD`, levels), built every 6 h by data.yml (new step `scripts/globe_winds.py`, 4 levels × 360×181 × int8 m/s → ~350 KB) | particle trails colored by speed; level chips 250/500/850/Surface; thresholds (m/s) jet [20,40,60,80], mid [10,20,30,45], low [5,12,20,30], sfc [3,7,11,16] |
| `map` | Map Globe | world_vip.webp + mapinfo labels | informational: states, capitals, big cities, oceans |
| `merge` | Merged | dots + map | any concept on top |
| `season` | Storm Season | existing History Globe tracks (`tracks/storms.json` on `data`) + active NHC storms | tracks colored by Saffir-Simpson (existing tropical colors) |

Pulse colors (registry group `globe-pulse`, editable): EQ `#ffb020`, WF `#ff3b30`, FL `#2f9bff`, DR `#c9935a`, ICE `#a8f0ff`, TC `#c27bff`, VO `#ff4fa3`. Jet speed ramps: group `globe-jet` (4 stops per level).

### 5.3 Admin → Globes (`/admin/globes`, module `maps`)
`app_config` key `globe_settings`: `{ "v": 1, "slots": { "<slot>": { "globe": GlobeId | "none", "look": "dots"|"map"|"merge" } } }`.
Slots and defaults: `earth-watch` → pulse/dots, `weather-patterns` → jet/dots, `tropical-outlook` → season/merge, `homepage` → none, `tv` → pulse/dots.
Each slot page renders `<GlobeSlot slot="…">` which reads settings (server, cache tag `globe-settings`) and shows nothing for `none`. Same RLS pattern as `map_settings`. Admin page: one row per slot (globe select + look select + live preview).

---

## 6. F5 Power Outage Map (Hazards & Droughts → tab 2 "Power Outages")
Tab order becomes: Hazards Map, **Power Outages**, Drought Monitor, Drought Outlook, Ohio.
- Data: DOE ODIN (Oak Ridge): `https://odin.ornl.gov/odi/map?scale=COUNTY` → county polygons with `metersOut`, `metersServed`, `utilityName`, `precisionLabel`, update time. Higher detail when zoomed: `scale=H3_MEDIUM` (z ≥ 7) and `H3_HIGH` (z ≥ 9). `https://odin.ornl.gov/odi/status` for the reporting-utility count.
- API `src/app/api/outages/route.ts?scale=COUNTY|H3_MEDIUM|H3_HIGH`: fetch, simplify geometry (tolerance 0.005° county, 0 for H3), keep only fields used, add `pct = out/served`, aggregate multiple utilities per area into `utilities: [{name, out, served}]`; `Cache-Control: s-maxage=600, stale-while-revalidate=1200`. Return `{ updated, reporting, areas: FeatureCollection }`.
- Map (`WeatherMap page="hazards-droughts:outages"`): fill by pct (registry group `outage`: 0–1% `#3a2d10` α0.35, 1–5% `#7a5a14`, 5–15% `#d9a43a`, 15–40% `#ff7a3d`, 40%+ `#ff3b30`), plus the outline the owner asked for: a lit outline around every area with power out (line color = fill color, width 1.6) and a glow under it (width 8, blur 6, opacity 0.6). Counties with no reporting utility: not drawn (legend says so).
- Tap an area → bottom sheet: county/area name + state, customers out / served (%), each utility's numbers, precision label, "Updated N min ago", source "DOE ODIN". Desktop: popup.
- Above the map: total customers out nationally, number of reporting utilities, top 5 counties list (tap → fly to).
- Honest note under the legend: "Only utilities that report to ODIN are shown (N right now). Others show no data, not zero."
Acceptance: polygons outline and fill, tap sheet works at 412×915, cached API, colors in registry + preview.

## 7. F6 GloFAS River Outlook (Flooding Outlook → new tab "River Outlook")
- API `src/app/api/glofas/route.ts?lat&lon`: Open-Meteo flood API `https://flood-api.open-meteo.com/v1/flood?latitude=..&longitude=..&daily=river_discharge,river_discharge_mean,river_discharge_median,river_discharge_max,river_discharge_min,river_discharge_p25,river_discharge_p75&past_days=60&forecast_days=30&ensemble=false` (cache 6 h).
- Tab: chart (canvas) of the nearest river cell to the saved place: past 60 days solid, next 30 days median line with p25–p75 band and min–max band, a dashed "normal for the date" line (climatology mean), a "today" marker. Units m³/s and ft³/s toggle. Headline: "Heading above normal" when the forecast median exceeds 1.5× normal within 7 days (or "Near normal" / "Below normal").
- Big rivers map: 40 fixed points on major rivers (`src/lib/flood/rivers.ts`: name, lat, lon), one multi-location Open-Meteo call (comma-separated coords) cached 6 h at `/api/glofas/rivers`; dots colored by forecast-peak / normal ratio (registry group `glofas`: <0.8 `#5c6a8a`, 0.8–1.2 `#8fa3c8`, 1.2–2 `#2f9bff`, 2–4 `#c27bff`, >4 `#ff4fa3`); tap → that river's chart.
- Explainer line: "GloFAS is the European flood model's river forecast. It's a model estimate, not an NWS river forecast."

## 8. F7 Ensemble plumes
- API `src/app/api/ensemble/route.ts?lat&lon&var=temperature_2m|precipitation`: `https://ensemble-api.open-meteo.com/v1/ensemble?latitude=..&longitude=..&hourly=temperature_2m,precipitation&models=gfs025,ecmwf_ifs025&forecast_days=10&temperature_unit=fahrenheit&precipitation_unit=inch&timezone=auto` (GFS: control + 30 members; ECMWF: control + 50). Cache 1 h. Return compact arrays (int16 ×10).
- Component `src/features/forecast/Plume.tsx` (canvas, DPR-aware): thin member lines (ECMWF accent α0.42, GFS `plume.gfs` α0.35), bold control lines (white), mean line dashed, 10–90% shaded band, day ticks, a tap/drag crosshair readout (time, mean, range). Toggle Temperature/Precipitation (precip as cumulative). Headline "Confident through Thu, spread grows after" (first day where p90−p10 > 10 °F).
- Placements: (1) Dashboard widget `plume` "Forecast confidence", directly after `week` in `src/features/dashboard/layout.ts`; (2) bottom of the NowCast tab on Radar & Model Runs (owner note).
- Colors: registry group `plume`.

---

## 9. F8 AI layer + NowCast redesign

### 9.1 `src/lib/ai/openrouter.ts` (free models only)
- `listFree()`: GET `https://openrouter.ai/api/v1/models` (public, cached 24 h in memory + `unstable_cache`), keep ids ending `:free` whose `pricing.prompt === "0"` and `pricing.completion === "0"`.
- Preference lists (first available wins, then the next on 429/5xx/timeout):
  - `reason`: `nvidia/nemotron-3-ultra-550b-a55b:free`, `google/gemma-4-31b-it:free`, `nvidia/nemotron-3.5-super-vl:free`, any other free model with context ≥ 64k (by context length).
  - `fast`: `google/gemma-4-26b-a4b-it:free`, `nvidia/nemotron-3.5-lightning:free`, `baidu/ernie-5.5-flash-preview:free`, then `reason`.
- `chat({ task: "reason"|"fast", system, messages, maxTokens, json? })` → POST `https://openrouter.ai/api/v1/chat/completions` with `Authorization: Bearer ${OPENROUTER_API_KEY}`, `HTTP-Referer: https://weather.sswx.space`, `X-Title: StormSync Weather`. Never send a paid model id. 25 s timeout.
- Budget: table `ai_usage(day date, provider text, calls int, primary key(day, provider))`, RLS on (no public policies; service role only). Before each call increment; refuse at 45/day for `openrouter` (free limit 50/day without credit). 20 req/min: a 3.2 s minimum gap in-process.

### 9.2 Fallback router
`src/lib/ai/router.ts`: `ask({ feature, prompt, ... })`. Gemini features (everything that uses `gemini.ts` today) call Gemini first; when the whole Gemini chain fails or hits limits, call `openrouter.chat` (`fast` for short text, `reason` for analysis). Swap existing call sites to `ask()`; keep their prompts.

### 9.3 NowCast redesign (`src/features/models/Nowcast.tsx` → folder `src/features/nowcast/`)
Sections, top to bottom:
1. **Next 12 hours** (existing 15-min Open-Meteo HRRR data: rain start/stop, intensity bars, gusts, temp, lightning potential), restyled as one timeline strip.
2. **Model timeline**: HRRR (`gfs_hrrr`), NAM 3 km (`ncep_nam_conus`), GFS (`gfs_seamless`) hourly for 48 h from `https://api.open-meteo.com/v1/forecast?...&hourly=temperature_2m,precipitation,wind_gusts_10m,precipitation_probability&models=gfs_hrrr,ncep_nam_conus,gfs_seamless`. Three aligned rows per variable, the same time axis, rain bars per model.
3. **Run-to-run trend**: `https://previous-runs-api.open-meteo.com/v1/forecast?...&hourly=temperature_2m,precipitation,temperature_2m_previous_day1,precipitation_previous_day1,temperature_2m_previous_day2,precipitation_previous_day2` → "Trending wetter/drier/warmer/colder" with small sparkline.
4. **Confidence meter**: 0–100 from model spread (temp spread °F, rain timing difference h, total rain ratio), gauge with label Low/Medium/High.
5. **Why the models disagree** (second opinion): button "Explain" (auto when spread is high). Server route `src/app/api/nowcast/opinion/route.ts` builds a compact table (per model: rain start/end, total, max gust, high/low) and asks Gemini (`GEMINI_NOWCAST_KEY`, same chain as `gemini.ts`) for 3–5 plain sentences: which model to trust and why, what to watch. Fallback: OpenRouter `reason`. Cache in table `nowcast_opinions(cell text, run timestamptz, body text, model text, created_at, primary key(cell, run))` where `cell` = lat/lon rounded to 0.25° and `run` = latest HRRR hour; RLS: `select to anon, authenticated using (true)`, writes service role. Show the model used ("Explained by Gemini" / "OpenRouter (free)") and "AI explanation, check official forecasts".
6. **Ensemble plumes** (F7 component) at the bottom.
Colors: registry group `nowcast` (one color per model, confidence bands).

## 10. F9 SEO copy + Admin Copilot (OpenRouter free primary, Gemini fallback)
- **SEO**: job `/api/cron/seo-copy` (run from jobs.yml daily 09:41 UTC) writes `seo_copy(path text primary key, title text, description text, faq jsonb, model text, updated_at)` for every sitemap page (from `src/app/sitemap.ts`) and web story, oldest first, max 30 per run, refresh each path every 30 days. Prompt: page purpose + live facts the page shows; output JSON `{title ≤ 60, description ≤ 155, faq: [{q,a}] ×3}`. RLS public select, service writes. Pages use it in `generateMetadata` (fallback to the current hand-written metadata) and add the FAQ as JSON-LD via `src/lib/seo/schema.ts`. Admin → SEO list shows each path's text with "Regenerate".
- **Admin Copilot** (`/admin/copilot`, module `ops`, owner-only): a chat panel "What broke today?". The server gathers context first (last 24 h of `errors`, health checks, job runs, usage/storage numbers the admin pages already query) and sends it with the question to OpenRouter `reason` (Gemini fallback). Read-only: it never runs actions. Messages stored per admin in `copilot_messages(id, user_id, role, body, created_at)`, RLS `user_id = auth.uid()`.

## 11. F10 Pirate Weather report card (Engines tab)
- Daily job `/api/cron/forecast-verify` (jobs.yml 12:17 UTC): for 25 towns with an ASOS station (`src/lib/engines/verify-towns.ts`: name, lat, lon, station ICAO), save tomorrow's forecast from Pirate (`https://api.pirateweather.net/forecast/${PIRATE_WEATHER_KEY}/lat,lon?units=us&exclude=minutely,hourly,alerts`), Open-Meteo (`/v1/forecast?daily=temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max`) and NWS (`api.weather.gov/points` → `forecast` periods) into `forecast_picks(day, town, engine, hi, lo, rain bool, wind)`. Then score yesterday's picks against the station's measured daily values (IEM daily summary `https://mesonet.agron.iastate.edu/api/1/daily.json?station=XXX&network=<ST>_ASOS&date=YYYY-MM-DD`): hi/lo error, rain hit/miss (≥ 0.01"), wind error → `forecast_scores`. RLS: public select, service writes. Prune > 120 days.
- UI in `EnginesTab`: "Forecast engines" card: 30-day leaderboard (MAE high, MAE low, rain accuracy %, wind MAE, overall score), bias line per engine ("runs 2° warm on highs"), tap an engine → per-town table. Colors registry group `engines-forecast`.

## 12. F11 Rotation Tracks (Radar page overlay)
- Source: NOAA MRMS on AWS `noaa-mrms-pds` `CONUS/RotationTrack60min_00.50/` (also `RotationTrack240min_00.50`, `RotationTrack1440min_00.50`; ML versions `RotationTrackML*`), GRIB2 gz, every 2 min.
- Job `scripts/mrms/rotation.py` in jobs.yml every 10 min only when active (any SPC Day 1 ≥ MRGL or any severe/tornado warning; check `/api/sswxcon`): newest file per window → crop to echo bbox → encode values (s⁻¹ ×10⁴, 0 = none) as grayscale PNG + `meta.json` (bbox, scale, valid time) → force-push to branch `mrms-live` (single commit). Read via jsDelivr with the commit sha from `mrms-live/latest.json` (same pattern as `branch.ts`, new `REF`).
- Client: decode PNG to canvas, color with ramp (registry group `rotation`: 0.004 `#3b1a5a` α0, 0.006 `#8b2fc9`, 0.008 `#e040a0`, 0.01 `#ff7a50`, 0.014 `#ffe08a`, 0.02 `#ffffff`), add as image source below labels. Chips 1 h / 4 h / 24 h. Legend "Rotation tracks (MRMS): where storms rotated". Off when no data ("No rotation in the last N h").

---

## 13. F12 StormScope viewer + /stormscope
- Route `src/app/stormscope/` (nav group with Radar & Model Runs, icon `Box`), tabs **Live · History · Lab** (Lab visible to admins only; it links to Admin → StormScope Lab).
- Viewer: port `docs/prototypes/fix43/site43/stormscope2.js` (`StormScope2(el, opts)`) to `src/features/stormscope/{Viewer.tsx,engine.ts,tf.ts}`:
  three `Data3DTexture` (R8, linear filter) ray-march in a `BackSide` box (`depthTest: false`, ground plane at y −0.004), jittered start, gradient shading, two-field blend, up to 2048 steps (high tier; mid 900, low 400), fast mode (½ steps) while dragging. Camera target is a `Vector3` (normalize plain objects). Ground: Mapbox VIP Gold still of the volume bbox at the exact bbox aspect (made by the job) as a texture.
- Volume format (`manifest.json` + one PNG atlas per field): grid 240×240×64 (300 m horizontal, 250 m vertical to 16 km), uint8 with 0 = missing, linear `lo..hi` per field in the manifest; atlas = slices in 8 columns, lossless grayscale PNG. Fields: `reflectivity` (−10..75 dBZ), `cross_correlation_ratio` (0.2..1.05), `srv` (−50..50 m/s), `azshear` (−0.03..0.03 s⁻¹). Missing CC filled 0.99 and missing velocity 0 before encoding (so filtering can't invent shells).
- Transfer functions (registry groups `scope-refl`, `scope-cc`, `scope-srv`, `scope-azshear`; port all stops from `stormscope2.js`), e.g.
  srv: −45 `#c4fff6` 0.95, −25 `#16ff8e` 0.85, −12 `#00b84a` 0.45, −8 `#0a5c2c` 0, 18 `#5c0a0a` 0, 26 `#d42020` 0.22, 34 `#ff4040` 0.75, 45 `#ffd0e0` 0.95;
  azshear: −0.03 `#000000` 0, 0.0025 `#3b1a5a` 0, 0.004 `#8b2fc9` 0.18, 0.006 `#e040a0` 0.5, 0.008 `#ff7a50` 0.8, 0.0105 `#ffe08a` 0.95, 0.03 `#ffffff` 1.
- Controls: field chips (Reflectivity, Rotation (azimuthal shear), Storm-relative velocity, Correlation coefficient, "Rotation + reflectivity" blend), quality, opacity, cut from top, south→north cross-section slider, track overlay (SPC/DAT path), reset. Touch: one-finger orbit, pinch zoom, two-finger pan; keyboard on desktop.
- Isosurface fallback (tier low or WebGL2 missing): marching-cubes mesh of reflectivity 40 dBZ (+ azshear 0.006 in magenta) built in a worker (`iso.worker.ts`), Lambert shading.
- History tab: the El Reno 2013-05-31 23:14:34 UTC volume from the prototype as the first event (copy `site43/vol/*` to the `scope/el-reno-2013` branch in F13; until then serve from `public/stormscope/el-reno-2013/`, ~2 MB). Event list from `scope_events` (F13) with name, date, radar, EF rating, thumbnail; Tornado Database event pages get "Open in 3D" when an event exists for that tornado.

## 14. F13 StormScope pipeline (option F: Actions builds + library + MRMS)
- Workflow `.github/workflows/stormscope.yml`: `workflow_dispatch` inputs `radar` (KTLX), `time` (ISO or `latest`), `event` (slug), `mode` (`live|lab|library`); `repository_dispatch` type `stormscope`; `concurrency: stormscope-${{ inputs.event }}`; Python 3.12 with `arm_pyart==2.3.*`, `numpy`, `scipy`, `pillow`, `boto3` (pin versions in `scripts/stormscope/requirements.txt`).
- Script `scripts/stormscope/build_volume.py` (port `prototypes/fix43/tools/grid_hi.py`):
  1. Level II from `unidata-nexrad-level2` (archive, `YYYY/MM/DD/KTLX/`) or `unidata-nexrad-level2-chunks` (live, newest complete volume). (`noaa-nexrad-level2` now returns 403.)
  2. `pyart.io.read_nexrad_archive`; region-based dealiasing (`pyart.correct.dealias_region_based`).
  3. Storm motion: from the nearest SPC/NWS warning `eventMotionDescription` (or Bunkers right-mover estimate / input); SRV = V − (u·sin az + v·cos az)·cos el.
  4. Azimuthal shear = (1/r)·∂V/∂φ over ±2 radials; mask the first/last 3 radials and sweeps with < 300 radials; require Z ≥ 30 dBZ.
  5. `pyart.map.grid_from_radars`, Barnes2, `dist_beam` ROI (min 550 m, nb 1.5, bsp 1.5, h_factor 1.2), 240×240×64 over 72 km centered on the storm (warning polygon centroid or input).
  6. Encode per field (above), write atlas PNGs + `manifest.json` (+ ground still rendered by `scripts/stormscope/ground.js`, Playwright + Mapbox token from secret `MAPBOX_RENDER_TOKEN`, port of `render3.js`).
  7. Publish: library → branch `scope/<event>` (one commit, < 45 MB); live/lab → branch `scope-live` (force-push, keep newest 12 volumes). Register the volume through the relay (`/api/jobs/sb`) into Supabase.
- Tables: `scope_events(slug pk, name, date, radar, rating, lat, lon, summary, ref text)` and `scope_volumes(id uuid pk, event text, radar, scan_time timestamptz, mode text, ref text (branch@sha), path text, fields text[], created_at)`; RLS public select, service writes. Realtime on `scope_volumes` insert ("New 3D scan ready" toast on /stormscope Live).
- Live trigger: the jobs run every 10 min (or the warnings poller) finds new **Tornado Warnings** (`https://api.weather.gov/alerts/active?event=Tornado%20Warning`) and calls `POST https://api.github.com/repos/JeremyJ614/Weather/dispatches` (`event_type: stormscope`, payload radar = nearest WSR-88D to the polygon centroid from `src/lib/radar/sites.ts`, time `latest`, mode `live`) with `GITHUB_DISPATCH_TOKEN`; one build per warning per 10 min. Volume is ready ~2–4 min after the scan.
- Owner Lab (`/admin/stormscope`, module `ops`, owner-only): radar select (all WSR-88D sites), time (`latest` or date+time), event name, Build button → server action dispatches the workflow (token) or, without a token, inserts `scope_requests(id, radar, time, event, status, created_at)` which the next jobs run picks up. Shows status (queued/building/done/failed with the Actions run link) and opens the volume in the viewer when done.
- Live tab: list of the newest volumes (radar, time, warning), newest first; empty state "No tornado warnings right now. Volumes appear here 2–4 minutes after a warning's scan."

## 15. F14 National 3D Radar (MRMS 3D)
- Source: `noaa-mrms-pds` `CONUS/MergedReflectivityQC_<HH.HH>/` at 33 heights (00.50 … 19.00 km), every 2 min.
- Job `scripts/mrms/mrms3d.py` (port `prototypes/fix43/tools/mrms3d.py`), jobs.yml every 10 min when active (same rule as §12): (a) national volume 0.08° (~8 km), 20 levels at 1 km (0.5–19.5) → one PNG atlas (~1–2 MB); (b) 4°×4° tiles at 0.02°, 0.5 km levels to 16 km, only tiles with ≥ 40 dBZ echo, uint8 0 = missing → `tiles/<lon>_<lat>.png` + `index.json`. Force-push to branch `mrms3d` (single commit, keep < 45 MB: cap at 30 tiles, strongest first).
- Radar page: a "3D" button on `RadarMap` → opens the StormScope viewer (MRMS mode) for the tiles covering the current map view (≤ 4 tiles stitched), ground = current map still via `snapshot.ts`.
- StormScope landing (Live tab header): national MRMS 3D overview; tap a storm → nearest radar's Level II volume if one exists (F13), otherwise the MRMS tile.
- Note in the UI: "NOAA MRMS 3D mosaic, about 2 km detail (Level II volumes are 300 m)."

## 16. F15 Model Spaghetti Lab (Tropical Outlook → Model Tracks tab)
- Extend `src/lib/tropical/atcf.ts`: parse ensemble members from the public a-decks (`https://ftp.nhc.noaa.gov/atcf/aid_public/a<bb><nn><yyyy>.dat.gz`): GEFS members `AP01`–`AP30` (+ `AC00` control, `AEMN` mean) and ECMWF ensemble members (`EE01`–`EE50` / `EN01`–`EN50`, whichever the a-deck carries; detect by tech id prefix and member count).
- `ModelBattle.tsx`: a "Spaghetti" toggle draws members as thin lines (GEFS `tropical.gefs`, ECMWF `tropical.ecens`, α0.35), means bold, and **track-probability shading**: for each forecast hour, the fraction of members within 120 km of each 0.25° grid cell (max over hours) → raster image source with ramp (registry `tropical.prob`: 5% `#2a2350` α0.25, 20% `#5b3fa8`, 40% `#c27bff`, 60% `#ff4fa3`, 80% `#ffe08a`). Computed in a worker. Legend "Chance the center passes within 75 miles". Out of season: honest "No active storms" with the archive picker the tab already has.

## 17. F16 High-quality shares (picture, GIF, video)
- A third button in the share sheet: **High quality (slower)** with three choices: Picture (2160×2700 PNG), GIF (1440×1800, ≤ 24 frames, 256 colors, gifsicle -O3), Video (2160×2700 H.264 MP4, CRF 20, 30 fps, `+faststart`). Products at launch: Radar (IEM n0q composite, loops of 24 × 5-min frames), MRMS 24 h rain, 7-Day rain and snow (`data` branch), SPC Day 1–3.
- Flow: client POST `/api/share/hq` `{product, params, kind}` → row in `hq_shares(id uuid, user_id, product, params jsonb, kind, status, url, error, created_at)` (RLS `user_id = auth.uid()`; guests use a signed id cookie) → dispatch `.github/workflows/hq-share.yml` (token) or queue → job `scripts/share/hq.py` (port `prototypes/fix43/tools/cartopy_card.py`: Cartopy Albers (central lon −96, parallels 29.5/45.5), 10 m Natural Earth coastlines/borders as vectors, MRMS at native 1 km, app ramps from `registry.ts` exported to `scripts/share/colors.json` by a test-checked script, gold rim, land-only callouts via the shapely US polygon, fonts from `scripts/share/fonts/` (Outfit 400/700, JetBrains Mono 500, Alfa Slab One static TTFs loaded by `FontProperties(fname=…)`), 2× text) → upload to Supabase Storage bucket `hq-shares` (public read, path `<id>.<ext>`) → update row → client polls every 5 s (or Realtime) → download/share + web push "Your high-quality map is ready".
- The button says "Takes 10–40 seconds" (GIF/video: "about 1–2 minutes"). Cleanup: jobs.yml deletes files older than 24 h (from server code: SQL with `delete` gets cancelled from the agent tool).
- Budget: 1 user ≤ 10 HQ/day (count rows), files ~2–15 MB × 24 h retention stays far under 1 GB.

## 18. F17 Weather Center TV (`/tv`)
- Route outside the normal shell (no nav/footer), fullscreen button, wake lock (`navigator.wakeLock`), cursor hides after 3 s. Query: `?scenes=radar,spc,warnings,globe,score,outlook` (default all), `?mode=obs` (transparent background for OBS), `?kiosk=1` (no controls, sponsor logo slot from `app_config` `tv_sponsor` {logo, name} if set), `?region=<state|us>`.
- Scenes cycle every 10 s (owner can set 6–20 s), crossfade (opacity) + slow camera flight:
  1. National radar loop on VIP Gold (IEM n0q, 12 frames).
  2. SPC Day 1 (highest risk zoomed, risk counts).
  3. Active warnings map + count by type (NWS).
  4. Planet Pulse globe (dots look, auto-rotate).
  5. SSWXCon full-screen score hero.
  6. Tomorrow's outlook (SPC Day 2 + WPC rain).
- One WeatherMap instance for all map scenes (swap layers + `flyTo`; never recreate) = 1 Mapbox load per TV session. Globe scene unmounted when hidden.
- Always on: **live SSWXCon badge** in the top-right corner (score, level name, band color from `BANDS`, pulsing glow ring (transform/opacity), "Updated 2 min ago"; data `/api/sswxcon` every 2 min); bottom alert ticker (real NWS alerts, scrolls with `transform`); clock + local time; StormSync wordmark.
- Look: kinetic type for scene titles (letters rise with stagger), gold glow lines, soft vignette, depth parallax on scene change. Reduced motion: no flights/ticker scroll (ticker pages every 6 s), crossfades only.
- Mobile/perf: portrait layout stacks badge/ticker; tier low uses 6 radar frames, no globe scene (replaced by the outlook), DPR ≤ 1.5. Data refresh: radar 5 min, alerts 2 min, SPC 15 min; pause all when `document.hidden`.
- Budget: ~200 KB per refresh cycle from our APIs (cached), tiles from IEM/Mapbox; no storage.

## 19. F18 AR Storm View
- Entry: "AR view" button on Radar & Model Runs (mobile only; hidden when sensors are missing) → `/ar` (full screen).
- Permissions on first tap: camera `getUserMedia({ video: { facingMode: "environment" } })`; motion/orientation (iOS: `DeviceOrientationEvent.requestPermission()`, heading = `webkitCompassHeading`; Android: `deviceorientationabsolute`, heading = 360 − alpha); location `watchPosition` (high accuracy). Each denial gets an honest message and a "map view" fallback (a radar map centered on the user with the same cells).
- Data `/api/ar/cells?lat&lon` (cache 2 min): IEM NEXRAD storm attributes `https://mesonet.agron.iastate.edu/geojson/nexrad_attr.geojson` (cell id, lat/lon, `drct`, `sknt`, `max_dbz`, `top` (kft), `meso`, `tvs`, `poh`, `posh`, `max_size`), filtered to ≤ 150 km and de-duplicated across radars (same cell within 5 km: keep newest); plus active NWS warnings within 150 km (`api.weather.gov/alerts/active?point=lat,lon` and polygons intersecting the radius) with `eventMotionDescription` (time, direction, speed, position).
- Projection: bearing and distance from the user to each cell (haversine); vertical angle to storm top = atan(top_m / dist) (earth curvature correction dist²/(2R)); screen x = (bearing − heading) / hfov × width + width/2, y from device pitch (beta, gravity-corrected) and vertical fov (calibrated from the camera track `getSettings()` or default 63°/49° portrait). Smooth heading with a low-pass filter (α 0.15) and unwrap at 0/360.
- Overlay (canvas 2D, 30 fps, DPR ≤ 2): a column from the horizon to the top angle for each cell, colored by max dBZ (registry `ar` group, radar ramp), label card: distance (mi), direction it's coming from, speed (mph), top (kft), "Hail up to 1.5 in" when posh > 50, warning badge (type color) when inside a warning; rotation marker (spinning ring, transform) when `meso`/`tvs`; an arrow showing motion; off-screen cells as edge arrows. Compass strip at the top, "calibrate: move phone in a figure 8" hint when heading accuracy is poor.
- Battery/perf: pause on `visibilitychange`, stop the camera when hidden, 15 fps on tier low.
- Disclaimer line: "Positions are estimates from radar; never use AR to approach a storm."

---

## 20. Bug & glitch notes from the prototypes (avoid repeating)
- `hillshade-exaggeration` > 1 is rejected (clamp ≤ 1).
- A classic-script `const top` collides with `window.top` (use other names).
- three: GLSL3 needs `out vec4 outColor` (no `gl_FragColor`); ray direction must use the scaled box (`vDir = position*size − camLocal`); camera target must be a `Vector3`.
- Volume floor z-fighting: `depthTest: false`, ground y −0.004. Tilt-gap stripes: ROI nb/bsp 1.5–1.6.
- CC/velocity missing values blended into fake shells: fill neutrals before encoding.
- Artifact/CDN hosts may not serve `.bin`: use PNG atlases.
- `#lb{display:flex}` overrode `[hidden]`: always add `[hidden]{display:none}` for flex/grid overlays.
- GDACS needs `eventtype`. Mapbox raster DEM returns 429 with some unused tokens: production must use the account's "Weather Center" token (token #2 in the account details file).
- Cartopy variable fonts render thin: use static TTFs. Callouts can land on the ocean: test against the US polygon.
