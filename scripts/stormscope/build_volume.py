"""StormScope volume builder (docs/13 §14; port of docs/prototypes/fix43/tools/grid_hi.py).

Reads one NEXRAD Level II scan (unidata-nexrad-level2 on AWS, public), dealiases velocity, derives
storm-relative velocity and azimuthal shear, grids 240x240x64 (300 m x 250 m to 16 km) around the
storm and writes uint8 PNG atlases + manifest.json the viewer reads.

  python build_volume.py --radar KTLX --time latest|2013-05-31T23:14 --lat 35.5 --lon -97.99 \
      [--u 9 --v 1] --out OUTDIR [--name "El Reno"]
"""
import argparse, json, os, re, time, warnings
from datetime import datetime, timedelta, timezone
import boto3, numpy as np, pyart
from botocore import UNSIGNED
from botocore.config import Config
from PIL import Image
from scipy.ndimage import uniform_filter1d

warnings.filterwarnings("ignore")
ap = argparse.ArgumentParser()
for k in ("radar", "time", "out"): ap.add_argument(f"--{k}", required=True)
ap.add_argument("--lat", type=float, required=True); ap.add_argument("--lon", type=float, required=True)
ap.add_argument("--u", type=float); ap.add_argument("--v", type=float); ap.add_argument("--name", default="")
a = ap.parse_args()
s3 = boto3.client("s3", config=Config(signature_version=UNSIGNED))
B = "unidata-nexrad-level2"


def pick_key():
    when = datetime.now(timezone.utc) if a.time == "latest" else datetime.fromisoformat(a.time).replace(tzinfo=timezone.utc)
    best = None
    for d in (when, when - timedelta(days=1)):
        pre = f"{d:%Y/%m/%d}/{a.radar}/"
        for page in s3.get_paginator("list_objects_v2").paginate(Bucket=B, Prefix=pre):
            for o in page.get("Contents", []):
                m = re.search(r"(\d{8}_\d{6})", o["Key"])
                if not m or o["Key"].endswith("_MDM"): continue
                t = datetime.strptime(m.group(1), "%Y%m%d_%H%M%S").replace(tzinfo=timezone.utc)
                if t <= when + timedelta(minutes=3) and (best is None or abs((when - t).total_seconds()) < abs((when - best[1]).total_seconds())):
                    best = (o["Key"], t)
        if best: break
    if not best: raise SystemExit("no Level II scan found")
    return best


key, scan = pick_key()
os.makedirs(a.out, exist_ok=True)
path = os.path.join("/tmp", os.path.basename(key)); s3.download_file(B, key, path)
t0 = time.time(); radar = pyart.io.read_nexrad_archive(path)
gf = pyart.filters.GateFilter(radar); gf.exclude_transition(); gf.exclude_invalid("reflectivity"); gf.exclude_below("reflectivity", -5)
vel = pyart.correct.dealias_region_based(radar, vel_field="velocity", gatefilter=gf, keep_original=False)
V = np.ma.masked_invalid(vel["data"]).astype(np.float32)
# Storm motion: given (warning text / survey) or a typical right-mover (~12 m/s toward the ENE).
U, Vn = (a.u, a.v) if a.u is not None and a.v is not None else (10.0, 4.0)
az = np.radians(radar.azimuth["data"])[:, None]; el = np.radians(radar.elevation["data"])[:, None]
srv = V - (U * np.sin(az) + Vn * np.cos(az)) * np.cos(el)
r = radar.range["data"][None, :].astype(np.float32); azs = np.ma.zeros(V.shape, np.float32); azs.mask = True
Vf = np.ma.filled(V, np.nan)
for s in range(radar.nsweeps):
    i0, i1 = radar.sweep_start_ray_index["data"][s], radar.sweep_end_ray_index["data"][s] + 1
    v = Vf[i0:i1]; ang = np.unwrap(np.radians(radar.azimuth["data"][i0:i1]))
    if np.all(np.isnan(v)): continue
    vs = uniform_filter1d(np.nan_to_num(v), 5, axis=1); vs[np.isnan(v)] = np.nan
    d = np.roll(vs, -2, 0) - np.roll(vs, 2, 0); dphi = (np.roll(ang, -2) - np.roll(ang, 2))[:, None]
    sh = d / (np.maximum(r, 1000) * np.where(np.abs(dphi) < 1e-6, np.nan, dphi)); sh[:3] = np.nan; sh[-3:] = np.nan
    if (i1 - i0) < 300: sh[:] = np.nan
    azs[i0:i1] = np.ma.masked_invalid(sh)
