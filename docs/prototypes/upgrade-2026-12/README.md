# Multi App Upgrade List (owner, 2026-12-23)

The owner picks from 726 ideas for Weather, Jay's Dashboard, the Studio and Spectra on an interactive page
(artifact slug `662ed5a1-bcb9-43d5-8f7c-96f90e1bc41b`, private to him). His picks, notes and answers are in the page's own
database: collection `picks` (one document per list, `d` = JSON of `{index: {p: 1, n: "note"}}`) and `answers`
(`q` = questionnaire, `sum` = long summary, `done` = set when he finishes). Read them with the artifacts server's `db_list`.

- `lists/*.txt`: every idea. `# id | app | title | lead | columns | ratings`, then one line per idea, index from 0.
- `page/`, `build.mjs`: the page's source, with every live preview (`D.<name>` in `wx.js`, `st.js`, `vx.js`, `gx.js`, `small.js`).
- `badges/`: the badge maker. `rast.cjs` draws layers in Chromium, `stitch.py` sews and forges them, `c1` to `c3` are the
  patch, forge and card concepts, `c4.py` ray-marches storms in glass. `all.sh` runs everything. Paths point at a scratch folder.
- `proof/`: working decoders for the new models.

Checked on 2026-12-23, all free and readable by the phone (`Access-Control-Allow-Origin: *`), so no Vercel CPU:
MRMS `noaa-mrms-pds`; RRFS `noaa-rrfs-ops-pds` (`rrfs.{d}/{h}/rrfs.t{h}z.2dfld.3km.f{fff}.conus.grib2`); REFS ensemble in the same
bucket (`refs.{d}/{h}/ensprod/`); RAP `noaa-rap-pds` (rotated grid 32769); ECMWF `ecmwf-forecasts` (CCSDS packing);
NBM `noaa-nbm-grib2-pds`; NEXRAD Level 2 `unidata-nexrad-level2`.
