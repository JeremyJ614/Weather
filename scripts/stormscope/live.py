"""StormScope live (docs/13 §14). Builds 3D volumes into SITE_DIR (the scope-live branch):

  python live.py --check            prints go=1 when a Tornado Warning is in effect or an admin
                                    request is queued (no packages needed)
  python live.py SITE_DIR           every queued Admin → StormScope scans request, then a volume
                                    for each new Tornado Warning (up to 3, nearest radar, newest scan)
  python live.py SITE_DIR --radar K... --time ... --lat --lon --name ...   (manual run)

Kept scans (Admin → "Keep in History") stay; the newest 12 others stay. Admin requests are read and
updated through the site's OIDC-checked relay (/api/jobs/sb), so no key lives here.
"""
import json, math, os, shutil, subprocess, sys, urllib.parse, urllib.request
from datetime import datetime, timedelta, timezone

SITE = "https://weather.sswx.space"
UA = {"User-Agent": "StormSync Weather (https://weather.sswx.space)"}
get = lambda u: json.load(urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=30))


def oidc():
    u = os.environ.get("ACTIONS_ID_TOKEN_REQUEST_URL"); t = os.environ.get("ACTIONS_ID_TOKEN_REQUEST_TOKEN")
    if not u or not t: return None
    req = urllib.request.Request(u + "&audience=weather.sswx.space", headers={"Authorization": f"bearer {t}"})
    return json.load(urllib.request.urlopen(req, timeout=20))["value"]


def relay(path, method="GET", body=None):
    tok = oidc()
    if not tok: return None
    req = urllib.request.Request(f"{SITE}/api/jobs/sb/{path}", method=method,
                                 data=json.dumps(body).encode() if body is not None else None,
                                 headers={"authorization": f"Bearer {tok}", "content-type": "application/json", "prefer": "return=minimal"})
    raw = urllib.request.urlopen(req, timeout=30).read()
    return json.loads(raw) if raw else None


def queued():
    try:
        return relay("rest/v1/scope_requests?select=*&status=eq.queued&order=created_at.asc&limit=5") or []
    except Exception as e:
        print("queue unreadable:", e); return []


def patch(rid, **body):
    try: relay(f"rest/v1/scope_requests?id=eq.{rid}", "PATCH", body)
    except Exception as e: print("patch failed:", e)


def warnings():
    try: return get("https://api.weather.gov/alerts/active?event=Tornado%20Warning").get("features", [])
    except Exception: return []


if sys.argv[1:2] == ["--check"]:
    go = bool(warnings()) or bool(queued())
    out = os.environ.get("GITHUB_OUTPUT")
    if out: open(out, "a").write(f"go={int(go)}\n")
    print("go", int(go)); sys.exit(0)

site = sys.argv[1]; os.makedirs(site, exist_ok=True)
idx_path = os.path.join(site, "index.json")
index = json.load(open(idx_path)) if os.path.exists(idx_path) else {"volumes": []}
_sites = None


def nearest_radar(lat, lon):
    global _sites
    _sites = _sites or get("https://api.weather.gov/radar/stations?stationType=WSR-88D")["features"]
    s = min(_sites, key=lambda s: math.hypot(s["geometry"]["coordinates"][0] - lon, (s["geometry"]["coordinates"][1] - lat) * 1.3))
    return s["properties"]["id"]


def build(j):
    """Builds one volume; returns its index entry or raises."""
    vid = f"{j['radar']}-{j['time'].replace('-', '').replace(':', '').replace('T', '') if j['time'] != 'latest' else datetime.now(timezone.utc).strftime('%Y%m%d%H%M')}"
    vid = vid[:40]
    out = os.path.join(site, vid)
    r = subprocess.run([sys.executable, os.path.join(os.path.dirname(__file__), "build_volume.py"), "--radar", j["radar"], "--time", j["time"],
                        "--lat", str(j["lat"]), "--lon", str(j["lon"]), "--out", out, "--name", j["name"]], capture_output=True, text=True)
    print(r.stdout[-400:], r.stderr[-400:])
    if r.returncode:
        shutil.rmtree(out, ignore_errors=True)
        raise RuntimeError((r.stderr.strip().splitlines() or ["build failed"])[-1][:280])
    m = json.load(open(os.path.join(out, "manifest.json")))
    index["volumes"] = [v for v in index["volumes"] if v["id"] != vid]
    e = {"id": vid, "radar": j["radar"], "time": m["frames"][0]["time"], "name": j["name"], "mode": j["mode"],
         "warning": j.get("warning"), "keep": bool(j.get("keep"))}
    if m.get("couplet"): e["dv"] = m["couplet"]["dv"]
    index["volumes"].insert(0, e)
    return e


