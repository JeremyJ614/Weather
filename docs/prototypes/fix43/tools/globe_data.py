import json, glob, csv, numpy as np, xarray as xr, warnings, os
from collections import Counter
warnings.filterwarnings("ignore")
S=os.environ.get("WORK", "."); G=f"{S}/data/globe"; out={}
haz=[]
for f in sorted(glob.glob(f"{G}/gdacs_*.json")):
    try: g=json.load(open(f))
    except Exception: continue
    for ft in g.get("features",[]):
        p=ft["properties"]; geo=ft["geometry"]
        if geo["type"]!="Point" or p.get("eventtype")=="EQ": continue
        haz.append({"k":p["eventtype"],"n":p.get("name") or p.get("eventname") or p["eventtype"],"lvl":p.get("alertlevel"),"t":p.get("fromdate"),"lon":round(geo["coordinates"][0],2),"lat":round(geo["coordinates"][1],2),"src":"GDACS"})
for ft in json.load(open(f"{G}/usgs.json"))["features"]:
    p=ft["properties"]; c=ft["geometry"]["coordinates"]
    haz.append({"k":"EQ","n":p["place"],"mag":p["mag"],"t":p["time"],"lon":round(c[0],2),"lat":round(c[1],2),"depth":round(c[2]),"src":"USGS"})
for ev in json.load(open(f"{G}/eonet.json"))["events"]:
    g=ev["geometry"][-1]; c=g["coordinates"]
    if g["type"]!="Point": continue
    haz.append({"k":"WF" if ev["categories"][0]["id"]=="wildfires" else "ICE","n":ev["title"],"t":g["date"],"lon":round(c[0],2),"lat":round(c[1],2),"src":"NASA EONET"})
print(Counter((h["src"],h["k"]) for h in haz)); out["hazards"]=haz
tr={}
with open(f"{G}/ibtracs.csv") as f:
    r=csv.reader(f); hdr=next(r); next(r); ix={h:i for i,h in enumerate(hdr)}
    for row in r:
        if row[ix["SEASON"]]!="2026": continue
        w=row[ix["USA_WIND"]].strip() or row[ix["WMO_WIND"]].strip()
        t=tr.setdefault(row[ix["SID"]],{"n":row[ix["NAME"]].title(),"b":row[ix["BASIN"]],"p":[]})
        t["p"].append([round(float(row[ix["LAT"]]),2),round(float(row[ix["LON"]]),2),int(float(w)) if w else None,row[ix["ISO_TIME"]][5:16]])
tracks=[dict(v,id=k,max=max([p[2] or 0 for p in v["p"]])) for k,v in tr.items() if len(v["p"])>3]
tracks.sort(key=lambda t:t["p"][0][3]); print("tracks",len(tracks),Counter(t["b"] for t in tracks),"last",max(t["p"][-1][3] for t in tracks))
out["tracks"]=tracks
def get(short,lev,typ):
    ds=xr.open_dataset(f"{G}/gfs1_250.grb",engine="cfgrib",backend_kwargs={"filter_by_keys":{"shortName":short,"typeOfLevel":typ,**({"level":lev} if lev else {})},"indexpath":""})
    return list(ds.data_vars.values())[0]
for name,(us,vs,lev,typ) in {"jet":("u","v",250,"isobaricInhPa"),"sfc":("10u","10v",None,"heightAboveGround")}.items():
    U=get(us,lev,typ); V=get(vs,lev,typ)
    uu=np.clip(np.round(U.values[::2,::2]),-127,127).astype(int); vv=np.clip(np.round(V.values[::2,::2]),-127,127).astype(int)
    out[name]={"lat0":float(U.latitude.values[0]),"dlat":-2.0,"lon0":0.0,"dlon":2.0,"ny":uu.shape[0],"nx":uu.shape[1],"u":uu.ravel().tolist(),"v":vv.ravel().tolist(),"valid":str(U.valid_time.values)[:16]+"Z"}
    print(name,uu.shape,out[name]["valid"])
os.makedirs(f"{S}/site/globe",exist_ok=True)
json.dump(out,open(f"{S}/site/globe/globe_data.json","w"),separators=(",",":")); print("KB",os.path.getsize(f"{S}/site/globe/globe_data.json")//1024)
