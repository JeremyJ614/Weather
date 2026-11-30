"""Jet Stream globe winds (docs/13 §5.2): GFS 1° u/v at 250, 500, 850 mb and 10 m from NOMADS,
thinned to 2°, whole m/s. Writes <out>/winds.json: {jet|mid|low|sfc: {lat0, dlat, lon0, dlon, ny,
nx, u, v, valid}}. Run by .github/workflows/data.yml; read via the data branch."""
import json, os, sys, urllib.request
from datetime import datetime, timedelta, timezone
import numpy as np
import pygrib

out = sys.argv[sys.argv.index("--out") + 1] if "--out" in sys.argv else "site/globe"
LEVELS = {"jet": "250_mb", "mid": "500_mb", "low": "850_mb", "sfc": "10_m_above_ground"}
now = datetime.now(timezone.utc) - timedelta(hours=5)
run = now.replace(hour=now.hour // 6 * 6, minute=0, second=0, microsecond=0)
d, h = run.strftime("%Y%m%d"), run.strftime("%H")
q = "&".join([f"lev_{v}=on" for v in LEVELS.values()] + ["var_UGRD=on", "var_VGRD=on"])
url = f"https://nomads.ncep.noaa.gov/cgi-bin/filter_gfs_1p00.pl?dir=%2Fgfs.{d}%2F{h}%2Fatmos&file=gfs.t{h}z.pgrb2.1p00.f006&{q}"
path = "/tmp/gfs_winds.grb"
urllib.request.urlretrieve(url, path)
g = pygrib.open(path)
res = {}
for name, lev in LEVELS.items():
    typ, val = ("heightAboveGround", 10) if name == "sfc" else ("isobaricInhPa", int(lev.split("_")[0]))
    u = g.select(shortName="10u" if name == "sfc" else "u", typeOfLevel=typ, level=val)[0]
    v = g.select(shortName="10v" if name == "sfc" else "v", typeOfLevel=typ, level=val)[0]
    uu = np.clip(np.round(u.values[::2, ::2]), -127, 127).astype(int)
    vv = np.clip(np.round(v.values[::2, ::2]), -127, 127).astype(int)
    lats = u.latlons()[0]
    res[name] = {"lat0": float(lats[0, 0]), "dlat": -2.0, "lon0": 0.0, "dlon": 2.0, "ny": uu.shape[0], "nx": uu.shape[1],
                 "u": uu.ravel().tolist(), "v": vv.ravel().tolist(), "valid": (run + timedelta(hours=6)).strftime("%Y-%m-%dT%H:%MZ")}
res["built"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ")
os.makedirs(out, exist_ok=True)
json.dump(res, open(f"{out}/winds.json", "w"), separators=(",", ":"))
print("winds", {k: res[k]["valid"] for k in LEVELS})