def keys_between(radar, t0, t1):
    """Every Level II volume from `radar` between t0 and t1 (NOAA's archive on AWS), oldest first."""
    import re
    out, d = [], t0.date()
    while d <= t1.date():
        token = ""
        while True:
            u = f"https://unidata-nexrad-level2.s3.amazonaws.com/?list-type=2&prefix={d:%Y/%m/%d}/{radar}/" + (f"&continuation-token={urllib.parse.quote(token)}" if token else "")
            x = urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=60).read().decode()
            for k in re.findall(r"<Key>([^<]+)</Key>", x):
                m = re.search(r"(\d{8}_\d{6})", k)
                if not m or k.endswith("_MDM"): continue
                t = datetime.strptime(m.group(1), "%Y%m%d_%H%M%S").replace(tzinfo=timezone.utc)
                if t0 - timedelta(minutes=3) <= t <= t1 + timedelta(minutes=3): out.append((k, t))
            nt = re.search(r"<NextContinuationToken>([^<]+)</NextContinuationToken>", x)
            if not nt: break
            token = nt.group(1)
        d += timedelta(days=1)
    return sorted(out, key=lambda kt: kt[1])


def build_loop(j):
    """A 3D loop: one frame per scan (up to 24, evenly spread over the time range) inside the drawn
    area, all on the same box, joined into one manifest the viewer plays."""
    t0 = datetime.fromisoformat(j["time"]).replace(tzinfo=timezone.utc)
    t1 = datetime.fromisoformat(j["until"]).replace(tzinfo=timezone.utc)
    ks = keys_between(j["radar"], t0, t1)
    if not ks: raise RuntimeError("no scans from that radar in that time range")
    n = max(1, min(int(j.get("scans") or 1), 24, len(ks)))
    sel = [ks[round(i * (len(ks) - 1) / (n - 1))] for i in range(n)] if n > 1 else [ks[len(ks) // 2]]
    vid = f"{j['radar']}-{t0:%Y%m%d%H%M}-L{n}"[:40]
    out = os.path.join(site, vid)
    shutil.rmtree(out, ignore_errors=True); os.makedirs(out)
    man = None
    for i, (k, t) in enumerate(sel):
        fd = os.path.join(out, f"f{i:02d}")
        r = subprocess.run([sys.executable, os.path.join(os.path.dirname(__file__), "build_volume.py"), "--radar", j["radar"], "--time", t.strftime("%Y-%m-%dT%H:%M"),
                            "--key", k, "--lat", str(j["lat"]), "--lon", str(j["lon"]), "--km", str(j.get("km") or 48), "--out", fd, "--name", j["name"]],
                           capture_output=True, text=True)
        if r.returncode:
            print("frame skipped", k, (r.stderr.strip().splitlines() or ["?"])[-1][:200]); shutil.rmtree(fd, ignore_errors=True); continue
        m = json.load(open(os.path.join(fd, "manifest.json")))
        fr = m["frames"][0]
        for f in fr["fields"].values(): f["file"] = f"f{i:02d}/" + f["file"]
        if m.get("couplet"): fr["couplet"] = m["couplet"]
        if man is None:
            man = m; man["frames"] = []
            if os.path.exists(os.path.join(fd, "ground.webp")): shutil.copy(os.path.join(fd, "ground.webp"), os.path.join(out, "ground.webp"))
        man["frames"].append(fr)
        for extra in ("manifest.json", "ground.webp"):
            try: os.remove(os.path.join(fd, extra))
            except FileNotFoundError: pass
        print(f"frame {i + 1}/{n}", t.isoformat())
    if not man:
        shutil.rmtree(out, ignore_errors=True); raise RuntimeError("none of the scans could be built")
    # The marker follows the strongest couplet of the loop.
    best = max((f.get("couplet") for f in man["frames"] if f.get("couplet")), key=lambda c: c.get("dv", 0), default=None)
    if best: man["couplet"] = best
    json.dump(man, open(os.path.join(out, "manifest.json"), "w"), indent=1)
    index["volumes"] = [v for v in index["volumes"] if v["id"] != vid]
    e = {"id": vid, "radar": j["radar"], "time": man["frames"][0]["time"], "until": man["frames"][-1]["time"], "frames": len(man["frames"]),
         "name": j["name"], "mode": j["mode"], "keep": bool(j.get("keep"))}
    if best: e["dv"] = best["dv"]
    index["volumes"].insert(0, e)
    return e


def prune():
    """Finished requests over 30 days old go (the table's retention rule)."""
    old = (datetime.now(timezone.utc) - timedelta(days=30)).strftime("%Y-%m-%dT%H:%M:%SZ")
    try: relay(f"rest/v1/scope_requests?status=in.(done,failed)&created_at=lt.{old}", "DELETE")
    except Exception as e: print("prune failed:", e)


jobs = []
arg = lambda k: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else None
if "--radar" in sys.argv:
    jobs.append({"radar": arg("--radar"), "time": arg("--time") or "latest", "lat": float(arg("--lat")), "lon": float(arg("--lon")),
                 "name": arg("--name") or "Owner lab", "mode": "lab"})
else:
    prune()
    # Admin requests first.
    for q in queued():
        patch(q["id"], status="working")
        try:
            if q["action"] == "drop":
                index["volumes"] = [v for v in index["volumes"] if v["id"] != q["volume"]]
                shutil.rmtree(os.path.join(site, q["volume"]), ignore_errors=True)
                patch(q["id"], status="done", done_at=datetime.now(timezone.utc).isoformat()); continue
            radar = q.get("radar") or nearest_radar(q["lat"], q["lon"])
            job = {"radar": radar, "time": q["at"], "lat": q["lat"], "lon": q["lon"], "name": q.get("name") or f"{radar} scan",
                   "mode": "admin", "keep": q.get("keep"), "until": q.get("until"), "scans": q.get("scans") or 1, "km": q.get("km")}
            e = build_loop(job) if q.get("until") and q["at"] != "latest" else build(job)
            patch(q["id"], status="done", volume=e["id"], radar=radar, frames=e.get("frames", 1), done_at=datetime.now(timezone.utc).isoformat())
        except Exception as ex:
            patch(q["id"], status="failed", error=str(ex)[:280], done_at=datetime.now(timezone.utc).isoformat())
    for w in warnings()[:3]:
        g = w.get("geometry")
        if not g or g["type"] != "Polygon": continue
        pts = g["coordinates"][0]; lon = sum(p[0] for p in pts) / len(pts); lat = sum(p[1] for p in pts) / len(pts)
        wid = w["properties"]["id"].split(".")[-2] if "." in w["properties"]["id"] else w["properties"]["id"][-12:]
        if any(v.get("warning") == wid for v in index["volumes"]): continue
        jobs.append({"radar": nearest_radar(lat, lon), "time": "latest", "lat": lat, "lon": lon,
                     "name": w["properties"].get("areaDesc", "")[:80], "mode": "live", "warning": wid})
for j in jobs:
    try: build(j)
    except Exception as ex: print("skipped", j["radar"], ex)
# Kept scans stay (up to 40); of the rest, the newest 12.
kept = [v for v in index["volumes"] if v.get("keep")][:40]
rest = [v for v in index["volumes"] if not v.get("keep")][:12]
for old in index["volumes"]:
    if old not in kept and old not in rest: shutil.rmtree(os.path.join(site, old["id"]), ignore_errors=True)
index["volumes"] = [v for v in index["volumes"] if v in kept or v in rest]
index["built"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ")
json.dump(index, open(idx_path, "w"), indent=1)
print("volumes", len(index["volumes"]))
