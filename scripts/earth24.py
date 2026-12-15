"""
Earth in 24 Hours (W4-12): lightning for the globe video. GOES East and GOES West's Geostationary
Lightning Mappers (GLM, NOAA's open AWS buckets) sampled three times an hour (20 seconds each)
for the last 24 hours, rounded to a tenth of a degree. The video's clouds come from NASA GIBS
GeoColor frames for the same hours, so `end` ties the two together.

    python3 scripts/earth24.py --out site/earth24

Output earth.json: built, end (ISO hour, the last frame), hours: 24 lists of [lat*10, lon*10, ...]
(oldest first).
"""

import argparse, io, json, os, random, re, sys, urllib.request
from datetime import datetime, timedelta, timezone
import h5py

SATS = ["noaa-goes19", "noaa-goes18"]
PER_HOUR = 3
CAP = 900


def get(url, tries=3):
    for k in range(tries):
        try:
            with urllib.request.urlopen(url, timeout=60) as r:
                return r.read()
        except Exception as e:  # noqa: BLE001
            if k == tries - 1:
                print(f"miss {url}: {e}", file=sys.stderr)
    return None


def keys(bucket, t):
    raw = get(f"https://{bucket}.s3.amazonaws.com/?list-type=2&prefix=GLM-L2-LCFA/{t:%Y/%j/%H}/")
    return re.findall(r"<Key>([^<]+\.nc)</Key>", raw.decode()) if raw else []


def flashes(bucket, key):
    raw = get(f"https://{bucket}.s3.amazonaws.com/{key}")
    if not raw:
        return []
    with h5py.File(io.BytesIO(raw), "r") as f:
        return list(zip(f["flash_lat"][:].tolist(), f["flash_lon"][:].tolist()))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    now = datetime.now(timezone.utc)
    end = now.replace(minute=0, second=0, microsecond=0) - timedelta(hours=2)
    rnd = random.Random(24)
    hours = []
    total = 0
    for k in range(23, -1, -1):
        t = end - timedelta(hours=k)
        seen = set()
        for b in SATS:
            ks = keys(b, t)
            if not ks:
                continue
            for i in range(PER_HOUR):
                for lat, lon in flashes(b, ks[min(len(ks) - 1, i * len(ks) // PER_HOUR)]):
                    seen.add((round(lat * 10), round(lon * 10)))
        pts = sorted(seen)
        if len(pts) > CAP:
            pts = sorted(rnd.sample(pts, CAP))
        hours.append([v for p in pts for v in p])
        total += len(pts)
    if total == 0:
        sys.exit("No GLM flashes read")
    os.makedirs(a.out, exist_ok=True)
    out = {"built": now.strftime("%Y-%m-%d %H:%M UTC"), "end": end.strftime("%Y-%m-%dT%H:00:00Z"), "hours": hours}
    p = os.path.join(a.out, "earth.json")
    with open(p, "w") as f:
        json.dump(out, f, separators=(",", ":"))
    print(f"{total} flash spots, {os.path.getsize(p) // 1024} KB")


if __name__ == "__main__":
    main()
