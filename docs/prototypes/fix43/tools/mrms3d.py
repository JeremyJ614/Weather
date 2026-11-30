import numpy as np, glob, gzip, json, os, sys, warnings, xarray as xr, tempfile
from PIL import Image
warnings.filterwarnings("ignore")
S=sys.argv[1]; O=f"{S}/vol43"; os.makedirs(O,exist_ok=True)
files=sorted(glob.glob(f"{S}/d43/mrms/*.grib2.gz")); H=[float(os.path.basename(f)[:5]) for f in files]
W,E,SS,N,step=-92.5,-85.0,30.5,37.0,2   # 0.02 deg
lv=[]
for f in files:
    raw=gzip.open(f).read(); tmp=f[:-3]; open(tmp,"wb").write(raw)
    ds=xr.open_dataset(tmp,engine="cfgrib",backend_kwargs={"indexpath":""}); da=list(ds.data_vars.values())[0]
    lat=da.latitude.values; lon=((da.longitude.values+180)%360)-180
    yi=np.where((lat>=SS)&(lat<=N))[0]; xi=np.where((lon>=W)&(lon<=E))[0]
    a=da.values[yi[0]:yi[-1]+1:step, xi[0]:xi[-1]+1:step].astype(np.float32)
    if lat[0]>lat[-1]: a=a[::-1]   # south first
    lv.append(a); os.remove(tmp)
V=np.stack(lv)  # (33, ny, nx) heights H km MSL
print("raw",V.shape,"range",np.nanmin(V),np.nanmax(V),"valid time", str(da.valid_time.values) if "valid_time" in da.coords else "")
# uniform 0.5 km levels 0.5..19.5 km (40), linear in height; missing (<-30) stays missing
Hz=np.arange(0.5,20.0,0.5); Hs=np.array(H)
out=np.full((len(Hz),)+V.shape[1:],-99,np.float32)
for k,h in enumerate(Hz):
    j=np.searchsorted(Hs,h)
    if j==0: out[k]=V[0]; continue
    if j>=len(Hs): out[k]=V[-1] if h<=Hs[-1]+0.5 else -99; continue
    w=(h-Hs[j-1])/(Hs[j]-Hs[j-1]); out[k]=V[j-1]*(1-w)+V[j]*w
    bad=(V[j-1]<-30)|(V[j]<-30); out[k][bad]=-99
NZ,NY,NX=out.shape; lo,hi=-10.0,75.0
q=np.clip((out-lo)/(hi-lo)*254+1,1,255).astype(np.uint8); q[out<-30]=0; q[out<5]=0
cols=8; rows=int(np.ceil(NZ/cols)); atlas=np.zeros((rows*NY,cols*NX),np.uint8)
for z in range(NZ): atlas[(z//cols)*NY:(z//cols+1)*NY,(z%cols)*NX:(z%cols+1)*NX]=q[z]
Image.fromarray(atlas,"L").save(f"{O}/mrms_refl.png",optimize=True)
km_x=(E-W)*111.32*np.cos(np.radians((SS+N)/2)); km_y=(N-SS)*110.95
man={"shape":[NZ,NY,NX],"bbox":[W,SS,E,N],"dz_km":0.5,"km":[round(km_x),round(km_y),20],"atlas":{"cols":cols,"rows":rows},
 "frames":[{"time":"2025-03-15 21:00Z","file":"MRMS MergedReflectivityQC, 33 heights","fields":{"reflectivity":{"file":"mrms_refl.png","lo":lo,"hi":hi,"units":"dBZ"}}}],
 "method":"NOAA MRMS 3D mosaic (all radars merged by NOAA), 0.02 deg, resampled to 0.5 km heights","origin":[(SS+N)/2,(W+E)/2]}
json.dump(man,open(f"{O}/mrms_manifest.json","w"),indent=1); print("mrms atlas", atlas.shape, os.path.getsize(f"{O}/mrms_refl.png")//1024,"KB", man["km"])
