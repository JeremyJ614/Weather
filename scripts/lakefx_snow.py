"""Lake Effect From Space (W12C): NOAA NOHRSC's 48 hour snowfall analysis (gridded, 0.04 degree,
gauges and radar blended) cropped to the Great Lakes, so the video's 3D snow is measured snow on
a grid, not a handful of spotter reports. Writes <out>/snow.png (one byte a cell: inches x 8,
top row north) and <out>/snow.json (box, size, valid time, deepest spot and the snowbelt towns
with their totals). Run by .github/workflows/data.yml; read via the data branch."""
import io, json, os, sys, urllib.request
from datetime import datetime, timedelta, timezone
import numpy as np
from PIL import Image

out = sys.argv[sys.argv.index("--out") + 1] if "--out" in sys.argv else "site/lakefx"
W, S, E, N = -92.8, 40.6, -74.8, 49.3
D = 0.04
SCALE = 8  # bytes per inch: 255 = 31.9 inches
TOWNS = [
    ("Duluth", "MN", 46.79, -92.10), ("Grand Marais", "MN", 47.75, -90.33), ("Ironwood", "MI", 46.45, -90.17),
    ("Hurley", "WI", 46.45, -90.19), ("Ashland", "WI", 46.59, -90.88), ("Houghton", "MI", 47.12, -88.57),
    ("Calumet", "MI", 47.25, -88.45), ("Marquette", "MI", 46.54, -87.40), ("Negaunee", "MI", 46.50, -87.61),
    ("Munising", "MI", 46.41, -86.65), ("Grand Marais", "MI", 46.67, -85.98), ("Newberry", "MI", 46.35, -85.51),
    ("Sault Ste. Marie", "MI", 46.50, -84.35), ("Paradise", "MI", 46.63, -85.04), ("Gaylord", "MI", 45.03, -84.67),
    ("Petoskey", "MI", 45.37, -84.96), ("Traverse City", "MI", 44.76, -85.62), ("Cadillac", "MI", 44.25, -85.40),
    ("Ludington", "MI", 43.96, -86.45), ("Muskegon", "MI", 43.23, -86.25), ("Grand Rapids", "MI", 42.96, -85.67),
    ("Holland", "MI", 42.79, -86.11), ("Kalamazoo", "MI", 42.29, -85.59), ("South Bend", "IN", 41.68, -86.25),
    ("La Porte", "IN", 41.61, -86.72), ("Michigan City", "IN", 41.71, -86.90), ("Chicago", "IL", 41.88, -87.63),
    ("Milwaukee", "WI", 43.04, -87.91), ("Sheboygan", "WI", 43.75, -87.71), ("Green Bay", "WI", 44.51, -88.01),
    ("Alpena", "MI", 45.06, -83.43), ("Bad Axe", "MI", 43.80, -83.00), ("Detroit", "MI", 42.33, -83.05),
    ("Cleveland", "OH", 41.50, -81.69), ("Chardon", "OH", 41.58, -81.20), ("Ashtabula", "OH", 41.87, -80.79),
    ("Erie", "PA", 42.13, -80.09), ("Jamestown", "NY", 42.10, -79.24), ("Buffalo", "NY", 42.89, -78.88),
    ("Orchard Park", "NY", 42.77, -78.74), ("Hamburg", "NY", 42.72, -78.83), ("Rochester", "NY", 43.16, -77.61),
    ("Syracuse", "NY", 43.05, -76.15), ("Oswego", "NY", 43.46, -76.51), ("Redfield", "NY", 43.56, -75.82),
    ("Watertown", "NY", 43.97, -75.91), ("Lowville", "NY", 43.79, -75.49), ("Owen Sound", "ON", 44.57, -80.94),
    ("London", "ON", 42.98, -81.25), ("Barrie", "ON", 44.39, -79.69), ("Toronto", "ON", 43.65, -79.38),
    ("Thunder Bay", "ON", 48.38, -89.25), ("Wawa", "ON", 47.99, -84.77),
]


def fetch():
    now = datetime.now(timezone.utc)
    t = now.replace(minute=0, second=0, microsecond=0, hour=now.hour // 12 * 12)
    for _ in range(6):
        stamp = t.strftime("%Y%m%d%H")
        url = f"https://www.nohrsc.noaa.gov/snowfall_v2/data/{t:%Y%m}/sfav2_CONUS_48h_{stamp}.tif"
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "StormSync Weather (weather.sswx.space)"})
            data = urllib.request.urlopen(req, timeout=60).read()
            return t, Image.open(io.BytesIO(data))
        except Exception as e:  # not out yet: the one before
            print(f"{stamp}: {e}")
            t -= timedelta(hours=12)
    sys.exit("No NOHRSC 48 hour analysis in the last three days")


valid, im = fetch()
scale = im.tag_v2.get(33550)
tie = im.tag_v2.get(33922)
dx, dy = scale[0], scale[1]
lon0, lat0 = tie[3], tie[4]
a = np.array(im, dtype=np.float32)
x0 = round((W - lon0) / dx)
y0 = round((lat0 - N) / dy)
nx = round((E - W) / D)
ny = round((N - S) / D)
g = a[y0 : y0 + ny, x0 : x0 + nx]
g = np.where(g < 0, 0, g)
q = np.clip(np.round(g * SCALE), 0, 255).astype(np.uint8)
os.makedirs(out, exist_ok=True)
Image.fromarray(q, "L").save(os.path.join(out, "snow.png"), optimize=True)


def at(lat, lon):
    x = int(round((lon - W) / D))
    y = int(round((N - lat) / D))
    if not (0 <= x < nx and 0 <= y < ny):
        return 0.0
    # The most within about 3 km, so a town on a band's edge reads the band.
    return float(g[max(0, y - 1) : y + 2, max(0, x - 1) : x + 2].max())


towns = [
    {"name": n, "st": st, "lat": la, "lon": lo, "inch": round(at(la, lo), 1)}
    for n, st, la, lo in TOWNS
]
towns = sorted([t for t in towns if t["inch"] >= 0.5], key=lambda t: -t["inch"])
iy, ix = np.unravel_index(int(np.argmax(g)), g.shape)
meta = {
    "built": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ"),
    "valid": valid.strftime("%Y-%m-%dT%H:%MZ"),
    "hours": 48,
    "box": [W, S, E, N],
    "nx": nx,
    "ny": ny,
    "scale": SCALE,
    "max": {"inch": round(float(g.max()), 1), "lat": round(N - iy * D, 2), "lon": round(W + ix * D, 2)},
    "towns": towns[:16],
}
with open(os.path.join(out, "snow.json"), "w") as f:
    json.dump(meta, f, separators=(",", ":"))
print(f"lakefx: {valid:%Y-%m-%d %HZ}, max {meta['max']['inch']} in, {len(towns)} towns with snow")
