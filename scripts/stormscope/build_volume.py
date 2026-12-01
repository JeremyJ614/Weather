"""StormScope volume builder (docs/13 §14; port of docs/prototypes/fix43/tools/grid_hi.py).

Reads one NEXRAD Level II scan (unidata-nexrad-level2 on AWS, public), dealiases velocity, derives
storm-relative velocity and azimuthal shear, grids 240x240x64 around the storm (48 km across at
200 m by default, 14 km up) and writes uint8 PNG atlases + manifest.json the viewer reads.

It also finds the tornado's couplet: the strongest low-level gate-to-gate velocity difference
(ΔV) near the given point, how high its rotation reaches, and whether debris shows (low
correlation coefficient in high reflectivity). The viewer marks it.

  python build_volume.py --radar KTLX --time latest|2013-05-31T23:14 --lat 35.5 --lon -97.99 \
      [--u 9 --v 1] [--km 48] [--top 14000] --out OUTDIR [--name "El Reno"]

With MAPBOX_TOKEN set, the ground is a dark Mapbox map of the box; without it, a plain ground and
the viewer draws its own.
"""
import argparse, json, math, os, re, time, urllib.request, warnings
from datetime import datetime, timedelta, timezone
from io import BytesIO
import boto3, numpy as np, pyart
from botocore import UNSIGNED
from botocore.config import Config
from PIL import Image
from scipy.ndimage import maximum_filter, minimum_filter, uniform_filter, uniform_filter1d

warnings.filterwarnings("ignore")
ap = argparse.ArgumentParser()
for k in ("radar", "time", "out"): ap.add_argument(f"--{k}", required=True)
ap.add_argument("--lat", type=float, required=True); ap.add_argument("--lon", type=float, required=True)
ap.add_argument("--u", type=float); ap.add_argument("--v", type=float); ap.add_argument("--name", default="")
ap.add_argument("--km", type=float, default=48.0); ap.add_argument("--top", type=float, default=14000.0)
ap.add_argument("--search", type=float, default=14.0, help="km around the point to look for the couplet")
ap.add_argument("--key", help="build this exact Level II object (a loop frame) instead of the scan nearest --time")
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


if a.key:
    key = a.key
    scan = datetime.strptime(re.search(r"(\d{8}_\d{6})", key).group(1), "%Y%m%d_%H%M%S").replace(tzinfo=timezone.utc)
else:
    key, scan = pick_key()
os.makedirs(a.out, exist_ok=True)
path = os.path.join("/tmp", os.path.basename(key)); s3.download_file(B, key, path)
t0 = time.time(); radar = pyart.io.read_nexrad_archive(path)
# SAILS / MESO-SAILS revisit the lowest tilt several times in one volume (minutes apart): keep the
# first pass of each tilt so a moving tornado isn't smeared across its own revisits.
ang = radar.fixed_angle["data"]; keep = []; hi = -1.0
for i, e in enumerate(ang):
    if e + 0.05 >= hi: keep.append(i); hi = max(hi, e)
if len(keep) < radar.nsweeps: radar = radar.extract_sweeps(keep)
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
fields = ["reflectivity", "srv", "azshear"] + (["cross_correlation_ratio"] if "cross_correlation_ratio" in radar.fields else [])
NX = NY = 240; NZ = 64; HX = a.km * 1000; ZT = a.top; CEN = (a.lat, a.lon); DX = HX / NX; DZ = ZT / NZ
grid = pyart.map.grid_from_radars((radar,), gatefilters=(gf,), grid_shape=(NZ, NY, NX), grid_limits=((0, ZT), (-HX / 2, HX / 2), (-HX / 2, HX / 2)),
    grid_origin=CEN, grid_origin_alt=0.0, fields=fields,
    weighting_function="Barnes2", roi_func="dist_beam", min_radius=max(450.0, DX * 2.4), h_factor=1.2, nb=1.5, bsp=1.5)
G = {f: np.ma.filled(grid.fields[f]["data"], np.nan).astype(np.float32) for f in fields}
Z = G["reflectivity"]


