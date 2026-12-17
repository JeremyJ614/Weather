"""
Fall color report (fix list 2026-12-17 #1): the USA National Phenology Network's site level
first-color reports for the season, fetched here on GitHub Actions (the network often takes
20 seconds or more, too slow for a page function) and stored compact on the data branch.
Same shape as src/lib/weather/foliage.ts toReport.

    python3 scripts/fall_npn.py --out site/fall
"""

import argparse, json, os, re, sys, time, urllib.request
from datetime import datetime, timezone, timedelta

NPN = "https://services.usanpn.org/npn_portal/observations/getSiteLevelData.json"


def season(now):
    y, m, today = now.year, now.month, now.strftime("%Y-%m-%d")
    if m >= 8:
        return dict(start=f"{y}-08-01", end=today, current=True, label=str(y))
    if m <= 2:
        return dict(start=f"{y-1}-08-01", end=today, current=True, label=str(y - 1))
    return dict(start=f"{y-1}-08-01", end=f"{y-1}-12-31", current=False, label=str(y - 1))


def ms(year, doy):
    return int((datetime(year, 1, 1, tzinfo=timezone.utc) + timedelta(days=doy - 1)).timestamp() * 1000)


def num(v):
    try:
        f = float(v)
        return f if f == f else None
    except (TypeError, ValueError):
        return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    out = ap.parse_args().out
    now = datetime.now(timezone.utc)
    s = season(now)
    url = (f"{NPN}?start_date={s['start']}&end_date={s['end']}&request_src=sswx"
           "&phenophase_id%5B0%5D=498&phenophase_id%5B1%5D=499")
    rows = None
    for k in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "sswx-data"}), timeout=180) as r:
                rows = json.load(r)
            break
        except Exception as e:
            print("npn try", k, e, file=sys.stderr)
            time.sleep(20)
    if not isinstance(rows, list):
        sys.exit("phenology network did not answer")
    species, sidx, states, stidx, sites = [], {}, [], {}, []
    for r in rows:
        doy, year = num(r.get("mean_first_yes_doy")), num(r.get("mean_first_yes_year"))
        lat, lon = num(r.get("latitude")), num(r.get("longitude"))
        if not (doy and doy > 0 and year and year > 0) or lat is None or lon is None:
            continue
        name = r.get("common_name") or "unidentified"
        if name not in sidx:
            sidx[name] = len(species)
            species.append(name)
        code = r.get("state") or ""
        code = code if re.fullmatch(r"[A-Z]{2}", code) else ""
        if code and code not in stidx:
            stidx[code] = len(states)
            states.append(code)
        first = ms(int(year), int(doy))
        ly, ld = num(r.get("mean_last_yes_year")), num(r.get("mean_last_yes_doy"))
        last = ms(int(ly), int(ld)) if ly and ld and ly > 0 and ld > 0 else 0
        el = num(r.get("elevation_in_meters"))
        sites.append([
            round(lon, 3), round(lat, 3), first, sidx[name],
            1 if int(num(r.get("phenophase_id")) or 0) == 499 else 0,
            stidx[code] if code else -1,
            last if last >= first else 0,
            round(el) if el is not None and el > -500 else -1,
        ])
    sites.sort(key=lambda x: x[2])
    os.makedirs(out, exist_ok=True)
    report = dict(built=now.strftime("%Y-%m-%dT%H:%MZ"), season=s["label"], current=s["current"],
                  start=s["start"], end=s["end"], species=species, states=states, sites=sites)
    with open(os.path.join(out, "report.json"), "w") as f:
        json.dump(report, f, separators=(",", ":"))
    print("fall sites", len(sites))


if __name__ == "__main__":
    main()
