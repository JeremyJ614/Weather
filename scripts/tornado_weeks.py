#!/usr/bin/env python3
"""
Tornado Alley Through the Year (W4-30): the weekly tornado climatology the video plays.

Reads the tornado list already bundled with the app (src/lib/climo/tornado.json, built from
SPC's tornado database) and writes src/lib/climo/tornado-weeks.json:
  - grid: average tornadoes per year starting in each 1 degree box, for each of 52 weeks of the
    year, over the last 30 finished years. Smoothed in space (Gaussian, 1.2 degrees, about 130
    km, the way SPC smooths its own climatology) and in time (Gaussian, 1 week, wrapping from
    December into January). Stored as bytes (square root scale) in base64.
  - us: average tornadoes in the whole country each week (same time smoothing).
  - states: each state's peak week, its average that week and its average year.
  - zone: the middle of each week's hot zone (boxes at 70% or more of the week's top value).
No packages beyond Python itself. Run after the tornado database is rebuilt each year:
  python3 -I scripts/tornado_weeks.py
"""
import base64, json, math, os
from datetime import date

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
SRC = os.path.join(ROOT, "src", "lib", "climo", "tornado.json")
OUT = os.path.join(ROOT, "src", "lib", "climo", "tornado-weeks.json")

d = json.load(open(SRC))
last = d["last"]
first = last - 29
LAT0, LON0, STEP, W, H, WK = 24.0, -125.0, 1.0, 60, 27, 52

raw = [[0.0] * (W * H) for _ in range(WK)]
us = [0.0] * WK
st_wk = {}
for rec in d["pts"].split(";"):
    f = rec.split(",")
    if len(f) < 9:
        continue
    ymd = f[5]
    y = int(ymd[:4])
    if y < first or y > last:
        continue
    doy = date(y, int(ymd[4:6]), int(ymd[6:8])).timetuple().tm_yday
    wk = min(WK - 1, (doy - 1) // 7)
    lat, lon = int(f[0]) / 100, int(f[1]) / 100
    us[wk] += 1
    st_wk.setdefault(f[8], [0.0] * WK)[wk] += 1
    gx = int((lon - LON0) / STEP)
    gy = int((lat - LAT0) / STEP)
    if 0 <= gx < W and 0 <= gy < H:
        raw[wk][gy * W + gx] += 1

years = last - first + 1

def tsmooth(arr, sigma=1.0):
    ker = [math.exp(-(k * k) / (2 * sigma * sigma)) for k in range(-3, 4)]
    s = sum(ker)
    ker = [k / s for k in ker]
    return [sum(arr[(i + k - 3) % WK] * ker[k] for k in range(7)) for i in range(WK)]

# Time smoothing per box.
grid = [[0.0] * (W * H) for _ in range(WK)]
for c in range(W * H):
    col = tsmooth([raw[w][c] for w in range(WK)])
    for w in range(WK):
        grid[w][c] = col[w] / years

# Space smoothing (Gaussian, separable, sigma 1.2 boxes, cos(lat) ignored at this scale).
SIG = 1.2
R = 4
ker = [math.exp(-(k * k) / (2 * SIG * SIG)) for k in range(-R, R + 1)]
ks = sum(ker)
ker = [k / ks for k in ker]
for w in range(WK):
    g = grid[w]
    tmp = [0.0] * (W * H)
    for y in range(H):
        for x in range(W):
            tmp[y * W + x] = sum(g[y * W + x + k - R] * ker[k] for k in range(2 * R + 1) if 0 <= x + k - R < W)
    out = [0.0] * (W * H)
    for y in range(H):
        for x in range(W):
            out[y * W + x] = sum(tmp[(y + k - R) * W + x] * ker[k] for k in range(2 * R + 1) if 0 <= y + k - R < H)
    grid[w] = out

top = max(max(g) for g in grid)
buf = bytearray()
zone = []
for w in range(WK):
    g = grid[w]
    m = max(g)
    sx = sy = sw = 0.0
    for c, v in enumerate(g):
        buf.append(min(255, round(255 * math.sqrt(v / top))))
        if v >= 0.7 * m:
            sx += (LON0 + (c % W + 0.5) * STEP) * v
            sy += (LAT0 + (c // W + 0.5) * STEP) * v
            sw += v
    zone.append([round(sy / sw, 2), round(sx / sw, 2)])

us_s = tsmooth(us)
states = {}
for st, arr in sorted(st_wk.items()):
    a = tsmooth(arr)
    pk = max(range(WK), key=lambda i: a[i])
    states[st] = [pk, round(a[pk] / years, 2), round(sum(arr) / years, 1)]

json.dump(
    {
        "years": [first, last],
        "lat0": LAT0,
        "lon0": LON0,
        "step": STEP,
        "w": W,
        "h": H,
        "top": round(top, 4),
        "grid": base64.b64encode(bytes(buf)).decode(),
        "us": [round(v / years, 1) for v in us_s],
        "states": states,
        "zone": zone,
    },
    open(OUT, "w"),
    separators=(",", ":"),
)
print("wrote", OUT, os.path.getsize(OUT), "bytes;", years, "years")
