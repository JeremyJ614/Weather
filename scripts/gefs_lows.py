"""
Spaghetti Storm Track (W4-16): every GEFS member's track for the low pressure center worth
watching. Sea level pressure from each of the 31 members (control and 30) every 6 hours to
5 days, read by byte range from NOAA's open AWS bucket; lows are found in each field, the
control's lows are linked into tracks, the deepest one that touches the US is the storm, and
each member's nearest low is followed along it.

    python3 scripts/gefs_lows.py --out site/gefs

Output lows.json: built, cycle (YYYYMMDDHH), leads (hours), storm [[lead, lat, lon, mb], ...]
(the control's track) and members [{id, pts: [[lead, lat, lon, mb], ...]}].
"""

import argparse, json, math, os, sys, tempfile, urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import numpy as np
import pygrib

BUCKET = "https://noaa-gefs-pds.s3.amazonaws.com"
LEADS = list(range(0, 121, 6))
MEMBERS = ["gec00"] + [f"gep{i:02d}" for i in range(1, 31)]
LAT = (20.0, 62.0)
LON = (200.0, 310.0)  # 160W to 50W


def get(url, rng=None, tries=3):
    for k in range(tries):
        try:
            req = urllib.request.Request(url, headers={"Range": f"bytes={rng}"} if rng else {})
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read()
        except Exception as e:  # noqa: BLE001
            if k == tries - 1:
                print(f"miss {url}: {e}", file=sys.stderr)
    return None


def path(cycle, mem, lead):
    d, h = cycle[:8], cycle[8:]
    return f"{BUCKET}/gefs.{d}/{h}/atmos/pgrb2ap5/{mem}.t{h}z.pgrb2a.0p50.f{lead:03d}"


def field(cycle, mem, lead):
    idx = get(path(cycle, mem, lead) + ".idx")
    if not idx:
        return None
    lines = idx.decode().strip().split("\n")
    for i, l in enumerate(lines):
        if ":PRMSL:" in l:
            start = int(l.split(":")[1])
            end = int(lines[i + 1].split(":")[1]) - 1 if i + 1 < len(lines) else ""
            raw = get(path(cycle, mem, lead), f"{start}-{end}")
            if not raw:
                return None
            with tempfile.NamedTemporaryFile(suffix=".grb") as f:
                f.write(raw)
                f.flush()
                g = pygrib.open(f.name).message(1)
                v, lats, lons = g.data(lat1=LAT[0], lat2=LAT[1], lon1=LON[0], lon2=LON[1])
            return v / 100.0, lats, lons
    return None


def lows(p, lats, lons, r=6):
    """Local minima in a (2r+1) square that sit at least 1.5 mb under the ring around them."""
    ny, nx = p.shape
    pad = np.pad(p, r, mode="edge")
    is_min = np.ones_like(p, dtype=bool)
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            if dy == 0 and dx == 0:
                continue
            is_min &= p <= pad[r + dy : r + dy + ny, r + dx : r + dx + nx]
    out = []
    for y, x in zip(*np.nonzero(is_min)):
        if y < 2 or x < 2 or y > ny - 3 or x > nx - 3:
            continue
        ring = np.concatenate([pad[y, x : x + 2 * r + 1], pad[y + 2 * r, x : x + 2 * r + 1], pad[y : y + 2 * r + 1, x], pad[y : y + 2 * r + 1, x + 2 * r]])
        if ring.mean() - p[y, x] >= 1.5 and p[y, x] < 1016:
            lon = float(lons[y, x])
            out.append((float(lats[y, x]), lon - 360 if lon > 180 else lon, float(p[y, x])))
    return out


def km(a, b):
    r = math.pi / 180
    x = (b[1] - a[1]) * r * math.cos((a[0] + b[0]) / 2 * r)
    y = (b[0] - a[0]) * r
    return 6371 * math.hypot(x, y)


def latest_cycle(now):
    t = now.replace(minute=0, second=0, microsecond=0) - timedelta(hours=5)
    t -= timedelta(hours=t.hour % 6)
    for _ in range(6):
        c = t.strftime("%Y%m%d%H")
        if get(path(c, "gep30", 120) + ".idx"):
            return c
        t -= timedelta(hours=6)
    return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    now = datetime.now(timezone.utc)
    cycle = latest_cycle(now)
    if not cycle:
        sys.exit("No complete GEFS cycle found")
    jobs = [(m, l) for m in MEMBERS for l in LEADS]
    with ThreadPoolExecutor(12) as ex:
        got = dict(zip(jobs, ex.map(lambda j: field(cycle, *j), jobs)))
    found = {j: (lows(*v) if v else []) for j, v in got.items()}

    # The control's lows linked lead to lead (within 750 km in 6 hours).
    tracks = []
    for lead in LEADS:
        for lo in found[("gec00", lead)]:
            best, bd = None, 750
            for tr in tracks:
                if tr[-1][0] == lead - 6:
                    d = km(tr[-1][1:3], lo[:2])
                    if d < bd:
                        best, bd = tr, d
            if best is not None:
                best.append((lead, *lo))
            else:
                tracks.append([(lead, *lo)])
    us = lambda p: 25 <= p[1] <= 50 and -125 <= p[2] <= -66
    # Prefer a storm still ahead (over the US a day or more out), so the members have room to spread.
    ahead = [t for t in tracks if len(t) >= 6 and any(us(p) and p[0] >= 24 for p in t)]
    pick = ahead or [t for t in tracks if len(t) >= 5 and any(us(p) for p in t)]
    if not pick:
        sys.exit("No trackable low over the US this run")
    storm = min(pick, key=lambda t: min(p[3] for p in t) - 0.6 * len(t))

    members = []
    for m in MEMBERS:
        pts, prev = [], None
        for lead, lat, lon, mb in storm:
            anchor = (prev[1], prev[2]) if prev else (lat, lon)
            cand = [lo for lo in found[(m, lead)] if km((lat, lon), lo[:2]) < 1000]
            if not cand:
                continue
            lo = min(cand, key=lambda q: km(anchor, q[:2]) + 0.5 * km((lat, lon), q[:2]))
            prev = (lead, lo[0], lo[1])
            pts.append([lead, round(lo[0], 2), round(lo[1], 2), round(lo[2], 1)])
        if len(pts) >= 3:
            members.append({"id": m, "pts": pts})
    os.makedirs(a.out, exist_ok=True)
    out = {
        "built": now.strftime("%Y-%m-%d %H:%M UTC"),
        "cycle": cycle,
        "leads": LEADS,
        "storm": [[p[0], round(p[1], 2), round(p[2], 2), round(p[3], 1)] for p in storm],
        "members": members,
    }
    with open(os.path.join(a.out, "lows.json"), "w") as f:
        json.dump(out, f, separators=(",", ":"))
    print(f"cycle {cycle}: storm of {len(storm)} points down to {min(p[3] for p in storm):.0f} mb, {len(members)} members")


if __name__ == "__main__":
    main()
