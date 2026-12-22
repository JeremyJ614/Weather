"""Power outages by county, straight from the utilities' own public outage maps.

DOE's ODIN feed went quiet on 2026-12-08, so this job (.github/workflows/outages.yml, every 30
minutes, free on a public repository) reads the same numbers each utility shows its customers and
writes one small file, kept on the `outages` branch. /api/outages reads that file.

Every number is the utility's own. A utility that doesn't answer is left out and named in
`missing`; nothing is carried over or estimated. Standard library only.

    python3 scripts/outages.py --out site
"""
import argparse
import concurrent.futures as cf
import gzip
import json
import os
import re
import sys
import time
import urllib.request

ATLAS = "https://cdn.jsdelivr.net/npm/us-atlas@3/counties-10m.json"
KUBRA = "https://kubra.io/"

# name, home state (for reports that list counties without one), instance id, view id, and for the
# city utilities whose report has no counties: the one county the whole system sits in.
STORMCENTERS = [
    ("AEP Ohio", "OH", "9c0735d8-b721-4dce-b80b-558e98ce1083", "9b2feb80-69f8-4035-925e-f2acbcf1728e", None),
    ("Appalachian Power", "VA", "6674f49e-0236-4ed8-a40a-b31747557ab7", "8cfe790f-59f3-4ce3-a73f-a9642227411f", None),
    ("Indiana Michigan Power", "IN", "e07a4ffb-83dd-4251-8dad-3fe5a26979b6", "1b319a36-d1cf-443d-9ecf-6267acae0c3a", None),
    ("Public Service Co. of Oklahoma", "OK", "4bb3b3bc-e1c4-448b-b806-e4fc85c3b640", "e2356e43-c76f-4772-bf85-31240a2cc504", None),
    ("SWEPCO", "LA", "9632df6e-a385-400a-b822-b68d268e8e7c", "e51304d0-7052-458d-a5ac-0e1980cca976", None),
    ("AEP Texas", "TX", "3ff6812b-90d8-40cd-97a6-76633226f27b", "6022fe09-5259-4763-892f-5f57463fa6a5", None),
    ("Kentucky Power", "KY", "23dcd38e-2573-4e20-a463-959b11cae011", "60f31606-5702-4a1e-a74c-08d866b7a6fa", None),
    ("Dominion Energy", "VA", "9c691bb6-767e-4532-b00e-286ac9adc223", "38b5394c-8bca-4dfd-ac59-b321615446bd", None),
    ("Georgia Power", "GA", "7b38c047-7950-444b-a25c-9b3e5ab986eb", "67b44af5-3847-4ca3-9f4e-9190aac343d6", None),
    ("Alabama Power", "AL", "7636a60f-7b81-4fb0-a30d-ed79a8e271e7", "c3471c92-6e1b-494b-a884-391139a2cc18", None),
    ("Mississippi Power", "MS", "32c5f878-d103-49e1-8a8a-ad0e2bdb4507", "1521bb54-d36b-4d36-a64d-48a454ee39a0", None),
    ("PSEG Long Island", "NY", "48006d55-45bb-40a4-99a6-1289326f0d0d", "fb50e444-70e5-4b69-b868-28463b5dbd19", None),
    ("PSE&G", "NJ", "79d82478-c10a-4956-a045-89de3cda618c", "bdb7f5be-1c1a-46fa-862e-ebdf21851d2e", None),
    ("National Grid Massachusetts", "MA", "9cb2e5b7-d321-4575-a552-4ae7078cbc31", "ec79df5b-2c54-4fb9-a86a-b20775678236", None),
    ("National Grid New York", "NY", "9cb2e5b7-d321-4575-a552-4ae7078cbc31", "1b69b604-7588-4753-8591-9f135a962a2f", None),
    ("Rhode Island Energy", "RI", "393d3a78-496f-47b2-8b2b-37dba783f74d", "a7550a16-7c24-4db6-9905-24ae444ff947", None),
    ("Ameren", "MO", "92e209c0-35c3-4ec2-9ce9-30d87a55706f", "9b7c2416-cb0c-4845-99c7-7b31041038a2", None),
    ("Evergy", "KS", "b1493825-4ee3-4706-a986-99a763a733db", "c1062d22-2919-487c-9000-e21b72b62278", None),
    ("Oncor", "TX", "560abba3-7881-4741-b538-ca416b58ba1e", "ca124b24-9a06-4b19-aeb3-1841a9c962e1", None),
    ("LG&E and KU", "KY", "877fd1e9-4162-473f-b782-d8a53a85326b", "a6cee9e4-312b-4b77-9913-2ae371eb860d", None),
    ("Austin Energy", "TX", "dd9c446f-f6b8-43f9-8f80-83f5245c60a1", "76446308-a901-4fa3-849c-3dd569933a51", "48453"),
    ("OG&E", "OK", "dc85f79f-59f9-4e9e-9557-b3a9bee7e0ce", "8fe9d356-96bc-41f1-b353-6720eb408936", None),
    ("CPS Energy", "TX", "912c6202-c3f4-491c-a8c1-726157725e92", "812092c0-153f-4a7f-8c58-e1af1cb740b7", "48029"),
    ("PNM", "NM", "b6fe87bc-3c82-4afe-b7f0-7eee93a32dfa", "92a8c818-17ed-401d-89be-73e5ae60ee5b", None),
    ("FirstEnergy Ohio", "OH", "6c715f0e-bbec-465f-98cc-0b81623744be", "db9c3f02-0a06-4672-a357-0f676eb75bfa", None),
    ("FirstEnergy Pennsylvania", "PA", "6c715f0e-bbec-465f-98cc-0b81623744be", "8587e451-e258-4692-b5e8-28010506d51a", None),
    ("Jersey Central Power & Light", "NJ", "6c715f0e-bbec-465f-98cc-0b81623744be", "fcd7c23d-de37-4471-8ca3-37c3260f94fa", None),
    ("FirstEnergy Maryland and West Virginia", "WV", "6c715f0e-bbec-465f-98cc-0b81623744be", "5ed3ddf1-3a6f-4cfd-8957-eba54b5baaad", None),
    ("Versant Power", "ME", "6abd095a-98f2-40a2-bb75-d51133d0c2c8", "05bfafbb-0ad1-4ff1-8287-d32fd1ed7fce", None),
    ("Central Hudson", "NY", "d19170d4-3357-4f67-bc30-e88f85fc85c8", "7e22d4b2-8c3d-4625-adc1-ffcdd2944de0", None),
    ("JEA", "FL", "2bb4315d-ff9d-4937-a231-57b8a9df189c", "40a074f2-b303-42b7-b717-ed7d9d2ad9e2", "12031"),
]
ENTERGY = [
    ("Entergy Louisiana", "LA", "EntergyLouisiana"),
    ("Entergy New Orleans", "LA", "EntergyNOLA"),
    ("Entergy Texas", "TX", "EntergyTexas"),
    ("Entergy Arkansas", "AR", "EntergyArkansas"),
    ("Entergy Mississippi", "MS", "EntergyMississippi"),
]
CAL_OES = (
    "https://services.arcgis.com/BLN4oKB0N1YSgvY8/arcgis/rest/services/Power_Outages_(View)/FeatureServer/2"
)
PSE = "https://www.pse.com/api/sitecore/OutageMap/AnonymoussMapListView"
SCL = "https://utilisocial.io/datacapable/v2/p/scl/map/events"

