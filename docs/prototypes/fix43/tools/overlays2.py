import numpy as np, json, sys, xarray as xr, warnings, shapefile, glob
from PIL import Image, ImageFilter
from scipy.ndimage import map_coordinates, gaussian_filter, maximum_filter
from shapely.geometry import shape, Point
from shapely.prepared import prep
from shapely.validation import make_valid
warnings.filterwarnings("ignore")
S=sys.argv[1]; D=f"{S}/data"; O=f"{S}/ov"
REG={"main":(-135.0,15.0,-55.0,56.0,4000),"ak":(-180.0,50.0,-128.0,73.0,2000),"hi":(-162.0,17.0,-153.0,24.0,900)}
my=lambda lat: np.log(np.tan(np.pi/4+np.radians(lat)/2))
# US polygon (for callouts) and places for names
r=shapefile.Reader(glob.glob(f"{S}/ne/ne_10m_admin_0_countries_lakes/*.shp")[0]); fl=[f[0] for f in r.fields[1:]]
US=prep(make_valid([shape(s.shape.__geo_interface__) for s in r.iterShapeRecords() if dict(zip(fl,s.record))["ADM0_A3"]=="USA"][0]))
r=shapefile.Reader(glob.glob(f"{S}/ne/ne_10m_populated_places_simple/*.shp")[0]); fl=[f[0] for f in r.fields[1:]]
PL=[(d["name"],d["longitude"],d["latitude"],d["pop_max"]) for d in (dict(zip(fl,s.record)) for s in r.iterShapeRecords()) if d["adm0_a3"]=="USA" and d["pop_max"]>=8000]
PLA=np.array([[p[1],p[2]] for p in PL])
def name_at(lon,lat):
    d=np.hypot((PLA[:,0]-lon)*np.cos(np.radians(lat)),PLA[:,1]-lat); i=int(d.argmin()); return PL[i][0] if d[i]<0.9 else None
def grid(reg):
    W0,S0,E0,N0,W=REG[reg]; H=int(round(W*(my(N0)-my(S0))/np.radians(E0-W0)))
    lons=np.linspace(W0,E0,W,endpoint=False)+(E0-W0)/W/2
    yy=np.linspace(my(N0),my(S0),H,endpoint=False)+(my(S0)-my(N0))/H/2
    lats=np.degrees(2*np.arctan(np.exp(yy))-np.pi/2); return np.meshgrid(lons,lats)
def ramp(stops,v):
    xs=np.array([s[0] for s in stops],float); out=np.zeros(v.shape+(4,),np.float32)
    cols=np.array([[int(s[1][i:i+2],16) for i in (1,3,5)]+[s[2]*255] for s in stops],np.float32)
    for c in range(4): out[...,c]=np.interp(v,xs,cols[:,c])
    return out
def save(rgba,name,glow=True):
    im=Image.fromarray(np.clip(np.nan_to_num(rgba),0,255).astype(np.uint8),"RGBA")
    if glow:  # the app's soft glow: a blurred copy under the field
        g=im.filter(ImageFilter.GaussianBlur(5)); a=np.array(g).astype(np.float32); a[...,3]*=0.55
        base=Image.fromarray(a.astype(np.uint8),"RGBA"); base.alpha_composite(im); im=base
    im.save(f"{O}/{name}.png",optimize=True)
RADAR=[[-10,"#3a4048",0],[12,"#4a525c",0.0],[15,"#5a6876",0.3],[20,"#507484",0.52],[30,"#22ac4c",0.82],[40,"#ddc02c",0.93],[50,"#cf4216",0.96],[60,"#961c88",0.98],[70,"#f2e4ff",0.99],[80,"#ffffff",1]]
def radar(png,wld,reg,name):
    a,_,_,e,x0,y0=[float(x) for x in open(wld).read().split()]
    src=np.array(Image.open(png)); dbz=src.astype(np.float32)*0.5-32.5; dbz[src==0]=-99
    LON,LAT=grid(reg); v=map_coordinates(dbz,[(y0-LAT)/(-e),(LON-x0)/a],order=0,cval=-99,mode="constant")
    save(ramp(RADAR,v),name,glow=False)
open(f"{D}/n0q.wld","w").write("0.005 0 0 -0.005 -126.0 50.0")
radar(f"{D}/n0q.png",f"{D}/n0q.wld","main","radar_now"); radar(f"{D}/n0q_20250315.png",f"{D}/n0q.wld","main","radar_ex")
radar(f"{D}/n0q_AKCOMP.png",f"{D}/n0q_AKCOMP.wld","ak","ak_radar_now"); radar(f"{D}/n0q_HICOMP.png",f"{D}/n0q_HICOMP.wld","hi","hi_radar_now")
def field(path,short):
    ds=xr.open_dataset(path,engine="cfgrib",backend_kwargs={"filter_by_keys":{"shortName":short},"indexpath":""}); da=list(ds.data_vars.values())[0]
    return da.isel(step=-1) if "step" in da.dims else da
