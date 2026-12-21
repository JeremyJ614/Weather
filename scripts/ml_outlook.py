#!/usr/bin/env python3
"""
SSWX Machine Learning Outlook (W2-26): our own severe weather outlook, learned from years of
model forecasts and storm reports, the way Colorado State's machine learning outlook works.

  train    Builds the training set and fits the models (run in .github/workflows/ml-train.yml).
           Features: the GFS's own forecasts (1 degree, the 00Z run, March 2021 onward, the
           current GFS version) for each forecast day's afternoon and evening (18Z, 21Z, 00Z
           valid), on a 1 degree grid over the lower 48: instability, shear, helicity,
           moisture, lapse rates, convective rain, their 3x3 neighborhood maxima, place,
           season and each box's report climatology. Labels: SPC's storm reports (the WCM
           database, then the daily filtered reports for days after it) within 40 km (25
           miles, SPC's own definition) of each box's middle, in SPC's 12Z to 12Z day. One
           LightGBM model per hazard (tornado, hail, wind) per day (1 to 3), calibrated with
           isotonic regression on the last 12 months held out. Writes the models, their
           calibration and their scores to a folder, packed and uploaded as a release asset.
  predict  Runs the models on the newest complete 00Z GFS (in .github/workflows/data.yml),
           writes ml/outlook.json (the probability grids, the categorical risk, and which
           ingredients drove each forecast), and scores yesterday's day 1 forecast (ours and
           SPC's 06Z day 1) against the reports in ml/verify.json.

It is experimental and not official; the page says so everywhere it shows.
Packages: numpy, pygrib, lightgbm, scikit-learn (train only).
"""
import argparse
import concurrent.futures as cf
import csv
import io
import json
import math
import os
import sys
import tempfile
import time
import urllib.request
import zipfile
from datetime import date, datetime, timedelta, timezone

import numpy as np

S3 = "https://noaa-gfs-bdp-pds.s3.amazonaws.com"
SPC = "https://www.spc.noaa.gov"
UA = {"User-Agent": "SSWX Weather Center (weather.sswx.space)"}

LATS = np.arange(24, 51)  # 27 rows, box middles
LONS = np.arange(-125, -65)  # 60 columns
H, W = len(LATS), len(LONS)
LAT2, LON2 = np.meshgrid(LATS, LONS, indexing="ij")
# The GFS 1 degree grid: latitude 90 to -90, longitude 0 to 359.
GI = (90 - LATS)[:, None].repeat(W, 1)
GJ = (LONS % 360)[None, :].repeat(H, 0)

HAZARDS = ["torn", "hail", "wind"]
RADIUS_KM = 40.0
START = date(2021, 3, 22)  # GFS version 16

# (name in the .idx, level in the .idx, our key)
FIELDS = [
    ("CAPE", "90-0 mb above ground", "mlcape"),
    ("CAPE", "255-0 mb above ground", "mucape"),
    ("CAPE", "surface", "sbcape"),
    ("CIN", "90-0 mb above ground", "mlcin"),
    ("LFTX", "surface", "li"),
    ("PWAT", "entire atmosphere (considered as a single layer)", "pwat"),
    ("HLCY", "3000-0 m above ground", "srh3"),
    ("DPT", "2 m above ground", "td2"),
    ("UGRD", "10 m above ground", "u10"),
    ("VGRD", "10 m above ground", "v10"),
    ("UGRD", "850 mb", "u850"),
    ("VGRD", "850 mb", "v850"),
    ("UGRD", "500 mb", "u500"),
    ("VGRD", "500 mb", "v500"),
    ("TMP", "700 mb", "t700"),
    ("TMP", "500 mb", "t500"),
    ("CPRAT", "surface", "cprat"),
]
# The features each model sees, in order.
FEATURES = [
    "mlcape", "mucape", "sbcape", "mlcin", "li", "pwat", "srh3", "td2",
    "shear", "v850", "v500", "lapse", "cprat", "scp", "stp",
    "n_mucape", "n_srh3", "n_shear", "n_cprat", "n_scp",
    "lat", "lon", "doy_s", "doy_c", "clim",
]
# Which ingredient each feature speaks for (the "what drove it" card).
GROUP = {
    "mlcape": "Instability", "mucape": "Instability", "sbcape": "Instability",
    "mlcin": "Instability", "li": "Instability", "lapse": "Instability",
    "n_mucape": "Instability",
    "shear": "Wind shear", "v500": "Wind shear", "v850": "Wind shear",
    "n_shear": "Wind shear",
    "srh3": "Spin (helicity)", "scp": "Spin (helicity)", "stp": "Spin (helicity)",
    "n_srh3": "Spin (helicity)", "n_scp": "Spin (helicity)",
    "pwat": "Moisture", "td2": "Moisture",
    "cprat": "Storms forming", "n_cprat": "Storms forming",
    "lat": "Place and season", "lon": "Place and season", "doy_s": "Place and season",
    "doy_c": "Place and season", "clim": "Place and season",
}
LEVELS = {"torn": [2, 5, 10, 15, 30, 45, 60], "hail": [5, 15, 30, 45, 60], "wind": [5, 15, 30, 45, 60]}
# SPC's conversion from a hazard's probability to the categorical risk (no hatching):
# 1 marginal, 2 slight, 3 enhanced, 4 moderate, 5 high.
CAT = {"torn": [(2, 1), (5, 2), (10, 3), (30, 4), (60, 5)], "hail": [(5, 1), (15, 2), (30, 3), (60, 4)], "wind": [(5, 1), (15, 2), (30, 3), (60, 4)]}


