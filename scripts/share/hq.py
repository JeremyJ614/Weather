#!/usr/bin/env python3
"""
High-quality shares (Fix list #43 spec §17), run by .github/workflows/capture.yml (job hq):

    python3 hq.py check                     prints n=<queued> to $GITHUB_OUTPUT
    python3 hq.py run                       makes every queued request and stores the files
    python3 hq.py render <product> <kind> <out>   one file, locally (the app's default colors)

Products: radar (IEM's national NEXRAD mosaic; picture, or a 2 hour loop of 24 frames as GIF or
video), qpe24 (NOAA MRMS 24 hour multi-sensor rain), rain7 and snow7 (the 7-day maps the data
job builds), spc1 to spc3 (SPC's categorical outlooks). Drawn with Cartopy on the app's own
Albers map of the lower 48 with Natural Earth 10 m vector borders, the app's colors
(colors.json, with the owner's saved colors read at render time) and its fonts (static TTFs in
fonts/). Reads and writes go through the site's OIDC-checked relay (/api/jobs/sb): no key here.
"""
import gzip
import importlib.util
import io
import json
import os
import subprocess
import sys
import tempfile
import urllib.request
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

try:
    import numpy as np
except ImportError:  # the queue check runs without it
    np = None

SITE = "https://weather.sswx.space"
SB = os.environ.get("SUPABASE_URL", "https://katgjzkvscexswsqqooi.supabase.co")
HERE = os.path.dirname(os.path.abspath(__file__))
UA = {"User-Agent": "StormSync Weather (https://weather.sswx.space)"}
CT = ZoneInfo("America/Chicago")
TYPES = {"png": "image/png", "gif": "image/gif", "mp4": "video/mp4"}


# --- Relay ------------------------------------------------------------------------------------
def oidc():
    u = os.environ["ACTIONS_ID_TOKEN_REQUEST_URL"] + "&audience=weather.sswx.space"
    req = urllib.request.Request(
        u, headers={"authorization": "bearer " + os.environ["ACTIONS_ID_TOKEN_REQUEST_TOKEN"]}
    )
    return json.load(urllib.request.urlopen(req, timeout=30))["value"]


def relay(path, method="GET", body=None, headers=None):
    h = {"authorization": "Bearer " + oidc(), "content-type": "application/json", **(headers or {})}
    data = None if body is None else (body if isinstance(body, bytes) else json.dumps(body).encode())
    req = urllib.request.Request(f"{SITE}/api/jobs/sb/{path}", data=data, method=method, headers=h)
    with urllib.request.urlopen(req, timeout=60) as r:
        t = r.read()
    return json.loads(t) if t else None


def patch(id_, body):
    relay(f"rest/v1/hq_shares?id=eq.{id_}", "PATCH", body, {"prefer": "return=minimal"})


def get(url, tries=3):
    for i in range(tries):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=90).read()
        except Exception:
            if i == tries - 1:
                raise


# --- Colors and fonts -------------------------------------------------------------------------
DEFAULTS = json.load(open(os.path.join(HERE, "colors.json")))
SAVED = {}


def ramp(group):
    return [SAVED.get(e["key"], e["def"]) for e in DEFAULTS[group]]


def fonts():
    from matplotlib import font_manager as fm

    f = os.path.join(HERE, "fonts")
    return {
        "disp": fm.FontProperties(fname=f"{f}/alfaslab-400.ttf"),
        "bold": lambda s: fm.FontProperties(fname=f"{f}/outfit-700.ttf", size=s),
        "reg": lambda s: fm.FontProperties(fname=f"{f}/outfit-400.ttf", size=s),
        "mono": lambda s: fm.FontProperties(fname=f"{f}/jbmono-500.ttf", size=s),
    }


# --- The app's Albers map (scripts/build-sevenday.py, src/lib/map/usAlbers.ts) -----------------
def sevenday():
    spec = importlib.util.spec_from_file_location(
        "sevenday", os.path.join(HERE, "..", "build-sevenday.py")
    )
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


