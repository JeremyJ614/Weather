# Fix list #43 prototypes (reference code)

Working prototypes behind `docs/archive/13-FIX-LIST-43-SPEC.md`, each tested on real data (2026-11-28/29).
Port them into `src/` and `scripts/`, keeping their parameters; don't import from this folder.
No keys are stored here: map pages read `window.__TOKEN`, injected by `tools/render3.js` from a
token file that is never committed. Each Python tool takes a work directory as its first argument.

| File | What it is | Spec |
|---|---|---|
| `web/pro.html` | Mapbox GL 3.32 renderer: VIP Gold (`style=vip`), satellite (`sat`, night tint `satvip`), GOES (`goes`, readable `goesdim`), Panorama (`hero`); views, overlays, 3D terrain | §2, §3, §4 |
| `web/wc.html` | Albers Weather Center designs with AK/HI insets: Dot Matrix (`dots`), Night Lights (`lights`), signature, contour, relief | §2.4, §2.5 |
| `site43/stormscope2.js` | three.js volume ray-marcher (`window.StormScope2(el, opts)`), transfer functions for reflectivity, CC, SRV, azimuthal shear | §13 |
| `site43/globe2.js` | Globe engine (`window.WCGlobe2(el, o)`): looks dots/map/merge, concepts pulse/jet/tracks, labels with collision | §5 |
| `site43/t_*.html` | Minimal test pages for AR, StormScope and the globe | §5, §13, §19 |
| `site43/vol_manifest.json`, `mrms_manifest.json` | Volume manifest format (Level II El Reno grid; MRMS 3D crop) | §13, §15 |
| `tools/grid_hi.py` | Py-ART: dealias, SRV, azimuthal shear, 240×240×64 grid, uint8 PNG atlas | §14 |
| `tools/grid_radar.py` | First-round gridder (reflectivity, CC, velocity) | §14 |
| `tools/mrms3d.py`, `mrms_fetch.py` | MRMS MergedReflectivityQC 33 levels → 0.5 km volume atlas; MRMS 2D fetch | §12, §15 |
| `tools/cartopy_card.py` | 2160×2700 Cartopy share card (MRMS 24 h rain), fonts, land-only callouts | §17 |
| `tools/goes.py` | GOES-19 geostationary → lon/lat reprojection (STAR CDN images) | §3 |
| `tools/overlays2.py` | App color ramps → overlay PNGs (radar, rain, halos) for the map renders | §2.6, §4 |
| `tools/terrain_vec.py` | Contours + equal-area dot grid (EPSG:5070) with elevations | §2.4 |
| `tools/ar_comp.py` | AR HUD composite (layout and labels reference) | §19 |
| `tools/globe_data.py` | Builds globe hazard/winds/tracks JSON from USGS, EONET, GDACS, IBTrACS, GFS | §5 |
| `tools/render3.js` | Playwright + Mapbox still renderer (token injected, URLs scrubbed from logs) | §14 (ground stills) |

`assets/` holds the real outputs the phases start from (copy into `public/` in the phase that uses them):
`el-reno-2013/` (Level II volume, 31 May 2013 23:14:34 UTC KTLX: four field atlases + ground + manifest; F12),
`mrms-2025-03-15/` (MRMS 3D crop over MS/AL/TN, 21:00 UTC; F14), `globe/` (`world_vip.webp`, `land_dots.json`,
`mapinfo.json`; F4). Dot-grid files and live overlays are rebuilt by the scripts in the spec.
