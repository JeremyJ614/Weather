"""StormScope live (docs/13 §14): for each active NWS Tornado Warning (up to 3), build a volume
from the nearest WSR-88D's newest scan and keep the newest 12 on the scope-live branch.
Usage: python live.py SITE_DIR [--radar K... --time ... --lat --lon --name ...]  (owner lab)"""
import json, math, os, shutil, subprocess, sys, urllib.request
from datetime import datetime, timezone

site = sys.argv[1]; os.makedirs(site, exist_ok=True)
UA = {"User-Agent": "StormSync Weather (https://weather.sswx.space)"}
get = lambda u: json.load(urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=30))
idx_path = os.path.join(site, "index.json")
index = json.load(open(idx_path)) if os.path.exists(idx_path) else {"volumes": []}
jobs = []
if "--radar" in sys.argv:
    arg = lambda k: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else None
    jobs.append({"radar": arg("--radar"), "time": arg("--time") or "latest", "lat": float(arg("--lat")), "lon": float(arg("--lon")), "name": arg("--name") or "Owner lab", "mode": "lab"})
else:
    warns = get("https://api.weather.gov/alerts/active?event=Tornado%20Warning").get("features", [])
    sites = [f for f in get("https://api.weather.gov/radar/stations?stationType=WSR-88D")["features"]]
    for w in warns[:3]:
        g = w.get("geometry")
        if not g or g["type"] != "Polygon": continue
        pts = g["coordinates"][0]; lon = sum(p[0] for p in pts) / len(pts); lat = sum(p[1] for p in pts) / len(pts)
        near = min(sites, key=lambda s: math.hypot(s["geometry"]["coordinates"][0] - lon, (s["geometry"]["coordinates"][1] - lat) * 1.3))
        wid = w["properties"]["id"].split(".")[-2] if "." in w["properties"]["id"] else w["properties"]["id"][-12:]
        if any(v.get("warning") == wid for v in index["volumes"]): continue
        jobs.append({"radar": near["properties"]["id"], "time": "latest", "lat": lat, "lon": lon, "name": w["properties"].get("areaDesc", "")[:80], "mode": "live", "warning": wid})
for j in jobs:
    vid = f"{j['radar']}-{datetime.now(timezone.utc):%Y%m%d%H%M}"
    out = os.path.join(site, vid)
    r = subprocess.run([sys.executable, os.path.join(os.path.dirname(__file__), "build_volume.py"), "--radar", j["radar"], "--time", j["time"],
                        "--lat", str(j["lat"]), "--lon", str(j["lon"]), "--out", out, "--name", j["name"]])
    if r.returncode: shutil.rmtree(out, ignore_errors=True); continue
    m = json.load(open(os.path.join(out, "manifest.json")))
    index["volumes"].insert(0, {"id": vid, "radar": j["radar"], "time": m["frames"][0]["time"], "name": j["name"], "mode": j["mode"], "warning": j.get("warning")})
for old in index["volumes"][12:]: shutil.rmtree(os.path.join(site, old["id"]), ignore_errors=True)
index["volumes"] = index["volumes"][:12]; index["built"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ")
json.dump(index, open(idx_path, "w"), indent=1)
print("volumes", len(index["volumes"]), "new", len(jobs))