BG, LAND, GOLD, MUTED = "#0b0c14", "#171924", "#d9b76f", "#a3a8bd"
# The app's canvas math is on a unit sphere; PROJ wants an Earth-sized one (same shape, scaled).
EARTH = 6370997.0


class Card:
    """A 4:5 card: header, the map, a legend and the source line."""

    def __init__(self, px_w, px_h, kicker, title, title2, sub, source):
        import cartopy.crs as ccrs
        import cartopy.feature as cf
        import matplotlib

        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
        from matplotlib import patheffects as pe

        self.plt, self.ccrs, self.pe = plt, ccrs, pe
        self.F = fonts()
        k = px_w / 2160  # text scales with the card
        self.k = k
        dpi = 200 * k
        self.dpi = dpi
        self.fig = plt.figure(figsize=(px_w / dpi, px_h / dpi), dpi=dpi, facecolor=BG)
        # Same Albers as the app's national maps (spherical, parallels 29.5 and 45.5).
        self.crs = ccrs.AlbersEqualArea(
            central_longitude=-96,
            central_latitude=0,
            standard_parallels=(29.5, 45.5),
            globe=ccrs.Globe(ellipse=None, semimajor_axis=EARTH, semiminor_axis=EARTH),
        )
        self.pc = ccrs.PlateCarree()
        ax = self.fig.add_axes([0.02, 0.17, 0.96, 0.6], projection=self.crs)
        ax.set_extent([-120.5, -73, 22.6, 50.2], self.pc)
        ax.set_facecolor(BG)
        ax.set_anchor("N")  # right under the title; the legend follows the map's real bottom
        ax.spines["geo"].set_visible(False)
        self.ax = ax
        F = self.F
        land = cf.NaturalEarthFeature("physical", "land", "10m")
        ax.add_feature(land, facecolor=LAND, edgecolor="none", zorder=0)
        self.states = cf.NaturalEarthFeature(
            "cultural", "admin_1_states_provinces_lakes", "10m"
        )
        self.countries = cf.NaturalEarthFeature("cultural", "admin_0_boundary_lines_land", "10m")
        ax.add_feature(self.states, facecolor="none", edgecolor=(1, 1, 1, 0.26), linewidth=0.7 * k, zorder=5)
        ax.add_feature(self.countries, facecolor="none", edgecolor=(1, 1, 1, 0.45), linewidth=0.9 * k, zorder=5)
        coast = cf.NaturalEarthFeature("physical", "coastline", "10m")
        for lw, al in ((7, 0.10), (4, 0.18), (1.6, 0.85)):
            ax.add_feature(coast, facecolor="none", edgecolor=(0.85, 0.72, 0.44, al), linewidth=lw * k, zorder=6)
        f = self.fig
        f.text(0.045, 0.955, f"SSWX WEATHER CENTER  ·  {kicker.upper()}", fontproperties=F["bold"](13 * k), color=GOLD)
        f.text(0.955, 0.955, "WEATHER.SSWX.SPACE", fontproperties=F["bold"](13 * k), color=GOLD, ha="right")
        glow = [pe.withStroke(linewidth=14 * k, foreground=(0.85, 0.72, 0.43, 0.18))]
        f.text(0.045, 0.875, title.upper(), fontproperties=F["disp"], fontsize=50 * k, color=GOLD, path_effects=glow)
        f.text(0.045, 0.83, title2.upper(), fontproperties=F["disp"], fontsize=50 * k, color="white")
        self.sub = f.text(0.045, 0.80, sub.upper(), fontproperties=F["mono"](13 * k), color=MUTED)
        f.text(0.5, 0.03, source, fontproperties=F["reg"](10 * k), color=MUTED, ha="center")

    def chips(self, items, heading):
        """A legend of colored chips: [(color, label)]."""
        F, k, f = self.F, self.k, self.fig
        self.ax.apply_aspect()
        y = max(0.085, self.ax.get_position().y0 - 0.07)
        f.text(0.045, y + 0.03, heading.upper(), fontproperties=F["bold"](12 * k), color="#d6d9e6")
        n = len(items)
        w = 0.91 / n
        for i, (c, label) in enumerate(items):
            x = 0.045 + i * w
            f.patches.append(
                self.plt.Rectangle((x, y), w - 0.006, 0.018, transform=f.transFigure, facecolor=c, edgecolor="none")
            )
            f.text(x, y - 0.012, label, fontproperties=F["mono"](10.5 * k), color=MUTED, va="top")

    def save(self, out, **kw):
        self.fig.savefig(out, dpi=self.dpi, facecolor=BG, **kw)