STATES = dict(
    p.split(":")
    for p in (
        "01:AL 02:AK 04:AZ 05:AR 06:CA 08:CO 09:CT 10:DE 11:DC 12:FL 13:GA 15:HI 16:ID 17:IL 18:IN 19:IA 20:KS "
        "21:KY 22:LA 23:ME 24:MD 25:MA 26:MI 27:MN 28:MS 29:MO 30:MT 31:NE 32:NV 33:NH 34:NJ 35:NM 36:NY 37:NC "
        "38:ND 39:OH 40:OK 41:OR 42:PA 44:RI 45:SC 46:SD 47:TN 48:TX 49:UT 50:VT 51:VA 53:WA 54:WV 55:WI 56:WY"
    ).split()
)
NAMES = {
    "AL": "Alabama", "AR": "Arkansas", "CA": "California", "FL": "Florida", "GA": "Georgia", "IA": "Iowa",
    "IL": "Illinois", "IN": "Indiana", "KS": "Kansas", "KY": "Kentucky", "LA": "Louisiana", "MA": "Massachusetts",
    "MD": "Maryland", "ME": "Maine", "MI": "Michigan", "MO": "Missouri", "MS": "Mississippi",
    "NC": "North Carolina", "NH": "New Hampshire", "NJ": "New Jersey", "NM": "New Mexico", "NY": "New York",
    "OH": "Ohio", "OK": "Oklahoma", "PA": "Pennsylvania", "RI": "Rhode Island", "TN": "Tennessee",
    "TX": "Texas", "VA": "Virginia", "VT": "Vermont", "WA": "Washington", "WV": "West Virginia",
}
CODE = {**{v.lower(): k for k, v in NAMES.items()}, **{k.lower(): k for k in NAMES}}


