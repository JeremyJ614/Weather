"""Polar Plunge (W4-3) and Heat Dome (W4-4): GFS 1 degree fields at 00Z (late afternoon in the US)
for the next 7 days from NOMADS. Writes <out>/thermal.json:
  plunge: northern hemisphere every 3 degrees (90N to 12N): 850 mb temperature (whole C), 850 mb
          wind (whole m/s) and 500 mb height (dam), one entry a day
  dome:   North America every 1 degree (60N to 15N, 130W to 60W): 500 mb height (dam) and 850 mb
          temperature (whole C)
  cities: each city's 6 hour high before 00Z (whole F) and 850 mb temperature (whole C) a day
Run by .github/workflows/data.yml; read via the data branch."""
import json, os, sys, urllib.request
from datetime import datetime, timedelta, timezone
import numpy as np
import pygrib

out = sys.argv[sys.argv.index("--out") + 1] if "--out" in sys.argv else "site/thermal"
CITIES = [
    ("Seattle", 47.61, -122.33), ("Portland", 45.52, -122.68), ("Boise", 43.62, -116.2), ("Billings", 45.78, -108.5),
    ("San Francisco", 37.77, -122.42), ("Los Angeles", 34.05, -118.24), ("Las Vegas", 36.17, -115.14),
    ("Phoenix", 33.45, -112.07), ("Salt Lake City", 40.76, -111.89), ("Denver", 39.74, -104.99),
    ("Albuquerque", 35.08, -106.65), ("Fargo", 46.88, -96.79), ("Minneapolis", 44.98, -93.27),
    ("Omaha", 41.26, -95.94), ("Kansas City", 39.1, -94.58), ("Oklahoma City", 35.47, -97.52), ("Dallas", 32.78, -96.8),
    ("Houston", 29.76, -95.37), ("San Antonio", 29.42, -98.49), ("Chicago", 41.88, -87.63), ("Detroit", 42.33, -83.05),
    ("St. Louis", 38.63, -90.2), ("Nashville", 36.16, -86.78), ("New Orleans", 29.95, -90.07),
    ("Atlanta", 33.75, -84.39), ("Miami", 25.76, -80.19), ("Charlotte", 35.23, -80.84),
    ("Washington", 38.9, -77.04), ("New York", 40.71, -74.01), ("Boston", 42.36, -71.06),
    ("Buffalo", 42.89, -78.88), ("Duluth", 46.79, -92.1), ("Bismarck", 46.81, -100.78),
]
now = datetime.now(timezone.utc) - timedelta(hours=5)
run = now.replace(hour=now.hour // 6 * 6, minute=0, second=0, microsecond=0)
d, h = run.strftime("%Y%m%d"), run.strftime("%H")
first = (run + timedelta(hours=6)).replace(hour=0) + timedelta(days=1)
q = "&".join(["lev_850_mb=on", "lev_500_mb=on", "lev_2_m_above_ground=on", "var_TMP=on", "var_UGRD=on", "var_VGRD=on",
              "var_HGT=on", "var_TMAX=on", "subregion=", "toplat=90", "bottomlat=10", "leftlon=0", "rightlon=359"])
plunge, dome, cities = [], [], {c[0]: [] for c in CITIES}
for k in range(7):
    valid = first + timedelta(days=k)
    fh = int((valid - run).total_seconds() // 3600)
    url = f"https://nomads.ncep.noaa.gov/cgi-bin/filter_gfs_1p00.pl?dir=%2Fgfs.{d}%2F{h}%2Fatmos&file=gfs.t{h}z.pgrb2.1p00.f{fh:03d}&{q}"
    path = f"/tmp/thermal_{fh}.grb"
    urllib.request.urlretrieve(url, path)
    g = pygrib.open(path)
    pick = lambda name, typ, lev: g.select(shortName=name, typeOfLevel=typ, level=lev)[0]
    t850 = pick("t", "isobaricInhPa", 850)
    lats, lons = t850.latlons()
    T = t850.values - 273.15
    U = pick("u", "isobaricInhPa", 850).values
    V = pick("v", "isobaricInhPa", 850).values
    Z = pick("gh", "isobaricInhPa", 500).values / 10
    TX = (pick("tmax", "heightAboveGround", 2).values - 273.15) * 9 / 5 + 32
    # North to south whatever order the file comes in.
    if lats[0, 0] < lats[-1, 0]:
        lats, lons, T, U, V, Z, TX = (np.flipud(a) for a in (lats, lons, T, U, V, Z, TX))
    lat0 = float(lats[0, 0])
    # Northern hemisphere every 3 degrees, from the pole down to 12N.
    rows = [i for i in range(0, lats.shape[0], 3) if lats[i, 0] >= 12]
    cols = list(range(0, lons.shape[1], 3))
    sub = lambda a, s=1: np.round(a[np.ix_(rows, cols)] * s).astype(int).ravel().tolist()
    plunge.append({"valid": valid.strftime("%Y-%m-%dT%H:%MZ"), "t": sub(T), "u": sub(U), "v": sub(V), "z": sub(Z)})
    # North America every degree: 60N to 15N, 130W to 60W (230E to 300E).
    ri = [i for i in range(lats.shape[0]) if 15 <= lats[i, 0] <= 60]
    ci = [j for j in range(lons.shape[1]) if 230 <= lons[0, j] <= 300]
    dsub = lambda a: np.round(a[np.ix_(ri, ci)]).astype(int).ravel().tolist()
    dome.append({"valid": valid.strftime("%Y-%m-%dT%H:%MZ"), "z": dsub(Z), "t": dsub(T)})
    for name, la, lo in CITIES:
        i = int(round((lat0 - la)))
        j = int(round((lo + 360) % 360))
        cities[name].append({"hi": int(round(float(TX[i, j]))), "t850": int(round(float(T[i, j])))})
res = {
    "run": run.strftime("%Y-%m-%dT%H:%MZ"),
    "plunge": {"lat0": float(lats[rows[0], 0]), "dlat": -3.0, "lon0": 0.0, "dlon": 3.0, "ny": len(rows), "nx": len(cols), "days": plunge},
    "dome": {"lat0": float(lats[ri[0], 0]), "dlat": -1.0, "lon0": float(lons[0, ci[0]]) - 360, "dlon": 1.0, "ny": len(ri), "nx": len(ci), "days": dome},
    "cities": [{"name": n, "lat": la, "lon": lo, "days": cities[n]} for n, la, lo in CITIES],
    "built": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ"),
}
os.makedirs(out, exist_ok=True)
json.dump(res, open(f"{out}/thermal.json", "w"), separators=(",", ":"))
print("thermal", res["run"], len(plunge), "days", os.path.getsize(f"{out}/thermal.json") // 1024, "KB")