def when(t):
    return t.astimezone(CT).strftime("%a %b %-d, %-I:%M %p CT")


# --- Products ---------------------------------------------------------------------------------
N0Q = "https://mesonet.agron.iastate.edu/archive/data/{:%Y/%m/%d}/GIS/uscomp/n0q_{:%Y%m%d%H%M}.png"


def n0q_frame(t):
    """IEM's national composite (0.005°, -126..-65 by 23..50) as RGBA, every other pixel."""
    from PIL import Image

    im = Image.open(io.BytesIO(get(N0Q.format(t, t))))
    idx = np.array(im)[::2, ::2]
    pal = np.array(im.getpalette()[: 256 * 3], dtype=np.uint8).reshape(-1, 3)
    rgba = np.zeros(idx.shape + (4,), dtype=np.uint8)
    rgba[..., :3] = pal[idx]
    # 5 dBZ and up, as the app's radar shows (index = (dBZ + 32.5) * 2).
    rgba[..., 3] = np.where(idx >= 75, 235, 0)
    return rgba


def radar(kind, out):
    meta = json.loads(get("https://mesonet.agron.iastate.edu/data/gis/images/4326/USCOMP/n0q_0.json"))
    end = datetime.strptime(meta["meta"]["valid"], "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
    times = [end] if kind == "png" else [end - timedelta(minutes=5 * i) for i in range(23, -1, -1)]
    w, h = (1440, 1800) if kind == "gif" else (2160, 2700)
    c = Card(w, h, "Radar", "Radar", "right now" if kind == "png" else "last 2 hours",
             f"NEXRAD mosaic · {when(end)}",
             "NOAA NEXRAD national mosaic (Iowa Environmental Mesonet), base reflectivity · Cartopy, vector borders")
    legend = [("#00ecec", "Light"), ("#00c800", "Moderate"), ("#ffff00", "Heavy"), ("#ff0000", "Intense"), ("#ff00ff", "Hail")]
    c.chips(legend, "Rain and storms")
    art = None
    tmp = tempfile.mkdtemp()
    frames = []
    for i, t in enumerate(times):
        try:
            img = n0q_frame(t)
        except Exception:
            continue  # a missing scan: the loop goes on without it
        if art is None:
            art = c.ax.imshow(img, origin="upper", extent=[-126, -65, 23, 50], transform=c.pc,
                              zorder=3, interpolation="nearest", regrid_shape=2400)
        else:
            art.set_data(img)
        c.sub.set_text(f"NEXRAD MOSAIC · {when(t)}".upper())
        p = os.path.join(tmp, f"f{i:03d}.png")
        c.save(p)
        frames.append(p)
    if not frames:
        raise RuntimeError("no radar frames")
    if kind == "png":
        os.replace(frames[-1], out)
    elif kind == "gif":
        gif(frames, out)
    else:
        mp4(frames, out)


def gif(frames, out):
    from PIL import Image

    ims = [Image.open(p).convert("RGB").quantize(colors=256, method=Image.Quantize.MEDIANCUT) for p in frames]
    durs = [140] * (len(ims) - 1) + [1400]
    ims[0].save(out, save_all=True, append_images=ims[1:], duration=durs, loop=0, optimize=True)
    try:
        subprocess.run(["gifsicle", "-O3", "--colors", "256", "-b", out], check=True, capture_output=True)
    except (FileNotFoundError, subprocess.CalledProcessError):
        pass  # gifsicle only shrinks it


def mp4(frames, out):
    d = os.path.dirname(frames[0])
    # The newest frame holds for a second and a half at the end.
    for j in range(9):
        os.link(frames[-1], os.path.join(d, f"f{len(frames) + j:03d}.png"))
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-framerate", "6", "-i", os.path.join(d, "f%03d.png"),
         "-r", "30", "-c:v", "libx264", "-crf", "20", "-preset", "slow", "-pix_fmt", "yuv420p",
         "-movflags", "+faststart", out],
        check=True,
    )


