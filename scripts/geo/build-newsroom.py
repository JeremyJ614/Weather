#!/usr/bin/env python3
"""Packs the Newsroom's own map (9.1) from Natural Earth, which is in the public domain, so a
station can air it without clearing rights.

    python3 scripts/geo/build-newsroom.py <folder with the Natural Earth files>

Writes public/geo/newsroom.json (coast, lakes, rivers, borders, Interstates) and
public/geo/newsroom-roads.json (US highways, for close views). Coordinates are thousandths of a
degree, each point a step from the one before. Needs `pip install shapely`.
"""
import json, struct, sys
from collections import defaultdict
from pathlib import Path
from shapely.geometry import LineString, MultiLineString, box, shape
from shapely.ops import linemerge, unary_union

SRC = Path(sys.argv[1])
OUT = Path(__file__).resolve().parents[2] / "public" / "geo"
AREA = box(-172, 8, -50, 72)
NEAR = box(-130, 20, -62, 53)


def load(name):
    return json.loads((SRC / name).read_text())["features"]


def pack(points):
    out, px, py = [], 0, 0
    for i, (x, y, *_) in enumerate(points):
        a, b = round(x * 1000), round(y * 1000)
        if i and a == px and b == py:
            continue
        out += [a - px, b - py]
        px, py = a, b
    return out


def rings(geom, tol, least):
    out = []
    for p in getattr(geom, "geoms", [geom]):
        if p.geom_type != "Polygon" or p.area < least:
            continue
        s = p.simplify(tol)
        for r in [s.exterior, *s.interiors]:
            q = pack(r.coords)
            if len(q) >= 8:
                out.append(q)
    return out


def lines(geom, tol, least=0.0):
    out = []
    for l in getattr(geom, "geoms", [geom]):
        if l.geom_type not in ("LineString", "LinearRing") or l.length < least:
            continue
        q = pack(l.simplify(tol).coords)
        if len(q) >= 4:
            out.append(q)
    return out


def merged(parts):
    parts = [p for p in parts if not p.is_empty]
    flat = []
    for p in parts:
        flat += [g for g in getattr(p, "geoms", [p]) if g.geom_type == "LineString"]
    if not flat:
        return MultiLineString([])
    return linemerge(MultiLineString(flat))


def roads():
    f = (SRC / "roads.dbf").read_bytes()
    n, head, size = struct.unpack("<IHH", f[4:12])
    at, pos, o = {}, 1, 32
    while f[o] != 0x0D:
        name = f[o : o + 11].split(b"\0")[0].decode()
        at[name] = (pos, f[o + 16])
        pos += f[o + 16]
        o += 32
    rec = lambda i, k: f[head + i * size + at[k][0] : head + i * size + sum(at[k])].decode("latin1").strip()
    shp = (SRC / "roads.shp").read_bytes()
    p, i = 100, 0
    while p < len(shp):
        length = struct.unpack(">i", shp[p + 4 : p + 8])[0] * 2
        body = shp[p + 8 : p + 8 + length]
        p += 8 + length
        kind = rec(i, "class")
        if rec(i, "country") == "United States" and kind in ("Interstate", "Federal") and rec(i, "number"):
            if struct.unpack("<i", body[:4])[0] in (3, 13, 23):
                np, nq = struct.unpack("<ii", body[36:44])
                starts = list(struct.unpack(f"<{np}i", body[44 : 44 + 4 * np])) + [nq]
                xy = struct.unpack(f"<{2 * nq}d", body[44 + 4 * np : 44 + 4 * np + 16 * nq])
                for a, b in zip(starts, starts[1:]):
                    if b - a > 1:
                        yield kind, rec(i, "number"), LineString([(xy[2 * j], xy[2 * j + 1]) for j in range(a, b)])
        i += 1


def by_number(kind, tol, least):
    groups = defaultdict(list)
    for k, num, line in ROADS:
        if k == kind:
            groups[num].append(line)
    out = {}
    for num, parts in groups.items():
        q = lines(merged(parts), tol, least)
        if q:
            out[num] = q
    return dict(sorted(out.items(), key=lambda kv: (len(kv[0]), kv[0])))


land = unary_union([shape(f["geometry"]).buffer(0) for f in load("land10.json")]).intersection(AREA)
lakes = [shape(f["geometry"]).buffer(0) for n in ("lakes10.json", "lakena.json") for f in load(n) if f["geometry"]]
lakes = unary_union([l for l in lakes if l.intersects(NEAR) and l.area > 0.002]).intersection(AREA)
rivers = defaultdict(list)
for n in ("riv10.json", "rivna.json"):
    for f in load(n):
        g, p = f["geometry"], {k.lower(): v for k, v in f["properties"].items()}
        if not g or "Intermittent" in str(p.get("featurecla")):
            continue
        rank = p.get("scalerank", 12)
        if rank > (9 if n == "riv10.json" else 10):
            continue
        s = shape(g).intersection(NEAR)
        if not s.is_empty:
            rivers[1 if rank <= 4 else 2 if rank <= 7 else 3].append(s)
abroad = merged(
    [
        shape(f["geometry"]).intersection(AREA)
        for f in load("lines10.json")
        if f["geometry"] and {k.lower(): v for k, v in f["properties"].items()}.get("adm0_a3") in ("CAN", "MEX")
    ]
)
borders = merged([shape(f["geometry"]).intersection(AREA) for f in load("borders10.json") if f["geometry"]])
ROADS = list(roads())

near = land.intersection(NEAR)
far = land.difference(NEAR)
data = {
    "land": rings(near, 0.004, 0.00004) + rings(far, 0.03, 0.02),
    "lakes": rings(lakes, 0.003, 0.002),
    "rivers": [[w, *q] for w in sorted(rivers) for q in lines(merged(rivers[w]), 0.006, 0.12)],
    "abroad": lines(abroad, 0.02, 0.05),
    "borders": lines(borders, 0.01, 0.05),
    "roads": by_number("Interstate", 0.004, 0.02),
}
for name, body in (("newsroom.json", data), ("newsroom-roads.json", {"roads": by_number("Federal", 0.006, 0.05)})):
    text = json.dumps(body, separators=(",", ":"))
    (OUT / name).write_text(text)
    import gzip

    print(name, len(text) // 1024, "KB,", len(gzip.compress(text.encode(), 9)) // 1024, "KB packed")
for k, v in data.items():
    print(k, len(v), len(json.dumps(v, separators=(",", ":"))) // 1024, "KB")