def get(url, tries=4, rng=None, timeout=60):
    for k in range(tries):
        try:
            h = dict(UA)
            if rng:
                h["Range"] = f"bytes={rng[0]}-{rng[1]}"
            with urllib.request.urlopen(urllib.request.Request(url, headers=h), timeout=timeout) as r:
                data = r.read()
            if rng and len(data) < rng[1] - rng[0] + 1:
                raise OSError("short read")  # a cut off range: try again
            return data
        except Exception as e:  # noqa: BLE001
            code = getattr(e, "code", None)
            if code == 404:
                return None
            time.sleep(1.5 * (k + 1))
    return None


# ---------------------------------------------------------------- GFS features


def gfs_fields(run: date, lead: int):
    """The wanted fields of one GFS file on our grid, by key; None when the file is missing."""
    base = f"{S3}/gfs.{run:%Y%m%d}/00/atmos/gfs.t00z.pgrb2.1p00.f{lead:03d}"
    idx = get(base + ".idx")
    if not idx:
        return None
    lines = idx.decode().strip().split("\n")
    rows = []
    for i, ln in enumerate(lines):
        p = ln.split(":")
        start = int(p[1])
        end = int(lines[i + 1].split(":")[1]) - 1 if i + 1 < len(lines) else None
        rows.append((p[3], p[4], p[5], start, end))
    want = []
    for name, level, key in FIELDS:
        hit = next((r for r in rows if r[0] == name and r[1] == level and "ave" not in r[2] and "acc" not in r[2]), None)
        if not hit or hit[4] is None:
            return None
        want.append((hit[3], hit[4], key))
    want.sort()
    # One request per run of nearby fields (gaps under 400 KB), so a file costs a few requests.
    spans = []
    for s, e, k in want:
        if spans and s - spans[-1][1] < 400_000:
            spans[-1][1] = max(spans[-1][1], e)
            spans[-1][2].append((s, e, k))
        else:
            spans.append([s, e, [(s, e, k)]])
    out = {}
    with tempfile.TemporaryDirectory() as tmp:
        import pygrib  # noqa: PLC0415

        for s, e, parts in spans:
            blob = get(base, rng=(s, e))
            if not blob or len(blob) < e - s + 1:
                return None  # missing or cut short: skip this run rather than fail training
            for ps, pe, key in parts:
                path = os.path.join(tmp, key)
                with open(path, "wb") as f:
                    f.write(blob[ps - s : pe - s + 1])
                try:
                    g = pygrib.open(path)
                    vals = g.message(1).values
                    g.close()
                except (RuntimeError, OSError, ValueError):
                    return None  # a damaged message: skip this run
                out[key] = np.asarray(vals, dtype=np.float32)[GI, GJ]
    return out


def nbr_max(a):
    p = np.pad(a, 1, mode="edge")
    return np.max([p[i : i + H, j : j + W] for i in range(3) for j in range(3)], axis=0)