def us_clip(c, art):
    """Clips a field to the lower 48 (land products)."""
    import cartopy.io.shapereader as shpreader
    from cartopy.mpl.patch import geos_to_path
    from matplotlib.patches import PathPatch
    from matplotlib.path import Path

    rd = shpreader.Reader(shpreader.natural_earth("10m", "cultural", "admin_0_countries_lakes"))
    us = next(r.geometry for r in rd.records() if r.attributes["ADM0_A3"] == "USA")
    paths = geos_to_path(c.crs.project_geometry(us, c.pc))
    art.set_clip_path(PathPatch(Path.make_compound_path(*paths), transform=c.ax.transData))


RAIN_AT = [0.01, 0.5, 1, 2, 4, 8, 12, 16, 24]
SNOW_AT = [0.1, 1, 3, 6, 12, 18, 24, 36, 48]


def ramp_cmap(at, cols):
    """Continuous in log space between the app's stops, as its maps are."""
    from matplotlib.colors import LinearSegmentedColormap, LogNorm

    lo, hi = np.log(at[0]), np.log(at[-1])
    pos = [(np.log(v) - lo) / (hi - lo) for v in at]
    cmap = LinearSegmentedColormap.from_list("r", list(zip(pos, cols)))
    cmap.set_under((0, 0, 0, 0))
    cmap.set_over(cols[-1])
    return cmap, LogNorm(at[0], at[-1], clip=False)


def qpe24(kind, out):
    import pygrib

    day = datetime.now(timezone.utc)
    keys = []
    for d in (day, day - timedelta(days=1)):
        x = get(f"https://noaa-mrms-pds.s3.amazonaws.com/?list-type=2&prefix=CONUS/MultiSensor_QPE_24H_Pass2_00.00/{d:%Y%m%d}/").decode()
        keys += [s.split("</Key>")[0] for s in x.split("<Key>")[1:]]
    key = sorted(keys)[-1]
    raw = gzip.decompress(get(f"https://noaa-mrms-pds.s3.amazonaws.com/{key}"))
    with tempfile.NamedTemporaryFile(suffix=".grib2") as f:
        f.write(raw)
        f.flush()
        g = pygrib.open(f.name).message(1)
        q = g.values.astype(np.float32) / 25.4
        lat, lon = g.latlons()
    q = np.where(q >= 0.01, q, np.nan)[::2, ::2]
    lat, lon = lat[::2, ::2], ((lon[::2, ::2] + 180) % 360) - 180
    stamp = key.rsplit("_", 1)[-1].split(".")[0]  # 20261201-070000
    end = datetime.strptime(stamp, "%Y%m%d-%H%M%S").replace(tzinfo=timezone.utc)
    c = Card(2160, 2700, "Last 24 hours", "Last 24 hours", "of rain", f"MRMS multi-sensor · ending {when(end)}",
             "NOAA MRMS multi-sensor precipitation (radar and gauges), Pass 2 · Cartopy, vector borders")
    cmap, norm = ramp_cmap(RAIN_AT, ramp("sevenday-rain")[:9])
    art = c.ax.pcolormesh(lon, lat, np.ma.masked_invalid(q), cmap=cmap, norm=norm, transform=c.pc,
                          zorder=3, shading="auto", rasterized=True)
    us_clip(c, art)
    c.chips(list(zip(ramp("sevenday-rain")[:9], ['.01"', '.5"', '1"', '2"', '4"', '8"', '12"', '16"', '24"'])), "Total rain (inches)")
    c.save(out)


