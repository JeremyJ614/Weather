"""
Hail Swath Reveal (W4-9): the last convective day's hail swaths from MRMS MESH (the
Maximum Estimated Size of Hail), read hour by hour from NOAA's open AWS bucket, so the
video can draw each swath in the hour it fell. SPC's hail reports for the same day ride
along as pins. A quiet day (no estimate of 1 inch or more anywhere) writes nothing, so
the data branch keeps the last day that had hail.

    python3 scripts/hail.py --out site/hail [--day 2026-06-14]

Output hail.json: day, start (12Z ISO), step (deg), lat0/lon0 (north west corner),
cells as a flat list [row, col, mm*10, hour, ...] for every 0.04 degree box with an
estimate of half an inch or more, and reports [hour, inches, lat, lon, town, state].
"""

import argparse, gzip, json, os, sys, tempfile, urllib.request
from datetime import datetime, timedelta, timezone
import numpy as np
import pygrib

BUCKET = "https://noaa-mrms-pds.s3.amazonaws.com/CONUS/MESH_Max_60min_00.50"
BLOCK = 4  # 0.01 degree MRMS cells per output box side (0.04 degree)
KEEP_MM = 12.7  # half an inch
SEVERE_MM = 25.4


def grab(url, tries=3):
    for k in range(tries):
        try:
            with urllib.request.urlopen(url, timeout=60) as r:
                return r.read()
        except Exception as e:  # noqa: BLE001
            if k == tries - 1:
                print(f"miss {url}: {e}", file=sys.stderr)
    return None


def hour_field(t):
    """MESH max over the 60 minutes ending at t, block-maxed to 0.04 degree."""
    name = f"MRMS_MESH_Max_60min_00.50_{t:%Y%m%d-%H}0000.grib2.gz"
    raw = grab(f"{BUCKET}/{t:%Y%m%d}/{name}")
    if raw is None:
        return None, None
    with tempfile.NamedTemporaryFile(suffix=".grib2") as f:
        f.write(gzip.decompress(raw))
        f.flush()
        g = pygrib.open(f.name).message(1)
        v = np.asarray(g.values, dtype=np.float32)
        lats, lons = g.latlons()
    v = np.where(np.isfinite(v) & (v > 0), v, 0)
    ny, nx = v.shape
    ny, nx = ny - ny % BLOCK, nx - nx % BLOCK
    v = v[:ny, :nx].reshape(ny // BLOCK, BLOCK, nx // BLOCK, BLOCK).max(axis=(1, 3))
    lat0 = float(lats[0, 0])
    lon0 = float(lons[0, 0])
    if lon0 > 180:
        lon0 -= 360
    if lats[0, 0] < lats[-1, 0]:  # stored south to north: flip to north first
        v = v[::-1]
        lat0 = float(lats[-1, 0])
    return v, (lat0, lon0)


def reports(day):
    csv = grab(f"https://www.spc.noaa.gov/climo/reports/{day:%y%m%d}_rpts_filtered_hail.csv")
    out = []
    if not csv:
        return out
    for line in csv.decode("utf-8", "replace").splitlines()[1:]:
        c = line.split(",")
        if len(c) < 7:
            continue
        try:
            hhmm, size, lat, lon = int(c[0]), int(c[1]), float(c[5]), float(c[6])
        except ValueError:
            continue
        h, m = divmod(hhmm, 100)
        hour = ((h - 12) % 24) + m / 60
        out.append([round(hour, 2), size / 100, round(lat, 3), round(lon, 3), c[2].strip().title(), c[4].strip()])
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--day")
    a = ap.parse_args()
    now = datetime.now(timezone.utc)
    if a.day:
        start = datetime.fromisoformat(a.day).replace(hour=12, tzinfo=timezone.utc)
    else:
        end = now.replace(hour=12, minute=0, second=0, microsecond=0)
        if now < end + timedelta(minutes=15):
            end -= timedelta(days=1)
        start = end - timedelta(days=1)
    top = hour = corner = None
    for k in range(24):
        v, c = hour_field(start + timedelta(hours=k + 1))
        if v is None:
            continue
        if top is None:
            top, hour, corner = v, np.full(v.shape, k, np.int16), c
        else:
            more = v > top
            top = np.where(more, v, top)
            hour = np.where(more, k, hour)
    if top is None:
        sys.exit("No MESH files found")
    peak = float(top.max())
    print(f"{start:%Y-%m-%d}: peak MESH {peak:.1f} mm")
    if peak < SEVERE_MM:
        print("No hail of an inch or more: keeping the last hail day")
        return
    rows, cols = np.nonzero(top >= KEEP_MM)
    flat = []
    for r, c in zip(rows.tolist(), cols.tolist()):
        flat += [r, c, int(round(top[r, c] * 10)), int(hour[r, c])]
    step = 0.01 * BLOCK
    out = {
        "built": now.strftime("%Y-%m-%d %H:%M UTC"),
        "day": f"{start:%Y-%m-%d}",
        "start": start.strftime("%Y-%m-%dT%H:%MZ"),
        "step": step,
        "lat0": round(corner[0] + 0.005, 3),
        "lon0": round(corner[1] - 0.005, 3),
        "peak": round(peak, 1),
        "cells": flat,
        "reports": reports(start),
    }
    os.makedirs(a.out, exist_ok=True)
    with open(os.path.join(a.out, "hail.json"), "w") as f:
        json.dump(out, f, separators=(",", ":"))
    print(f"{len(rows)} boxes, {len(out['reports'])} reports, {os.path.getsize(os.path.join(a.out, 'hail.json')) // 1024} KB")


if __name__ == "__main__":
    main()