def get(url, timeout=25, tries=3):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (outage-map)"})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                b = r.read()
            return json.loads(gzip.decompress(b) if b[:2] == b"\x1f\x8b" else b)
        except Exception:
            if i == tries - 1:
                raise
            time.sleep(2 * (i + 1))


# ---- County outlines (us-atlas, from the Census Bureau) ----


class Atlas:
    def __init__(self):
        t = get(ATLAS)
        (sx, sy), (tx, ty) = t["transform"]["scale"], t["transform"]["translate"]
        self.arcs = []
        for arc in t["arcs"]:
            x = y = 0
            pts = []
            for dx, dy in arc:
                x, y = x + dx, y + dy
                pts.append((round(x * sx + tx, 3), round(y * sy + ty, 3)))
            self.arcs.append(pts)
        self.geo = {}
        self.label = {}
        self.index = {}
        for g in t["objects"]["counties"]["geometries"]:
            fips, st = g["id"], STATES.get(g["id"][:2])
            if not st:
                continue
            self.geo[fips] = g
            self.label[fips] = g["properties"]["name"]
            self.index.setdefault((st, norm(g["properties"]["name"])), []).append(fips)

    def ring(self, idx):
        out = []
        for i in idx:
            a = self.arcs[i] if i >= 0 else self.arcs[~i][::-1]
            out += a[1:] if out else a
        kept = [p for k, p in enumerate(out) if k == 0 or p != out[k - 1]]
        return kept if len(kept) >= 4 else out

    def polygons(self, fips):
        g = self.geo[fips]
        polys = [g["arcs"]] if g["type"] == "Polygon" else g["arcs"]
        return [[self.ring(r) for r in p] for p in polys]

    def geometry(self, fips):
        return {"type": "MultiPolygon", "coordinates": self.polygons(fips)}

    def find(self, st, raw):
        """County name as the utility writes it → FIPS. An independent city that shares a county's
        name (Richmond, Roanoke, Baltimore) is the higher FIPS code (510 and up)."""
        city = bool(re.search(r"\bcity\b", raw, re.I))
        hits = self.index.get((st, norm(raw))) or self.index.get((st, norm(re.sub(r"\bcity( of)?\b", "", raw, flags=re.I))))
        if not hits:
            return None
        hits = sorted(hits)
        return hits[-1] if city else hits[0]

    def at(self, st, lon, lat):
        for fips in self.geo:
            if STATES[fips[:2]] != st:
                continue
            for poly in self.polygons(fips):
                r, inside = poly[0], False
                for (x1, y1), (x2, y2) in zip(r, r[1:] + r[:1]):
                    if (y1 > lat) != (y2 > lat) and lon < (x2 - x1) * (lat - y1) / (y2 - y1) + x1:
                        inside = not inside
                if inside:
                    return fips
        # A point just offshore (the outline is simplified): the county with the nearest coast,
        # within about ten miles.
        best = min(
            ((x - lon) ** 2 * 0.46 + (y - lat) ** 2, fips)
            for fips in self.geo
            if STATES[fips[:2]] == st
            for poly in self.polygons(fips)
            for x, y in poly[0]
        )
        return best[1] if best[0] < 0.15**2 else None