def week(kind):
    def make(_kind, out):
        from PIL import Image

        m = sevenday()
        meta = json.loads(get(f"https://raw.githubusercontent.com/JeremyJ614/Weather/data/{kind}/meta.json"))
        codes = np.array(Image.open(io.BytesIO(get(f"https://raw.githubusercontent.com/JeremyJ614/Weather/data/{kind}/total.webp"))).convert("L"))
        v = m.code_values(kind)[codes]
        v = np.where(codes > 0, v, np.nan)
        # The canvas's corners in the Albers plane (the same projection as the card).
        hh, ww = codes.shape
        s = ww / 975
        x0, x1 = (0 - m.TX) / m.K + m.CX, (ww / s - m.TX) / m.K + m.CX
        y0, y1 = m.CY - (hh / s - m.TY) / m.K, m.CY + m.TY / m.K
        end = datetime.strptime(meta["end"], "%Y-%m-%dT%H:%MZ").replace(tzinfo=timezone.utc)
        noun = "rain" if kind == "rain" else "snow"
        at = RAIN_AT if kind == "rain" else SNOW_AT
        cols = ramp(f"sevenday-{kind}")[:9]
        c = Card(2160, 2700, "Last 7 days", "Last 7 days", f"of {noun}", f"Week ending {when(end)}",
                 ("NOAA MRMS multi-sensor precipitation, Pass 2" if kind == "rain" else "NOAA NOHRSC National Snowfall Analysis") + " · Cartopy, vector borders")
        cmap, norm = ramp_cmap(at, cols)
        c.ax.imshow(np.ma.masked_invalid(v), origin="upper", extent=[x0 * EARTH, x1 * EARTH, y0 * EARTH, y1 * EARTH], transform=c.crs,
                    cmap=cmap, norm=norm, zorder=3, interpolation="nearest")
        labels = ['.01"', '.5"', '1"', '2"', '4"', '8"', '12"', '16"', '24"'] if kind == "rain" else ['.1"', '1"', '3"', '6"', '12"', '18"', '24"', '36"', '48"']
        c.chips(list(zip(cols, labels)), f"Total {noun} (inches)")
        c.save(out)

    return make


SPC_ORDER = ["TSTM", "MRGL", "SLGT", "ENH", "MDT", "HIGH"]


def spc(day):
    def make(_kind, out):
        from shapely.geometry import shape

        j = json.loads(get(f"https://www.spc.noaa.gov/products/outlook/day{day}otlk_cat.lyr.geojson"))
        cols = ramp("spc-cat")
        labels = [e["label"] for e in DEFAULTS["spc-cat"]]
        feats = sorted(j.get("features", []), key=lambda f: SPC_ORDER.index(f["properties"].get("LABEL")) if f["properties"].get("LABEL") in SPC_ORDER else -1)
        first = (feats[0]["properties"] if feats else {})
        valid = first.get("VALID", "")
        t = datetime.strptime(valid, "%Y%m%d%H%M").replace(tzinfo=timezone.utc) if valid else datetime.now(timezone.utc)
        c = Card(2160, 2700, f"SPC Day {day}", f"Day {day} severe", "weather outlook",
                 f"Storm Prediction Center · from {when(t)}",
                 "NOAA Storm Prediction Center categorical convective outlook · Cartopy, vector borders")
        for f in feats:
            lab = f["properties"].get("LABEL")
            if lab not in SPC_ORDER:
                continue
            i = SPC_ORDER.index(lab)
            c.ax.add_geometries([shape(f["geometry"])], c.pc, facecolor=cols[i], alpha=0.62, edgecolor=cols[i],
                                linewidth=1.4 * c.k, zorder=3 + i * 0.01)
        c.chips(list(zip(cols, [lab.replace(" · ", "\n") for lab in labels])), "Risk level")
        if not feats:
            c.fig.text(0.5, 0.47, "NO THUNDERSTORMS EXPECTED", fontproperties=c.F["bold"](22 * c.k), color=MUTED, ha="center")
        c.save(out)

    return make


