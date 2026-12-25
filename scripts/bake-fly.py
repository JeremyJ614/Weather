"""Bakes the exact NOAA survey of famous tornadoes into small files for the Tornado Fly-Along."""
import json,subprocess,math,time,os,sys,re
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from shapely.geometry import LineString,Polygon,MultiPolygon,Point
from shapely.ops import unary_union
from shapely import make_valid
B="https://services.dat.noaa.gov/arcgis/rest/services/nws_damageassessmenttoolkit/DamageViewer/FeatureServer"
# id, objectid, name, place, tz, zone word, rating, wind, deaths, injuries (official), width mi
T=[
 ("moore-2013",45542,"Moore","Oklahoma","America/Chicago",5,210,24,212,1.1,(1369079760,1369082100)),
 ("tuscaloosa-2011",2619972,"Tuscaloosa to Birmingham","Alabama","America/Chicago",4,190,65,1500,None,None),
 ("philadelphia-2011",1049107,"Philadelphia","Mississippi","America/Chicago",5,205,3,None,None,None),
 ("mayfield-2021",1290283,"Mayfield","Kentucky","America/Chicago",4,190,57,None,None,None),
 ("rolling-fork-2023",1734283,"Rolling Fork","Mississippi","America/Chicago",4,195,17,165,None,None),
 ("greenfield-2024",2076745,"Greenfield","Iowa","America/Chicago",4,None,5,35,None,None),
 ("enderlin-2025",2449176,"Enderlin","North Dakota","America/Chicago",5,None,3,None,None,None),
 ("washington-2013",70353,"Washington","Illinois","America/Chicago",4,190,None,125,None,None),
 ("vilonia-2014",1879490,"Mayflower to Vilonia","Arkansas","America/Chicago",4,190,16,193,None,None),
 ("rochelle-2015",164410,"Rochelle to Fairdale","Illinois","America/Chicago",4,200,2,22,None,None),
 ("beauregard-2019",771885,"Beauregard","Alabama","America/Chicago",4,170,23,90,None,None),
 ("london-2025",2408014,"Somerset to London","Kentucky","America/New_York",4,170,19,None,None,None),
]
def q(layer,**kw):
    a=["curl","-s","-m","90","--retry","3","-G",f"{B}/{layer}/query"]
    kw={"outFields":"*","outSR":"4326","f":"json",**kw}
    for k,v in kw.items(): a+=["--data-urlencode",f"{k}={v}"]
    return json.loads(subprocess.run(a,capture_output=True).stdout)