def norm(s):
    s = s.lower().replace("&", "and")
    s = re.sub(r"\b(county|parish|borough|co)\b\.?", "", s)
    s = re.sub(r"^e\.\s*", "east ", s)
    s = re.sub(r"^w\.\s*", "west ", s)
    s = re.sub(r"\bst\b\.?", "saint", s)
    s = re.sub(r"\bste\b\.?", "sainte", s)
    return re.sub(r"[^a-z]", "", s)


# ---- Readers: each returns [(fips, out, served or None, ert or None)] ----


def num(v):
    if isinstance(v, dict):
        v = v.get("val")
    try:
        return max(0, int(float(v)))
    except (TypeError, ValueError):
        return 0


def ert(v):
    v = str(v or "")
    return v if re.match(r"\d{4}-\d\d-\d\dT", v) else None


def county_nodes(nodes, st):
    """The report's county rows, whatever they are nested under. A state above them wins."""
    for n in nodes or []:
        name = str(n.get("name") or "")
        here = CODE.get(name.strip().lower(), st) if "county" not in str(n.get("key")).lower() else st
        if "county" in str(n.get("key")).lower():
            yield here, name, n
        else:
            yield from county_nodes(n.get("areas"), here)


def stormcenter(atlas, u):
    name, st, inst, view, whole = u
    base = f"{KUBRA}stormcenter/api/v1/stormcenters/{inst}/views/{view}"
    state = get(f"{base}/currentState?preview=false")
    conf = get(f"{base}/configuration/{state['stormcenterDeploymentId']}?preview=false")["config"]
    folder = state["data"]["interval_generation_data"]
    unmatched, best = [], []
    for rep in conf["reports"]["data"]["interval_generation_data"]:
        data = get(f"{KUBRA}{folder}/{rep['source']}")["file_data"]
        nodes = data if isinstance(data, list) else data.get("areas") or []
        if whole:
            return [(whole, sum(num(n.get("cust_a")) for n in nodes), sum(num(n.get("cust_s")) for n in nodes) or None, None)], []
        rows = []
        miss = []
        for s, county, n in county_nodes(nodes, st):
            # FirstEnergy's Maryland report has no state on it and sits beside West Virginia's.
            fips = atlas.find(s, county) or (atlas.find("MD", county) if s == "WV" else None)
            if fips:
                rows.append((fips, num(n.get("cust_a")), num(n.get("cust_s")) or None, ert(n.get("etr"))))
            else:
                miss.append(f"{county} {s}: {num(n.get('cust_a'))}")
        # Maryland and West Virginia come as two reports; everyone else has one county report.
        best += rows
        unmatched += miss
    if not best:
        raise ValueError("no county report")
    return best, unmatched


def entergy(atlas, u):
    name, st, key = u
    rows, miss = [], []
    for c in get(f"https://entergy.datacapable.com/datacapable/v1/entergy/{key}/county"):
        fips = atlas.find(st, c["county"])
        if fips:
            rows.append((fips, num(c["customersAffected"]), num(c["customersServed"]) or None, None))
        else:
            miss.append(f"{c['county']} {st}: {num(c['customersAffected'])}")
    return rows, miss