PRODUCTS = {
    "radar": radar,
    "qpe24": qpe24,
    "rain7": week("rain"),
    "snow7": week("snow"),
    "spc1": spc(1),
    "spc2": spc(2),
    "spc3": spc(3),
}


# --- Queue ------------------------------------------------------------------------------------
def check():
    rows = relay("rest/v1/hq_shares?select=id,kind&status=eq.queued&limit=20") or []
    n = len(rows)
    # GIFs and videos need ffmpeg and gifsicle; pictures skip that install.
    media = int(any(r["kind"] != "png" for r in rows))
    print(f"{n} queued, media={media}")
    if os.environ.get("GITHUB_OUTPUT"):
        open(os.environ["GITHUB_OUTPUT"], "a").write(f"n={n}\nmedia={media}\n")


def upload(id_, kind, path):
    name = f"{id_}.{kind}"
    signed = relay(f"storage/v1/object/upload/sign/hq-shares/{name}", "POST", {}, {"x-upsert": "true"})
    req = urllib.request.Request(
        f"{SB}/storage/v1{signed['url']}", data=open(path, "rb").read(), method="PUT",
        headers={"content-type": TYPES[kind], "x-upsert": "true"},
    )
    urllib.request.urlopen(req, timeout=120).read()
    return f"{SB}/storage/v1/object/public/hq-shares/{name}"


def cleanup():
    old = (datetime.now(timezone.utc) - timedelta(hours=24)).strftime("%Y-%m-%dT%H:%M:%SZ")
    rows = relay(f"rest/v1/hq_shares?select=id,kind&created_at=lt.{old}") or []
    if not rows:
        return
    relay("storage/v1/object/hq-shares", "DELETE", {"prefixes": [f"{r['id']}.{r['kind']}" for r in rows]})
    relay(f"rest/v1/hq_shares?created_at=lt.{old}", "DELETE", None, {"prefer": "return=minimal"})
    print(f"removed {len(rows)} old")


def run():
    global SAVED
    try:
        got = relay("rest/v1/app_config?select=value&key=eq.color_overrides") or []
        SAVED = (got[0]["value"] if got else {}) or {}
    except Exception:
        SAVED = {}
    cleanup()
    # A request left "working" by a run that died is tried again after 20 minutes.
    stale = (datetime.now(timezone.utc) - timedelta(minutes=20)).strftime("%Y-%m-%dT%H:%M:%SZ")
    relay(f"rest/v1/hq_shares?status=eq.working&created_at=lt.{stale}", "PATCH",
          {"status": "failed", "error": "timed out"}, {"prefer": "return=minimal"})
    rows = relay("rest/v1/hq_shares?select=id,product,kind&status=eq.queued&order=created_at.asc&limit=8") or []
    for r in rows:
        patch(r["id"], {"status": "working"})
        out = os.path.join(tempfile.mkdtemp(), f"out.{r['kind']}")
        try:
            PRODUCTS[r["product"]](r["kind"], out)
            url = upload(r["id"], r["kind"], out)
            patch(r["id"], {"status": "done", "url": url, "done_at": datetime.now(timezone.utc).isoformat()})
            print("done", r["product"], r["kind"], os.path.getsize(out))
            try:
                req = urllib.request.Request(
                    f"{SITE}/api/share/hq/done", data=json.dumps({"id": r["id"]}).encode(), method="POST",
                    headers={"authorization": "Bearer " + oidc(), "content-type": "application/json"},
                )
                urllib.request.urlopen(req, timeout=30).read()
            except Exception as e:
                print("push", e)
        except Exception as e:
            print("failed", r["product"], r["kind"], repr(e)[:300])
            patch(r["id"], {"status": "failed", "error": repr(e)[:300]})


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "check":
        check()
    elif cmd == "run":
        run()
    elif cmd == "render":
        PRODUCTS[sys.argv[2]](sys.argv[3], sys.argv[4])
        print("saved", sys.argv[4], os.path.getsize(sys.argv[4]))
    else:
        sys.exit(__doc__)
