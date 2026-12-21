#!/usr/bin/env python3
"""
W3: every US tornado since 1950 from SPC's Tornado Database (start and end points), one small
file a year in public/extras/spc-tracks/, served from the CDN (no function, no database). The
history map draws these where the NWS damage survey has no surveyed track. Rerun each spring
after SPC adds the finished year:
  curl -sO https://www.spc.noaa.gov/wcm/data/1950-2025_actual_tornadoes.csv
  python3 scripts/build-spc-tracks.py 1950-2025_actual_tornadoes.csv
Row: [MMDD, HHMM (CST), mag (-9 unknown), state, slat, slon, elat, elon, miles, yards, deaths, hurt]
"""
import csv, json, os, sys
from collections import defaultdict

OUT = os.path.join(os.path.dirname(__file__), "..", "public", "extras", "spc-tracks")
years = defaultdict(list)
for r in csv.DictReader(open(sys.argv[1])):
    if r["sg"] != "1":
        continue  # whole tracks only (state segments repeat them)
    slat, slon, elat, elon = (float(r[k]) for k in ("slat", "slon", "elat", "elon"))
    if not slat or not slon:
        continue
    if not elat or not elon:
        elat, elon = slat, slon
    years[int(r["yr"])].append([
        r["mo"].zfill(2) + r["dy"].zfill(2), r["time"].replace(":", "")[:4], int(r["mag"]), r["st"],
        round(slat, 3), round(slon, 3), round(elat, 3), round(elon, 3),
        round(float(r["len"]), 1), int(float(r["wid"])), int(r["fat"]), int(r["inj"]),
    ])
os.makedirs(OUT, exist_ok=True)
for y, rows in years.items():
    json.dump(rows, open(os.path.join(OUT, f"{y}.json"), "w"), separators=(",", ":"))
json.dump({"from": min(years), "to": max(years)}, open(os.path.join(OUT, "index.json"), "w"))
print(len(years), "years", sum(map(len, years.values())), "tornadoes")