def regrid(da,reg,smooth=0):
    LON,LAT=grid(reg); la=da.latitude.values; lo=((da.longitude.values+180)%360)-180; a=np.nan_to_num(da.values.astype(np.float32))
    if smooth: a=gaussian_filter(a,smooth)
    return map_coordinates(a,[(LAT-la[0])/(la[1]-la[0]),(LON-lo[0])/(lo[1]-lo[0])],order=3,mode="nearest"),LON,LAT
RAIN=[[0,"#0b3d5c",0],[0.01,"#0b3d5c",0.0],[0.03,"#0b3d5c",0.6],[0.5,"#0f7ea3",0.85],[1,"#19b3b0",0.92],[2,"#3ccf74",0.95],[4,"#e9dc4c",0.97],[8,"#f7953a",1],[12,"#ef4a4f",1],[16,"#de46b8",1],[24,"#f6c2ff",1]]
SNOW=[[0,"#22416f",0],[0.5,"#22416f",0],[1,"#2f78cf",0.75],[3,"#57abf7",0.88],[6,"#8b85f2",0.92],[12,"#b65ce6",0.95],[18,"#e04fb5",0.97],[24,"#ff7fa9",1],[36,"#ffd3ec",1],[48,"#ffffff",1]]
TEMP=[[-30,"#f3e8ff",.8],[-10,"#b48cff",.8],[0,"#7b6cff",.8],[15,"#4f7dff",.78],[25,"#3fb3ff",.76],[32,"#e9f6ff",.8],[33,"#7ee0c4",.74],[45,"#6fd36b",.72],[55,"#e8e05a",.74],[65,"#ffb347",.76],[75,"#ff7043",.78],[90,"#e0245e",.8],[105,"#8b0a50",.84]]
GUST=[[0,"#59d3e8",0],[15,"#59d3e8",0],[20,"#59d3e8",.4],[30,"#7ae2a8",.62],[40,"#f2df5c",.78],[50,"#ff9b3d",.86],[60,"#ff4f6a",.92],[75,"#d43bd0",.96]]
CAPE=[[0,"#ffe27a",0],[100,"#ffe27a",0],[250,"#ffe27a",.4],[750,"#ffb547",.65],[1500,"#ff6b3d",.8],[2500,"#e8366d",.9],[4000,"#b23bd6",.95]]
calls={}
def picks(v,LON,LAT,k,fmt,mode="max",sep=40):
    a=v if mode=="max" else -v
    mx=(a==maximum_filter(a,size=sep)); idx=np.argwhere(mx); vals=a[mx]; order=np.argsort(-vals); out=[]
    for j in order:
        y,x=idx[j]; lon,lat=float(LON[y,x]),float(LAT[y,x])
        if not US.contains(Point(lon,lat)): continue
        if any(np.hypot((lon-o["lon"])*np.cos(np.radians(lat)),lat-o["lat"])<6 for o in out): continue
        out.append({"lon":round(lon,2),"lat":round(lat,2),"v":fmt(float(v[y,x])),"name":name_at(lon,lat)})
        if len(out)>=k: break
    return out
for reg,pre in (("main",""),("ak","ak_"),("hi","hi_")):
    G=f"{D}/gfs/{pre}"
    t,LON,LAT=regrid(field(G+"f006.grb","2t"),reg,0.6); t=t*9/5-459.67; save(ramp(TEMP,t),pre+"temp")
    if reg=="main": calls["temp"]=picks(t,LON,LAT,3,lambda x:f"{round(x)}°")+picks(t,LON,LAT,2,lambda x:f"{round(x)}°","min")
    sd,_,_=regrid(field(G+"f006.grb","sde"),reg,0.4); sd*=39.37; save(ramp(SNOW,sd),pre+"snow")
    if reg=="main": calls["snow"]=picks(sd,LON,LAT,4,lambda x:f'{x:.0f}"')
    q30,_,_=regrid(field(G+"f030.grb","tp"),reg,0.5); q6,_,_=regrid(field(G+"f006.grb","tp"),reg,0.5); qp=np.maximum(q30-q6,0)/25.4; save(ramp(RAIN,qp),pre+"qpf")
    if reg=="main": calls["qpf"]=picks(qp,LON,LAT,4,lambda x:(f'{x:.2f}"' if x<1 else f'{x:.1f}"').lstrip("0"))
    c,_,_=regrid(field(G+"f021.grb","cape"),reg,0.6); save(ramp(CAPE,c),pre+"cape")
    if reg=="main": calls["cape"]=picks(c,LON,LAT,3,lambda x:f"{round(x,-1):.0f}")
    g,_,_=regrid(field(G+"f006.grb","gust"),reg,0.5); g*=2.23694; save(ramp(GUST,g),pre+"gust")
    if reg=="main": calls["gust"]=picks(g,LON,LAT,4,lambda x:f"{round(x)}")
    print(reg,"done",flush=True)
json.dump({"calls":calls,"radar_valid":json.load(open(f"{D}/n0q.json"))["meta"]["valid"],"gfs":"GFS 0.25° 00Z 29 Nov 2026: f006 (valid 06Z 29 Nov) for temperature, snow depth, gusts; f006→f030 for 24 h rain; f021 (21Z 29 Nov) for CAPE",
  "regions":{k:list(v[:4]) for k,v in REG.items()}},open(f"{O}/meta.json","w"),indent=1)
print(json.dumps(calls)[:1500])
