"""
Outbreak Size Forecast (W2-15) analog table. Pairs every SPC convective day from 2005 with the
tornado probability areas SPC drew that morning (Day 1, 13Z) or the afternoon before (Day 2,
17:30Z, from 2020 when Day 2 tornado lines began) and the number of tornadoes that day from
SPC's tornado database. Inputs (downloaded by hand, see the BuildPlan row):
  <dir>/y/<year>/*.shp   IEM spc_outlooks.py d=1 type=C geom=geom, one file a year
  <dir>/d2/<year>/*.shp  the same with d=2
  <dir>/torn.csv         SPC WCM 1950-<year>_actual_tornadoes.csv
Writes src/data/outbreak-analogs.json.
Run: python3 -I scripts/outbreak/build_analogs.py <dir> <last year in torn.csv>
"""
import csv, glob, json, math, sys, datetime as dt
import shapefile  # pyshp

SRC, LAST = sys.argv[1], int(sys.argv[2])
STEPS = ["0.02", "0.05", "0.10", "0.15", "0.30", "0.45", "0.60"]
SIG = {"SIGN", "CIG1", "CIG2", "CIG3"}
CAT = {"TSTM": 0, "MRGL": 1, "SLGT": 2, "ENH": 3, "MDT": 4, "HIGH": 5}


def ring_area(pts):
    # Signed area in km² on a local equal-area projection (shoelace).
    lat0 = sum(p[1] for p in pts) / len(pts)
    k = math.cos(math.radians(lat0)) * 111.32
    a = 0.0
    for (x0, y0), (x1, y1) in zip(pts, pts[1:] + pts[:1]):
        a += (x0 * k) * (y1 * 110.57) - (x1 * k) * (y0 * 110.57)
    return a / 2


def shape_area(s):
    parts = list(s.parts) + [len(s.points)]
    tot, cx, cy, w = 0.0, 0.0, 0.0, 0.0
    for i in range(len(parts) - 1):
        ring = s.points[parts[i] : parts[i + 1]]
        if len(ring) < 3:
            continue
        a = -ring_area(ring)  # shapefile outer rings run clockwise
        tot += a
        if a > 0:
            cx += sum(p[0] for p in ring) / len(ring) * a
            cy += sum(p[1] for p in ring) / len(ring) * a
            w += a
    return max(0.0, tot), (cy / w if w else 0.0, cx / w if w else 0.0)


def outlooks(folder, day, pick):
    out = {}
    for shp in sorted(glob.glob(f"{SRC}/{folder}/*/*.shp")):
        r = shapefile.Reader(shp[:-4])
        groups = {}
        for sr in r.iterShapeRecords():
            d = sr.record.as_dict()
            if d["DAY"] != day or not d["ISSUE"]:
                continue
            key = d["ISSUE"][:8]
            if not pick(d):
                continue
            g = groups.setdefault(key, {})
            prod = d["PRODISS"]
            # keep only the chosen issuance (latest that passes `pick`)
            if g.get("_p") and prod < g["_p"]:
                continue
            if g.get("_p") and prod > g["_p"]:
                g.clear()
            g["_p"] = prod
            g.setdefault("rows", []).append((d["CATEGORY"], d["THRESHOLD"], sr.shape))
        for key, g in groups.items():
            area = {t: 0.0 for t in STEPS}
            sig, cat, core, top = 0.0, -1, None, -1
            for c, t, s in g["rows"]:
                if c == "CATEGORICAL" and t in CAT:
                    cat = max(cat, CAT[t])
                if c != "TORNADO":
                    continue
                a, cen = shape_area(s)
                if t in SIG:
                    sig += a
                elif t in area:
                    area[t] += a
                    i = STEPS.index(t)
                    if i > top and a > 0:
                        top, core = i, cen
            # geom=geom gives non-overlapping bands: build "at least this" areas.
            cum, run = [], 0.0
            for t in reversed(STEPS):
                run += area[t]
                cum.append(run)
            cum = list(reversed(cum))
            out[key] = (cum, sig, cat, core)
    return out


def counts():
    days = {}
    seen = set()
    with open(f"{SRC}/torn.csv") as f:
        for r in csv.DictReader(f):
            y = int(r["yr"])
            if y < 2005:
                continue
            if (y, r["om"]) in seen:
                continue
            seen.add((y, r["om"]))
            t = dt.datetime.fromisoformat(f'{r["date"]}T{r["time"]}')
            tz = r["tz"]
            if tz == "3":
                t += dt.timedelta(hours=6)
            elif tz != "9":
                continue
            day = (t - dt.timedelta(hours=12)).strftime("%Y%m%d")
            mag = int(r["mag"]) if r["mag"] not in ("", "-9") else 0
            c = days.setdefault(day, [0, 0, 0])
            c[0] += 1
            if mag >= 2:
                c[1] += 1
            c[2] = max(c[2], mag)
    return days


def table(ol, tc, first, last):
    rows, zero = [], []
    d = dt.date(first, 1, 1)
    while d.year <= last:
        k = d.strftime("%Y%m%d")
        n, ef2, mx = tc.get(k, [0, 0, 0])
        o = ol.get(k)
        if o and o[0][0] > 0:
            cum, sig, cat, core = o
            rows.append(
                [int(k), *[round(a / 1000, 1) for a in cum], round(sig / 1000, 1), cat,
                 round(core[0], 1) if core else 0, round(core[1], 1) if core else 0, n, ef2, mx]
            )
        elif o is not None:
            zero.append(n)
        d += dt.timedelta(days=1)
    zero.sort()
    return {"rows": rows, "zero": {"days": len(zero), "mean": round(sum(zero) / max(1, len(zero)), 2),
            "p90": zero[int(0.9 * len(zero))] if zero else 0, "max": zero[-1] if zero else 0}}


tc = counts()
d1 = outlooks("y", 1, lambda r: r["ISSUE"].endswith("1300") or r["ISSUE"].endswith("1200") and r["PRODISS"][8:10] in ("12", "13"))
d2 = outlooks("d2", 2, lambda r: r["PRODISS"][8:10] in ("17", "18"))
out = {
    "cols": ["date", "a2", "a5", "a10", "a15", "a30", "a45", "a60", "sig", "cat", "lat", "lon", "n", "ef2", "max"],
    "units": "areas in thousand km² inside at least that tornado chance; sig is the hatched (or CIG) area",
    "through": LAST,
    "d1": table(d1, tc, 2005, LAST),
    "d2": table(d2, tc, 2020, LAST),
}
json.dump(out, open("src/data/outbreak-analogs.json", "w"), separators=(",", ":"))
print(len(out["d1"]["rows"]), len(out["d2"]["rows"]), out["d1"]["zero"], out["d2"]["zero"])