def day_features(run: date, day: int, clim):
    """Every feature for forecast day `day` of the 00Z run on `run`, as (H*W, len(FEATURES))."""
    leads = [24 * day - 6, 24 * day - 3, 24 * day]
    got = [gfs_fields(run, L) for L in leads]
    if any(g is None for g in got):
        return None
    per = []
    for g in got:
        shear = np.hypot(g["u500"] - g["u10"], g["v500"] - g["v10"]) * 1.944  # knots
        v850 = np.hypot(g["u850"], g["v850"]) * 1.944
        v500 = np.hypot(g["u500"], g["v500"]) * 1.944
        lapse = (g["t700"] - g["t500"]) / 2.6  # K per km, about
        scp = (g["mucape"] / 1000) * (np.clip(g["srh3"], 0, None) / 50) * np.clip(shear / 40, 0, 1.5)
        stp = (
            (g["mlcape"] / 1500)
            * (np.clip(g["srh3"], 0, None) / 150)
            * np.clip((shear - 25) / 30, 0, 1.5)
            * np.clip((200 + g["mlcin"]) / 150, 0, 1)
        )
        per.append({**g, "shear": shear, "v850": v850, "v500": v500, "lapse": lapse, "scp": scp, "stp": stp})
    agg = {}
    for k in ["mlcape", "mucape", "sbcape", "mlcin", "pwat", "srh3", "td2", "shear", "v850", "v500", "lapse", "cprat", "scp", "stp"]:
        agg[k] = np.max([p[k] for p in per], axis=0)
    agg["li"] = np.min([p["li"] for p in per], axis=0)
    agg["pwat"] = agg["pwat"] / 25.4  # inches
    agg["td2"] = agg["td2"] - 273.15
    agg["cprat"] = agg["cprat"] * 3600  # mm per hour
    for k in ["mucape", "srh3", "shear", "cprat", "scp"]:
        agg["n_" + k] = nbr_max(agg[k])
    valid = run + timedelta(days=day - 1)
    doy = valid.timetuple().tm_yday
    agg["lat"] = LAT2.astype(np.float32)
    agg["lon"] = LON2.astype(np.float32)
    agg["doy_s"] = np.full((H, W), math.sin(2 * math.pi * doy / 365.25), np.float32)
    agg["doy_c"] = np.full((H, W), math.cos(2 * math.pi * doy / 365.25), np.float32)
    return agg


def stack(agg, clim_h):
    cols = [agg[k] if k != "clim" else clim_h for k in FEATURES]
    return np.stack([c.reshape(-1) for c in cols], axis=1).astype(np.float32)


# ---------------------------------------------------------------- Reports (labels)


def conv_day(dt_utc: datetime) -> date:
    return (dt_utc - timedelta(hours=12)).date()


def wcm(kind: str, year: int):
    """SPC's WCM database rows for one hazard: [(convective day, lat, lon)]."""
    out = []
    for y in range(year, year - 3, -1):
        if kind == "torn":
            raw = get(f"{SPC}/wcm/data/1950-{y}_actual_tornadoes.csv", timeout=180)
            text = raw.decode("latin-1") if raw else None
        else:
            raw = get(f"{SPC}/wcm/data/1955-{y}_{kind}.csv.zip", timeout=180)
            text = None
            if raw:
                z = zipfile.ZipFile(io.BytesIO(raw))
                text = z.read(z.namelist()[0]).decode("latin-1")
        if text:
            break
    if not text:
        sys.exit(f"WCM {kind} not found")
    for r in csv.DictReader(io.StringIO(text)):
        try:
            yr = int(r["yr"])
            if yr < 1996:
                continue
            mag = float(r["mag"] or 0)
            if kind == "hail" and mag < 1.0:
                continue
            if kind == "wind" and mag < 50:
                continue
            hh, mm = (r["time"] or "12:00:00").split(":")[:2]
            local = datetime(yr, int(r["mo"]), int(r["dy"]), int(hh), int(mm))
            tz = (r.get("tz") or "3").strip()
            dt = local if tz == "9" else local + timedelta(hours=6)
            d = conv_day(dt)
            pts = [(float(r["slat"]), float(r["slon"]))]
            elat, elon = float(r.get("elat") or 0), float(r.get("elon") or 0)
            if kind == "torn" and elat > 20 and elon < -60:
                pts += [(elat, elon), ((pts[0][0] + elat) / 2, (pts[0][1] + elon) / 2)]
            for la, lo in pts:
                if 20 < la < 55 and -130 < lo < -60:
                    out.append((d, la, lo))
        except (ValueError, KeyError):
            continue
    return out