# The couplet: inbound next to outbound within ~1.4 km, strongest in the lowest 2 km, near the
# point, with strong cyclonic shear (a dealiasing seam has the jump and not the shear). Found on a
# sharp low-level grid of its own: the display grid is smoothed and would blur it away.
def couplet():
    nzd = int(3000 / DZ) + 1
    sharp = pyart.map.grid_from_radars((radar,), gatefilters=(gf,), grid_shape=(nzd, NY, NX),
        grid_limits=((0, nzd * DZ), (-HX / 2, HX / 2), (-HX / 2, HX / 2)), grid_origin=CEN, grid_origin_alt=0.0,
        fields=["srv", "azshear", "reflectivity"] + (["cross_correlation_ratio"] if "cross_correlation_ratio" in G else []),
        weighting_function="Barnes2", roi_func="dist_beam",
        min_radius=max(350.0, DX * 1.6), h_factor=1.0, nb=1.0, bsp=1.0)
    low = max(1, int(2000 / DZ))
    sv = np.nan_to_num(np.ma.filled(sharp.fields["srv"]["data"][:low], np.nan))
    sh = np.nan_to_num(np.ma.filled(sharp.fields["azshear"]["data"][:low], np.nan))
    win = max(3, int(round(1400 / DX)) | 1)
    dv = maximum_filter(sv, size=(1, win, win)) - minimum_filter(sv, size=(1, win, win))
    dv[uniform_filter(sh, size=(1, win, win)) <= 0] = 0  # cyclonic only
    dv[maximum_filter(sh, size=(1, win, win)) < 0.004] = 0
    dv2 = uniform_filter(dv.max(axis=0), size=3)
    yy, xx = np.mgrid[0:NY, 0:NX]
    dv2[np.hypot(xx - NX / 2, yy - NY / 2) * DX > a.search * 1000] = 0
    cy, cx = np.unravel_index(np.argmax(dv2), dv2.shape)
    best = float(dv.max(axis=0)[max(cy - 2, 0):cy + 3, max(cx - 2, 0):cx + 3].max())
    if best < 20: return None
    lat = float(CEN[0] + (cy - NY / 2 + 0.5) * DX / 110950.0)
    lon = float(CEN[1] + (cx - NX / 2 + 0.5) * DX / (111320.0 * math.cos(math.radians(CEN[0]))))
    # ΔV as forecasters read it, from the lowest velocity tilt's own gates within 1.5 km.
    for sw in range(radar.nsweeps):
        sl = radar.get_slice(sw); v = srv[sl]
        if np.ma.count(v) < 1000: continue
        glat, glon = radar.gate_latitude["data"][sl], radar.gate_longitude["data"][sl]
        near = np.hypot((glat - lat) * 110.95, (glon - lon) * 111.32 * math.cos(math.radians(lat))) < 1.5
        vv = np.ma.compressed(v[near])
        if vv.size > 8: best = max(best, float(np.percentile(vv, 98) - np.percentile(vv, 2)))
        break
    # The vortex column: from the couplet, follow the strongest cyclonic shear upward (it may
    # tilt), level by level, while it stays strong. Levels under the lowest beam are skipped.
    rad = max(2, int(1500 / DX)); top = 0; seen = False; y, x = cy, cx; col = []
    for zz in range(NZ):
        box = G["azshear"][zz, max(y - rad, 0):y + rad + 1, max(x - rad, 0):x + rad + 1]
        if not np.isfinite(box).any():
            if seen: break
            continue
        seen = True
        if np.nanmax(box) < 0.005: break
        j, i = np.unravel_index(np.nanargmax(box), box.shape)
        y, x = max(y - rad, 0) + j, max(x - rad, 0) + i
        top = (zz + 1) * DZ
        col.append((zz, y, x))
    # Debris: low correlation inside heavy echo at the couplet, on the sharp grid.
    tds = False
    if "cross_correlation_ratio" in sharp.fields:
        r2 = int(2500 / DX); win2 = (slice(None, low), slice(max(cy - r2, 0), cy + r2 + 1), slice(max(cx - r2, 0), cx + r2 + 1))
        cc = np.ma.filled(sharp.fields["cross_correlation_ratio"]["data"], np.nan)[win2]
        zz = np.ma.filled(sharp.fields["reflectivity"]["data"], np.nan)[win2]
        tds = int(((cc < 0.82) & (zz > 35)).sum()) >= 6
    ll = lambda y, x: [round(CEN[0] + (y - NY / 2 + 0.5) * DX / 110950.0, 4),
                       round(CEN[1] + (x - NX / 2 + 0.5) * DX / (111320.0 * math.cos(math.radians(CEN[0]))), 4)]
    path = [ll(y, x) + [round((z + 0.5) * DZ / 1000, 2)] for z, y, x in col[::2]]
    return {"lat": round(lat, 4), "lon": round(lon, 4), "dv": round(best), "top_km": round(top / 1000, 1),
            "debris": bool(tds), "column": path}