def california(atlas):
    meta = get(f"{CAL_OES}?f=json")
    age = time.time() * 1000 - meta["editingInfo"]["dataLastEditDate"]
    if age > 24 * 3600e3:
        raise ValueError("Cal OES is out of date")
    rows, miss = [], []
    q = "query?where=1%3D1&outFields=NAME,Number_Impacted_Customers&returnGeometry=false&f=json"
    for f in get(f"{CAL_OES}/{q}")["features"]:
        a = f["attributes"]
        fips = atlas.find("CA", a["NAME"])
        if fips:
            rows.append((fips, num(a["Number_Impacted_Customers"]), None, None))
        else:
            miss.append(f"{a['NAME']} CA")
    return rows, miss


def points(atlas, pts):
    """Outage points → county sums (Puget Sound Energy and Seattle City Light list each outage)."""
    by, lost = {}, 0
    for lon, lat, n in pts:
        fips = atlas.at("WA", lon, lat)
        if fips:
            by[fips] = by.get(fips, 0) + n
        else:
            lost += n
    return [(f, n, None, None) for f, n in by.items()], ([f"off the map: {lost}"] if lost else [])


def pse(atlas):
    pts = []
    for x in get(PSE)["PseMap"]:
        d = x["DataProvider"]
        p = d["PointOfInterest"]
        n = next((num(str(a["Value"]).replace(",", "")) for a in d["Attributes"] if a["Name"] == "Customers impacted"), 0)
        pts.append((float(p["Longitude"]), float(p["Latitude"]), n))
    return points(atlas, pts)


def scl(atlas):
    return points(atlas, [(e["longitude"], e["latitude"], num(e["numPeople"])) for e in get(SCL)])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="site")
    a = ap.parse_args()
    atlas = Atlas()
    jobs = [(u[0], (lambda u=u: stormcenter(atlas, u))) for u in STORMCENTERS]
    jobs += [(u[0], (lambda u=u: entergy(atlas, u))) for u in ENTERGY]
    jobs += [
        ("California utilities (Cal OES)", lambda: california(atlas)),
        ("Puget Sound Energy", lambda: pse(atlas)),
        ("Seattle City Light", lambda: scl(atlas)),
    ]

    def run(j):
        try:
            return (j[0], *j[1](), None)
        except Exception as e:
            return j[0], [], [], f"{type(e).__name__}: {e}"[:120]

    utilities, missing, rows, geo = [], [], [], {}
    with cf.ThreadPoolExecutor(10) as ex:
        for name, got, unmatched, err in ex.map(run, jobs):
            if err:
                missing.append(name)
                print(f"  MISSING {name}: {err}", file=sys.stderr)
                continue
            out = sum(r[1] for r in got)
            served = sum(r[2] or 0 for r in got)
            utilities.append({"name": name, "out": out, "served": served or None, "counties": len({r[0] for r in got})})
            print(f"  {name}: {out:,} out of {served:,} in {len(got)} counties" + (f"; unmatched {unmatched}" if unmatched else ""))
            for fips, n, s, e in got:
                rows.append([fips, name, n, s, e])
                if n and fips not in geo:
                    geo[fips] = atlas.geometry(fips)
    # Half the list failing is our problem (network, format), not a calm day: keep the last good file.
    if len(utilities) < len(jobs) / 2:
        sys.exit(f"only {len(utilities)} of {len(jobs)} utilities answered")
    doc = {
        "built": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "utilities": utilities,
        "missing": missing,
        "counties": {f: [atlas.label[f], STATES[f[:2]]] for f in sorted({r[0] for r in rows})},
        # Every county a utility reports, zero included: "nobody out" and "no data" are different.
        "rows": rows,
        "geo": geo,
    }
    os.makedirs(a.out, exist_ok=True)
    p = os.path.join(a.out, "outages.json")
    with open(p, "w") as f:
        json.dump(doc, f, separators=(",", ":"))
    print(f"{len(utilities)} utilities, {sum(u['out'] for u in utilities):,} customers out, "
          f"{len(doc['counties'])} counties, {os.path.getsize(p) // 1024} kB")


if __name__ == "__main__":
    main()