def daily_reports(kind: str, d: date):
    """SPC's filtered reports for one convective day (12Z to 12Z): [(lat, lon)]."""
    raw = get(f"{SPC}/climo/reports/{d:%y%m%d}_rpts_filtered_{kind}.csv", timeout=40)
    if not raw:
        return None
    out = []
    for r in csv.reader(io.StringIO(raw.decode("latin-1"))):
        try:
            la, lo = float(r[5]), float(r[6])
        except (ValueError, IndexError):
            continue
        if 20 < la < 55 and -130 < lo < -60:
            out.append((la, lo))
    return out


def mark(grid, la, lo):
    """Sets every box whose middle is within 40 km of a report."""
    i0, j0 = int(round(la)) - 24, int(round(lo)) + 125
    for i in range(i0 - 1, i0 + 2):
        for j in range(j0 - 1, j0 + 2):
            if 0 <= i < H and 0 <= j < W:
                dy = (LATS[i] - la) * 111.2
                dx = (LONS[j] - lo) * 111.2 * math.cos(math.radians(la))
                if dx * dx + dy * dy <= RADIUS_KM * RADIUS_KM:
                    grid[i, j] = 1


# ---------------------------------------------------------------- Train


def train(args):
    import lightgbm as lgb  # noqa: PLC0415
    from sklearn.isotonic import IsotonicRegression  # noqa: PLC0415

    out = args.out
    os.makedirs(out, exist_ok=True)
    today = datetime.now(timezone.utc).date()
    reports = {k: wcm(k, today.year) for k in HAZARDS}
    last_wcm = {k: max(d for d, _, _ in v) for k, v in reports.items()}
    print("WCM through", last_wcm, flush=True)
    # Labels by day.
    lab = {k: {} for k in HAZARDS}
    clim = {k: np.zeros((H, W), np.float32) for k in HAZARDS}
    seen = {k: {} for k in HAZARDS}
    for k, rows in reports.items():
        for d, la, lo in rows:
            if d.year <= 2020:
                g = seen[k].setdefault(d, np.zeros((H, W), np.uint8))
                mark(g, la, lo)
            elif d >= START:
                g = lab[k].setdefault(d, np.zeros((H, W), np.uint8))
                mark(g, la, lo)
        for g in seen[k].values():
            clim[k] += g
        clim[k] = np.log1p(clim[k] / 25.0)
    end = today - timedelta(days=5)
    days = [START + timedelta(days=i) for i in range((end - START).days + 1)]
    if args.limit:
        days = days[:: max(1, len(days) // args.limit)]
    # Days after the WCM database: SPC's daily filtered reports.
    late = [d for d in days if any(d > last_wcm[k] for k in HAZARDS)]
    with cf.ThreadPoolExecutor(8) as ex:
        for k in HAZARDS:
            todo = [d for d in late if d > last_wcm[k]]
            for d, pts in zip(todo, ex.map(lambda d, k=k: daily_reports(k, d), todo)):
                g = np.zeros((H, W), np.uint8)
                for la, lo in pts or []:
                    mark(g, la, lo)
                lab[k][d] = g
    # Inside the lower 48: boxes with any report since 1996.
    mask = np.zeros((H, W), bool)
    for k in HAZARDS:
        mask |= clim[k] > 0
    np.save(os.path.join(out, "mask.npy"), mask)
    meta = {"features": FEATURES, "groups": GROUP, "trained": today.isoformat(), "from": START.isoformat(), "to": end.isoformat(), "models": {}}
    for day in (1, 2, 3):
        X, Y, D = [], {k: [] for k in HAZARDS}, []
        def build(run):
            try:
                return run, day_features(run, day, clim)
            except Exception as err:  # noqa: BLE001  one bad file must not end a month of training
                print(f"skip {run} day {day}: {err}", flush=True)
                return run, None
        runs = [d - timedelta(days=day - 1) for d in days]
        t0 = time.time()
        with cf.ThreadPoolExecutor(args.workers) as ex:
            for n, (run, f) in enumerate(ex.map(build, runs)):
                if f is None:
                    continue
                valid = run + timedelta(days=day - 1)
                X.append(f)
                D.append(valid)
                for k in HAZARDS:
                    Y[k].append(lab[k].get(valid, np.zeros((H, W), np.uint8)))
                if n % 100 == 0:
                    print(f"day {day}: {n}/{len(runs)} runs, {time.time() - t0:.0f}s", flush=True)
        D = np.array(D)
        cut = D.max() - timedelta(days=365)
        tr, va = D < cut, D >= cut
        for k in HAZARDS:
            def rows(sel):
                xs = np.concatenate([stack(X[i], clim[k])[mask.reshape(-1)] for i in np.where(sel)[0]])
                ys = np.concatenate([Y[k][i].reshape(-1)[mask.reshape(-1)] for i in np.where(sel)[0]])
                return xs, ys
            xt, yt = rows(tr)
            xv, yv = rows(va)
            print(f"day {day} {k}: {len(yt)} rows, {yt.mean():.4f} positive", flush=True)
            params = {
                "objective": "binary", "learning_rate": 0.05, "num_leaves": 31,
                "min_data_in_leaf": 300, "feature_fraction": 0.8, "bagging_fraction": 0.8,
                "bagging_freq": 1, "lambda_l2": 2.0, "verbose": -1, "num_threads": os.cpu_count() or 2,
            }
            bst = lgb.train(
                params, lgb.Dataset(xt, yt, feature_name=FEATURES),
                num_boost_round=600, valid_sets=[lgb.Dataset(xv, yv)],
                callbacks=[lgb.early_stopping(40, verbose=False)],
            )
            raw = bst.predict(xv, num_iteration=bst.best_iteration)
            iso = IsotonicRegression(out_of_bounds="clip", y_min=0, y_max=1).fit(raw, yv)
            cal = iso.predict(raw)
            base = yt.mean()
            bs = float(np.mean((cal - yv) ** 2))
            bs_clim = float(np.mean((base - yv) ** 2))
            name = f"{k}_d{day}"
            bst.save_model(os.path.join(out, name + ".txt"), num_iteration=bst.best_iteration)
            xs = np.unique(np.round(iso.X_thresholds_, 5))
            meta["models"][name] = {
                "trees": int(bst.best_iteration),
                "cal": [xs.tolist(), np.round(iso.predict(xs), 5).tolist()],
                "brier": round(bs, 6),
                "bss": round(1 - bs / bs_clim, 4) if bs_clim else None,
                "positive": round(float(yv.mean()), 5),
            }
            print(name, meta["models"][name]["bss"], flush=True)
    for k in HAZARDS:
        np.save(os.path.join(out, f"clim_{k}.npy"), clim[k])
    json.dump(meta, open(os.path.join(out, "meta.json"), "w"), indent=1)


# ---------------------------------------------------------------- Predict


def point_in(poly, x, y):
    inside = False
    n = len(poly)
    for i in range(n):
        x1, y1 = poly[i]
        x2, y2 = poly[(i + 1) % n]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / ((y2 - y1) or 1e-12) + x1:
            inside = not inside
    return inside


def spc_grid(d: date, kind: str):
    """SPC's 06Z day 1 probabilities for `d` on our grid (percent), or None."""
    raw = get(f"{SPC}/products/outlook/archive/{d.year}/day1otlk_{d:%Y%m%d}_1200_{kind}.nolyr.geojson", timeout=40)
    if not raw:
        return None
    g = np.zeros((H, W), np.float32)
    for f in json.loads(raw).get("features", []):
        p = f.get("properties", {})
        try:
            v = float(p.get("LABEL", p.get("DN")))
        except (TypeError, ValueError):
            continue  # hatched significant areas
        v = v * 100 if v < 1 else v
        geom = f.get("geometry") or {}
        polys = geom.get("coordinates", [])
        if geom.get("type") == "Polygon":
            polys = [polys]
        for poly in polys:
            outer = poly[0]
            for i in range(H):
                for j in range(W):
                    if g[i, j] < v and point_in(outer, LONS[j], LATS[i]) and not any(point_in(h, LONS[j], LATS[i]) for h in poly[1:]):
                        g[i, j] = v
    return g


def drivers(bst, X, sel):
    """Each ingredient's share of what pushed the forecast up where it is highest."""
    if not sel.any():
        return []
    c = bst.predict(X[sel], pred_contrib=True)[:, : len(FEATURES)]
    pos = np.clip(c, 0, None).mean(axis=0)
    tot = {}
    for f, v in zip(FEATURES, pos):
        tot[GROUP[f]] = tot.get(GROUP[f], 0) + float(v)
    s = sum(tot.values()) or 1
    return sorted(([g, round(100 * v / s)] for g, v in tot.items()), key=lambda x: -x[1])


# W5: the raw 1 degree boxes are speckled and their isotonic top end can jump to 100%, so the
# outlook is smoothed the way CSU's machine learning outlook is (a Gaussian, wider with lead
# time), capped where training had few cases, and blended with yesterday's run for the same day.
SIGMA = {1: 1.0, 2: 1.25, 3: 1.5}
CAP = {"torn": 0.45, "hail": 0.6, "wind": 0.6}
LAG_W = 0.3  # yesterday's run's share of a day both runs forecast


def smooth(p, m2, sigma):
    """Gaussian smoothing of an (H, W) grid inside the land mask, by normalized convolution."""
    r = max(1, int(round(sigma * 3)))
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2)
    k /= k.sum()

    def blur(a):
        a = np.apply_along_axis(lambda v: np.convolve(v, k, mode="same"), 1, a)
        return np.apply_along_axis(lambda v: np.convolve(v, k, mode="same"), 0, a)

    w = blur(m2.astype(np.float64))
    out = blur(np.where(m2, p, 0.0)) / np.maximum(w, 1e-6)
    # Smoothing never lowers a strong core by more than a third, so a real peak keeps its level.
    return np.where(m2, np.maximum(out, p * 0.67), 0.0)


def predict(args):
    import lightgbm as lgb  # noqa: PLC0415

    mdir = args.model
    meta = json.load(open(os.path.join(mdir, "meta.json")))
    mask = np.load(os.path.join(mdir, "mask.npy"))
    clim = {k: np.load(os.path.join(mdir, f"clim_{k}.npy")) for k in HAZARDS}
    now = datetime.now(timezone.utc)
    run = None
    for back in range(0, 3):
        r = (now - timedelta(days=back)).date()
        if get(f"{S3}/gfs.{r:%Y%m%d}/00/atmos/gfs.t00z.pgrb2.1p00.f072.idx"):
            run = r
            break
    if not run:
        sys.exit("No complete 00Z GFS run")
    os.makedirs(args.out, exist_ok=True)
    out = {
        "built": now.strftime("%Y-%m-%dT%H:%MZ"),
        "run": f"{run:%Y-%m-%d}T00Z",
        "grid": {"lat0": int(LATS[0]), "lon0": int(LONS[0]), "w": W, "h": H, "step": 1},
        "levels": LEVELS,
        "trained": {"on": meta["trained"], "from": meta["from"], "to": meta["to"]},
        "skill": {n: m["bss"] for n, m in meta["models"].items()},
        "days": [],
    }
    m1 = mask.reshape(-1)
    # Yesterday's forecasts by the day they cover (its day 2 is today's day 1, and so on).
    prev_days = {}
    po0 = os.path.join(args.prev, "outlook.json") if args.prev else None
    if po0 and os.path.exists(po0):
        try:
            prev_days = {d["from"]: d for d in json.load(open(po0)).get("days", [])}
        except (ValueError, KeyError):
            prev_days = {}
    for day in (1, 2, 3):
        agg = day_features(run, day, clim)
        if agg is None:
            sys.exit(f"GFS fields missing for day {day}")
        start = datetime.combine(run + timedelta(days=day - 1), datetime.min.time()) + timedelta(hours=12)
        rec = {"day": day, "from": start.strftime("%Y-%m-%dT12Z"), "to": (start + timedelta(days=1)).strftime("%Y-%m-%dT12Z"), "cat": None, "drivers": {}, "peak": {}}
        cat = np.zeros(H * W, np.int8)
        for k in HAZARDS:
            name = f"{k}_d{day}"
            bst = lgb.Booster(model_file=os.path.join(mdir, name + ".txt"))
            X = stack(agg, clim[k])
            raw = bst.predict(X)
            xs, ys = meta["models"][name]["cal"]
            p = np.interp(raw, xs, ys) * m1
            p = smooth(np.minimum(p, CAP[k]).reshape(H, W), mask.reshape(H, W), SIGMA[day]).reshape(-1)
            if prev_days.get(rec["from"]) and k in prev_days[rec["from"]]:
                p = (1 - LAG_W) * p + LAG_W * np.array(prev_days[rec["from"]][k], np.float64) / 100
            p = np.minimum(p, CAP[k]) * m1
            pct = np.round(p * 100).astype(int)
            rec[k] = pct.tolist()
            for lim, c in CAT[k]:
                cat = np.maximum(cat, np.where(pct >= lim, c, 0))
            top = pct >= LEVELS[k][0]
            if top.sum() < 6:
                top = np.zeros_like(top)
                top[np.argsort(-p)[:6]] = True
            rec["drivers"][k] = drivers(bst, X, top)
            i = int(np.argmax(p))
            rec["peak"][k] = {
                "pct": int(pct[i]), "lat": float(LAT2.reshape(-1)[i]), "lon": float(LON2.reshape(-1)[i]),
                "mlcape": int(agg["mlcape"].reshape(-1)[i]), "srh3": int(agg["srh3"].reshape(-1)[i]),
                "shear": int(agg["shear"].reshape(-1)[i]), "pwat": round(float(agg["pwat"].reshape(-1)[i]), 2),
            }
        rec["cat"] = cat.tolist()
        out["days"].append(rec)
    json.dump(out, open(os.path.join(args.out, "outlook.json"), "w"), separators=(",", ":"))
    # Score yesterday's day 1 (ours, from the outlook kept on the data branch, and SPC's 06Z).
    ver = []
    pv = os.path.join(args.prev, "verify.json") if args.prev else None
    if pv and os.path.exists(pv):
        ver = json.load(open(pv)).get("days", [])
    po = os.path.join(args.prev, "outlook.json") if args.prev else None
    if po and os.path.exists(po):
        old = json.load(open(po))
        d1 = next((x for x in old.get("days", []) if x["day"] == 1), None)
        vd = date.fromisoformat(d1["from"][:10]) if d1 else None
        if d1 and vd and vd < (now - timedelta(hours=14)).date() and not any(v["day"] == vd.isoformat() for v in ver):
            row = {"day": vd.isoformat()}
            for k in HAZARDS:
                pts = daily_reports(k, vd)
                if pts is None:
                    row = None
                    break
                obs = np.zeros((H, W), np.uint8)
                for la, lo in pts:
                    mark(obs, la, lo)
                o = obs.reshape(-1)[m1].astype(np.float32)
                ours = np.array(d1[k], np.float32)[m1] / 100
                sg = spc_grid(vd, k)
                theirs = sg.reshape(-1)[m1] / 100 if sg is not None else None
                row[k] = {
                    "reports": len(pts),
                    "boxes": int(o.sum()),
                    "sswx": round(float(np.mean((ours - o) ** 2)) * 1000, 3),
                    "spc": round(float(np.mean((theirs - o) ** 2)) * 1000, 3) if theirs is not None else None,
                    "hit_sswx": int(((ours >= LEVELS[k][0] / 100) & (o > 0)).sum()),
                    "hit_spc": int(((theirs >= LEVELS[k][0] / 100) & (o > 0)).sum()) if theirs is not None else None,
                }
            if row:
                ver.append(row)
    ver = sorted(ver, key=lambda v: v["day"])[-365:]
    json.dump({"built": out["built"], "days": ver}, open(os.path.join(args.out, "verify.json"), "w"), separators=(",", ":"))
    print("ML outlook:", out["run"], "verify days", len(ver))


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    t = sub.add_parser("train")
    t.add_argument("--out", required=True)
    t.add_argument("--workers", type=int, default=24)
    t.add_argument("--limit", type=int, default=0, help="Train on about this many days (a quick test).")
    p = sub.add_parser("predict")
    p.add_argument("--model", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--prev", default="")
    a = ap.parse_args()
    (train if a.cmd == "train" else predict)(a)


if __name__ == "__main__":
    main()
