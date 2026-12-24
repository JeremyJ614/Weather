"""Dot Matrix basemap data (docs/archive/13-FIX-LIST-43-SPEC.md §2.4).

An even grid of dots over US land in Web Mercator meters (so the spacing is even on screen),
each carrying its elevation from the free AWS Terrarium tiles. Five levels keep about 6 px
between dots at every zoom (src/features/map/styles/dots.ts reads them):

  public/maps/dots/base.json   levels 0-2: {"0": [[lon*100, lat*100, elev/10], ...], ...}
  public/maps/dots/3/x_y.json  level 3 in 5-degree cells (x = (lon+180)//5, y = (lat+90)//5)
  public/maps/dots/4/x_y.json  level 4, same cells
  public/maps/dots/index.json  which cells exist per chunked level

Run: python3 scripts/maps/dot_grid.py [cache_dir]   (needs numpy, scipy, pillow, shapely>=2, pyshp)
Re-run only if the levels change; the output is committed.
"""

import io, json, math, os, sys, urllib.request, zipfile
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import shapefile
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates
from shapely import contains_xy, prepare
from shapely.geometry import shape
from shapely.validation import make_valid

CACHE = sys.argv[1] if len(sys.argv) > 1 else ".cache/dots"
OUT = os.path.join(os.path.dirname(__file__), "..", "..", "public", "maps", "dots")
TERRARIUM = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
NE = "https://naciscdn.org/naturalearth/10m/cultural/ne_10m_admin_0_countries_lakes.zip"
R = 6378137.0
# Zoom where each level is centered; spacing = 6 px at that zoom (256-px tiles).
CENTERS = [2.5, 3.5, 4.5, 5.5, 6.5]
CHUNKED = {3, 4}
REGIONS = [(-125.5, 24.0, -66.5, 49.6), (-180.0, 51.0, -129.5, 71.6), (-160.6, 18.8, -154.6, 22.4)]
Z = 6


def fetch(url, path):
    if not os.path.exists(path):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        req = urllib.request.Request(url, headers={"User-Agent": "sswx-dot-grid"})
        with urllib.request.urlopen(req, timeout=60) as r:
            data = r.read()
        with open(path, "wb") as f:
            f.write(data)
    return path


def us_polygon():
    z = fetch(NE, f"{CACHE}/ne_countries.zip")
    with zipfile.ZipFile(z) as zf:
        shp = next(n for n in zf.namelist() if n.endswith(".shp"))
        dbf, shx = shp[:-4] + ".dbf", shp[:-4] + ".shx"
        r = shapefile.Reader(shp=io.BytesIO(zf.read(shp)), dbf=io.BytesIO(zf.read(dbf)), shx=io.BytesIO(zf.read(shx)))
    fields = [f[0] for f in r.fields[1:]]
    for s in r.iterShapeRecords():
        if dict(zip(fields, s.record))["ADM0_A3"] == "USA":
            return make_valid(shape(s.shape.__geo_interface__))
    raise SystemExit("USA not found")


def tx(lon):
    return int((lon + 180) / 360 * 2**Z)


def ty(lat):
    return int((1 - math.log(math.tan(math.radians(lat)) + 1 / math.cos(math.radians(lat))) / math.pi) / 2 * 2**Z)


def mosaic(w, s, e, n):
    x0, x1, y0, y1 = tx(w), min(tx(e), 2**Z - 1), ty(n), ty(s)
    tiles = [(x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]
    with ThreadPoolExecutor(8) as ex:
        paths = list(ex.map(lambda t: fetch(TERRARIUM.format(z=Z, x=t[0], y=t[1]), f"{CACHE}/t/{Z}/{t[0]}/{t[1]}.png"), tiles))
    A = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256), np.float32)
    for (x, y), p in zip(tiles, paths):
        a = np.asarray(Image.open(p).convert("RGB"), np.float32)
        A[(y - y0) * 256 : (y - y0 + 1) * 256, (x - x0) * 256 : (x - x0 + 1) * 256] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
    A = gaussian_filter(A, 1.2)

    def sample(lon, lat):
        X = (lon + 180) / 360 * 2**Z
        Y = (1 - np.log(np.tan(np.radians(lat)) + 1 / np.cos(np.radians(lat))) / np.pi) / 2 * 2**Z
        return map_coordinates(A, [(Y - y0) * 256, (X - x0) * 256], order=1, mode="nearest")

    return sample


def merc(lon, lat):
    return np.radians(lon) * R, np.log(np.tan(np.pi / 4 + np.radians(lat) / 2)) * R


def unmerc(x, y):
    return np.degrees(x / R), np.degrees(2 * np.arctan(np.exp(y / R)) - np.pi / 2)


def main():
    us = us_polygon()
    prepare(us)
    samplers = [mosaic(*b) for b in REGIONS]
    levels = []
    for i, zc in enumerate(CENTERS):
        step = 6 * 2 * math.pi * R / 256 / 2**zc
        pts = []
        for (w, s, e, n), sample in zip(REGIONS, samplers):
            (x0, y0), (x1, y1) = merc(np.array(w), np.array(s)), merc(np.array(e), np.array(n))
            xs = np.arange(math.floor(x0 / step), math.ceil(x1 / step) + 1) * step
            ys = np.arange(math.floor(y0 / step), math.ceil(y1 / step) + 1) * step
            gx, gy = np.meshgrid(xs, ys)
            lon, lat = unmerc(gx.ravel(), gy.ravel())
            keep = contains_xy(us, lon, lat) & (lon >= w) & (lon <= e) & (lat >= s) & (lat <= n)
            lon, lat = lon[keep], lat[keep]
            el = np.maximum(sample(lon, lat), 0)
            pts += [[int(round(a * 100)), int(round(b * 100)), int(round(c / 10))] for a, b, c in zip(lon, lat, el)]
        # Unique (AK/regions never overlap, but the grid edges can repeat a point).
        pts = sorted({(p[0], p[1]): p for p in pts}.values())
        levels.append(pts)
        print(f"level {i}: {len(pts)} dots at {step / 1000:.1f} km")
    os.makedirs(OUT, exist_ok=True)
    dump = lambda path, obj: json.dump(obj, open(path, "w"), separators=(",", ":"))
    dump(f"{OUT}/base.json", {str(i): levels[i] for i in range(len(levels)) if i not in CHUNKED})
    index = {}
    for i in sorted(CHUNKED):
        cells = {}
        for p in levels[i]:
            cells.setdefault(f"{int((p[0] / 100 + 180) // 5)}_{int((p[1] / 100 + 90) // 5)}", []).append(p)
        os.makedirs(f"{OUT}/{i}", exist_ok=True)
        for k, v in cells.items():
            dump(f"{OUT}/{i}/{k}.json", v)
        index[str(i)] = sorted(cells)
    dump(f"{OUT}/index.json", index)


if __name__ == "__main__":
    main()