for name, arr, units in (("srv", srv, "m/s"), ("azshear", azs, "s-1")):
    radar.add_field(name, {"data": np.ma.masked_invalid(arr), "units": units}, replace_existing=True)
NX = NY = 240; NZ = 64; HX = 72000; ZT = 16000; CEN = (a.lat, a.lon)
grid = pyart.map.grid_from_radars((radar,), gatefilters=(gf,), grid_shape=(NZ, NY, NX), grid_limits=((0, ZT), (-HX / 2, HX / 2), (-HX / 2, HX / 2)),
    grid_origin=CEN, grid_origin_alt=0.0, fields=["reflectivity", "cross_correlation_ratio", "srv", "azshear"],
    weighting_function="Barnes2", roi_func="dist_beam", min_radius=550.0, h_factor=1.2, nb=1.5, bsp=1.5)
Z = np.ma.filled(grid.fields["reflectivity"]["data"], np.nan)
enc = {"reflectivity": (-10, 75, None), "cross_correlation_ratio": (0.2, 1.05, 0.99), "srv": (-45, 45, 0.0), "azshear": (-0.03, 0.03, 0.0)}
man = {"shape": [NZ, NY, NX], "dx": HX / NX, "dz": ZT / NZ, "origin": CEN, "name": a.name,
       "radar": {"id": a.radar, "lat": float(radar.latitude["data"][0]), "lon": float(radar.longitude["data"][0])},
       "atlas": {"cols": 8, "rows": 8}, "method": "Py-ART grid_from_radars, Barnes2, dist_beam ROI (min 550 m, beam factor 1.5); region-based dealiasing",
       "storm_motion": {"u": U, "v": Vn, "source": "given" if a.u is not None else "assumed right-mover"},
       "frames": [{"time": scan.strftime("%Y-%m-%d %H:%M:%SZ"), "file": os.path.basename(key), "fields": {}}]}
for fld, (lo, hi, fill) in enc.items():
    arr = np.ma.filled(grid.fields[fld]["data"], np.nan).astype(np.float32)
    if fill is not None: arr[~np.isfinite(arr) | ~(Z >= (30 if fld in ("cross_correlation_ratio", "azshear") else 20))] = fill
    q = np.clip((np.nan_to_num(arr, nan=lo) - lo) / (hi - lo) * 254 + 1, 1, 255).astype(np.uint8)
    if fill is None: q[~np.isfinite(arr)] = 0
    atlas = np.zeros((8 * NY, 8 * NX), np.uint8)
    for z in range(NZ): atlas[(z // 8) * NY:(z // 8 + 1) * NY, (z % 8) * NX:(z % 8 + 1) * NX] = q[z]
    fn = f"hi_{fld[:4]}.png"; Image.fromarray(atlas, "L").save(os.path.join(a.out, fn), optimize=True)
    man["frames"][0]["fields"][fld] = {"file": fn, "lo": lo, "hi": hi, "units": grid.fields[fld].get("units", ""), "display_fill": fill}
# A plain dark ground (the map still needs a Mapbox render; the History events carry one).
Image.new("RGB", (512, 512), (11, 12, 20)).save(os.path.join(a.out, "ground.webp"))
json.dump(man, open(os.path.join(a.out, "manifest.json"), "w"), indent=1)
print("built", a.radar, scan, round(time.time() - t0, 1), "s")