cp = couplet()
enc = {"reflectivity": (-10, 75, None), "cross_correlation_ratio": (0.2, 1.05, 0.99), "srv": (-45, 45, 0.0), "azshear": (-0.03, 0.03, 0.0)}
man = {"shape": [NZ, NY, NX], "dx": DX, "dz": DZ, "origin": CEN, "name": a.name,
       "radar": {"id": a.radar, "lat": float(radar.latitude["data"][0]), "lon": float(radar.longitude["data"][0])},
       "atlas": {"cols": 8, "rows": 8}, "method": "Py-ART grid_from_radars, Barnes2, dist_beam ROI; region-based dealiasing",
       "storm_motion": {"u": U, "v": Vn, "source": "given" if a.u is not None else "assumed right-mover"},
       "frames": [{"time": scan.strftime("%Y-%m-%d %H:%M:%SZ"), "file": os.path.basename(key), "fields": {}}]}
if cp: man["couplet"] = cp
for fld in fields:
    lo, hi, fill = enc[fld]
    arr = G[fld].copy()
    if fill is not None: arr[~np.isfinite(arr) | ~(Z >= (30 if fld in ("cross_correlation_ratio", "azshear") else 20))] = fill
    q = np.clip((np.nan_to_num(arr, nan=lo) - lo) / (hi - lo) * 254 + 1, 1, 255).astype(np.uint8)
    # Reflectivity under 10 dBZ is drizzle and clutter: leave it out so the storm reads.
    if fill is None: q[~np.isfinite(arr) | (arr < 10)] = 0
    atlas = np.zeros((8 * NY, 8 * NX), np.uint8)
    for z in range(NZ): atlas[(z // 8) * NY:(z // 8 + 1) * NY, (z % 8) * NX:(z % 8 + 1) * NX] = q[z]
    fn = f"hi_{fld[:4]}.png"; Image.fromarray(atlas, "L").save(os.path.join(a.out, fn), optimize=True)
    man["frames"][0]["fields"][fld] = {"file": fn, "lo": lo, "hi": hi, "units": grid.fields[fld].get("units", ""), "display_fill": fill}


def ground():
    tok = os.environ.get("MAPBOX_TOKEN")
    if not tok: return False
    zoom = math.log2(40075016.686 * math.cos(math.radians(CEN[0])) * 640 / (512 * HX))
    u = (f"https://api.mapbox.com/styles/v1/mapbox/dark-v11/static/{CEN[1]:.4f},{CEN[0]:.4f},{zoom:.3f},0/640x640@2x"
         f"?access_token={tok}&attribution=false&logo=false")
    try:
        img = Image.open(BytesIO(urllib.request.urlopen(u, timeout=60).read())).convert("RGB")
    except Exception:
        return False
    # The app's night look: navy ground, lavender roads and names.
    g = np.asarray(img, np.float32).mean(axis=2, keepdims=True) / 255
    g = np.clip((g - np.median(g)) / 0.32, 0, 1) ** 0.75
    navy, lav = np.array([13, 15, 28], np.float32), np.array([170, 178, 245], np.float32)
    out = (navy + (lav - navy) * g).clip(0, 255).astype(np.uint8)
    Image.fromarray(out).save(os.path.join(a.out, "ground.webp"), quality=82, method=6)
    return True


if not ground():
    man["ground"] = "plain"
    Image.new("RGB", (512, 512), (11, 12, 20)).save(os.path.join(a.out, "ground.webp"))
json.dump(man, open(os.path.join(a.out, "manifest.json"), "w"), indent=1)
print("built", a.radar, scan, round(time.time() - t0, 1), "s", "couplet", cp)
