"""Builds public/geo/us-counties.json: the borders between counties of the lower 48 as lon/lat
lines, drawn faintly over the national maps once they are zoomed to a region (the outlook
graphics' county grid). State borders are left out: every basemap draws those itself.

Source: the US Atlas (Census cartographic boundaries, 1:10m), public domain.
    python3 scripts/build-us-counties.py [path/to/counties-10m.json]
"""

import json
import sys
import urllib.request

URL = "https://cdn.jsdelivr.net/npm/us-atlas@3.0.1/counties-10m.json"
OUT = "public/geo/us-counties.json"
OFFSHORE = {"02", "15", "60", "66", "69", "72", "78"}
# About 2 km: finer than a pixel at the zooms these are drawn at.
TOL = 0.018


def thin(pts, tol):
    """Douglas-Peucker."""
    if len(pts) < 3:
        return pts
    (x0, y0), (x1, y1) = pts[0], pts[-1]
    dx, dy = x1 - x0, y1 - y0
    n = (dx * dx + dy * dy) ** 0.5
    far, at = 0, 0
    for i in range(1, len(pts) - 1):
        x, y = pts[i]
        d = abs(dy * (x - x0) - dx * (y - y0)) / n if n else ((x - x0) ** 2 + (y - y0) ** 2) ** 0.5
        if d > far:
            far, at = d, i
    if far <= tol:
        return [pts[0], pts[-1]]
    return thin(pts[: at + 1], tol)[:-1] + thin(pts[at:], tol)


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else None
    topo = json.load(open(src)) if src else json.load(urllib.request.urlopen(URL, timeout=60))
    sx, sy = topo["transform"]["scale"]
    tx, ty = topo["transform"]["translate"]

    def ids(a):
        if isinstance(a, int):
            yield a if a >= 0 else ~a
        else:
            for b in a:
                yield from ids(b)

    owners = {}
    for g in topo["objects"]["counties"]["geometries"]:
        st = str(g["id"]).zfill(5)[:2]
        if st in OFFSHORE or "arcs" not in g:
            continue
        for i in set(ids(g["arcs"])):
            owners.setdefault(i, []).append(st)
    lines = []
    for i, st in owners.items():
        if len(st) != 2 or st[0] != st[1]:
            continue
        x = y = 0
        pts = []
        for dx, dy in topo["arcs"][i]:
            x += dx
            y += dy
            pts.append((x * sx + tx, y * sy + ty))
        out = []
        for p in thin(pts, TOL):
            q = [round(p[0], 2), round(p[1], 2)]
            if not out or q != out[-1]:
                out.append(q)
        if len(out) > 1:
            lines.append(out)
    json.dump(
        {"type": "Feature", "properties": {}, "geometry": {"type": "MultiLineString", "coordinates": lines}},
        open(OUT, "w"),
        separators=(",", ":"),
    )
    print(len(lines), "lines,", sum(map(len, lines)), "points")


main()