def one(r):
    id,oid,name,state,tz,ef,wind,dead,hurt,wmi,tt=r
    f=q(1,where=f"objectid={oid}")["features"][0]; a=f["attributes"]
    parts=sorted(f["geometry"]["paths"],key=lambda p:p[0][0]); line=[p for q_ in parts for p in q_]
    la0=np.mean([p[1] for p in line]); lo0=line[0][0]; kx=111.32*math.cos(math.radians(la0)); ky=110.95
    P=np.array([[(p[0]-lo0)*kx,(p[1]-line[0][1])*ky] for p in line])
    if P[-1][0]<P[0][0] and id not in("enderlin-2025",): P=P[::-1]
    L=LineString(P)
    n=int(min(260,max(80,L.length/0.2))); s=np.linspace(0,L.length,n+1)
    C=np.array([L.interpolate(x).coords[0] for x in s])
    lon=C[:,0]/kx+lo0; lat=C[:,1]/ky+line[0][1]
    bx=f"{lon.min()-.04},{lat.min()-.04},{lon.max()+.04},{lat.max()+.04}"
    t0=(a["starttime"] or a["stormdate"])/1000; t1=(a["endtime"] or a["stormdate"])/1000
    if tt: t0,t1=tt
    day=lambda t:time.strftime("%Y-%m-%d %H:%M:%S",time.gmtime(t))
    w=f"stormdate>=timestamp '{day(t0-14*3600)}' and stormdate<=timestamp '{day(t1+14*3600)}'"
    g={"geometry":bx,"geometryType":"esriGeometryEnvelope","inSR":"4326","spatialRel":"esriSpatialRelIntersects"}
    pts=[];off=0
    while off<12000:
        d=q(0,where=w,resultOffset=off,resultRecordCount=2000,outFields="efscale,windspeed,damage_txt,dod_txt,comments",**g)
        fs=d.get("features",[]); pts+=fs
        if not d.get("exceededTransferLimit") or not fs: break
        off+=len(fs)
    pg=[]
    for x in q(2,where=w,outFields="efscale,event_id",**g).get("features",[]):
        for ring in (x.get("geometry") or {}).get("rings",[]):
            if len(ring)<4: continue
            pp=make_valid(Polygon([((p[0]-lo0)*kx,(p[1]-line[0][1])*ky) for p in ring]))
            pg.append((x["attributes"]["efscale"],pp))
    U=unary_union([p for _,p in pg]) if pg else None
    # width of the surveyed swath along the path, meters
    maxw=(wmi*1609 if wmi else (a["width"] or 800)*0.9144)
    D=[]
    for x in pts:
        e=re.match(r"EF(\d)",x["attributes"].get("efscale") or ""); 
        if not e or not x.get("geometry"): continue
        X=((x["geometry"]["x"]-lo0)*kx,(x["geometry"]["y"]-line[0][1])*ky); pt=Point(X)
        dist=L.distance(pt)
        if dist>1.9: continue
        al=L.project(pt); p1=L.interpolate(min(L.length,al+.05)); p0=L.interpolate(max(0,al-.05))
        tx,ty=p1.x-p0.x,p1.y-p0.y
        side=1 if tx*(X[1]-p0.y)-ty*(X[0]-p0.x)>0 else -1
        D.append((al,side*dist,int(e[1]),x["attributes"]))
    W=np.zeros(n+1); E=np.zeros(n+1,int)
    for i in range(n+1):
        p0=C[max(0,i-1)];p1=C[min(n,i+1)];t=p1-p0;t=t/(np.hypot(*t)+1e-9);nn=np.array([-t[1],t[0]])
        w_=0
        if U is not None:
            c=LineString([C[i]-nn*2.6,C[i]+nn*2.6]).intersection(U)
            w_=c.length*1000
        W[i]=w_
        near=[d for d in D if abs(d[0]-s[i])<max(.45,L.length/n*1.2)]
        E[i]=max([d[2] for d in near],default=0)
    if (W>30).mean()<.5:
        for i in range(n+1):
            near=[abs(d[1])*2000 for d in D if abs(d[0]-s[i])<.8]
            W[i]=np.percentile(near,85) if near else 0
    ok=W>30
    base=maxw*.35
    W=np.where(ok,np.minimum(W,maxw*1.05),np.nan)
    idx=np.arange(n+1); W=np.interp(idx,idx[~np.isnan(W)],W[~np.isnan(W)]) if (~np.isnan(W)).any() else np.full(n+1,base)
    ker=np.array([1,3,5,3,1])/13; W=np.convolve(np.pad(W,2,mode="edge"),ker,"valid")
    taper=np.minimum(1,np.minimum(idx/6,(n-idx)/6)*.85+.15); W=W*taper
    if W.max()<maxw*.8: W*=maxw/W.max()
    if not D: E[:]=0
    # a fair sample: the strong ones kept, the weak ones thinned
    D.sort(key=lambda d:-d[2]); keep=[]
    cap=420; strong=[d for d in D if d[2]>=3][:200]; rest=[d for d in D if d[2]<3]
    step=max(1,len(rest)//(cap-len(strong))) if rest else 1
    keep=strong+rest[::step]
    keep.sort(key=lambda d:d[0])
    # the words of the worst damage, a few places apart
    notes=[]
    for d in D:
        if d[2]<2: break
        tx=(d[3].get("damage_txt") or "").split("(")[0].strip(); do=(d[3].get("dod_txt") or "").strip()
        if not tx or not do or tx.lower() in("other","other weak indicator","other significant indicator") : continue
        if any(abs(d[0]-o[0])<L.length/9 for o in notes): continue
        notes.append((round(d[0],2),d[2],tx,do))
        if len(notes)>=7: break
    notes.sort()
    o=dict(id=id,name=name,state=state,tz=tz,ef=ef,wind=int(wind or a["maxwind"]),dead=dead if dead is not None else a["fatalities"],hurt=hurt if hurt is not None else (a["injuries"] or None),
      t0=int(t0),t1=int(t1),km=round(L.length,2),mi=round((a["length"] if a["length"] and a["length"]>0 else L.length/1.609),1),width=int(maxw),
      lon0=round(float(lon[0]),5),lat0=round(float(lat[0]),5),
      path=[int(v) for i in range(1,n+1) for v in (round((lon[i])*1e5)-round(lon[i-1]*1e5),round(lat[i]*1e5)-round(lat[i-1]*1e5))],
      w=[int(x/10) for x in W],e=[int(x) for x in E],
      pts=[int(v) for d in keep for v in (d[0]*100,d[1]*1000,d[2])],surveyed=len(D),notes=notes)
    os.makedirs("out",exist_ok=True); json.dump(o,open(f"out/{id}.json","w"),separators=(",",":"))
    return f"{id} {L.length:.1f}km n={n} pts={len(D)}/{len(keep)} polys={len(pg)} wmax={W.max():.0f} wmed={np.median(W):.0f} efmax={E.max()} size={os.path.getsize(f'out/{id}.json')} notes={[ (x[1],x[2][:22],x[3][:40]) for x in notes][:3]}"
with ThreadPoolExecutor(6) as ex:
    fs=[(r[0],ex.submit(one,r)) for r in T if len(sys.argv)<2 or r[0] in sys.argv[1:]]
    for i,f in fs:
        try: print(f.result())
        except Exception as e: print(i,"FAILED",repr(e)[:200])
