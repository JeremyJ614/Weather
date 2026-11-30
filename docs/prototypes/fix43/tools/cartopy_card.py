import numpy as np, xarray as xr, warnings, glob, shapefile, sys
import matplotlib; matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib import font_manager as fm, patheffects as pe
from matplotlib.colors import LinearSegmentedColormap, BoundaryNorm
import cartopy.crs as ccrs
from cartopy.feature import ShapelyFeature
from shapely.geometry import shape
from shapely.validation import make_valid
from shapely.geometry import Point
from shapely.prepared import prep
from scipy.ndimage import maximum_filter, gaussian_filter
warnings.filterwarnings("ignore")
S=sys.argv[1]; D=f"{S}/d43"
for f in glob.glob(f"{D}/fonts/*.ttf"): fm.fontManager.addfont(f)
DISP=fm.FontProperties(fname=glob.glob(f"{D}/fonts/AlfaSlab*")[0]); SB=lambda sz: fm.FontProperties(fname=f"{D}/fonts/outfit-700.ttf",size=sz); SR=lambda sz: fm.FontProperties(fname=f"{D}/fonts/outfit-400.ttf",size=sz); MO=lambda sz: fm.FontProperties(fname=f"{D}/fonts/jbmono-500.ttf",size=sz)
ds=xr.open_dataset(f"{D}/qpe24.grib2",engine="cfgrib",backend_kwargs={"indexpath":""}); da=list(ds.data_vars.values())[0]
lat=da.latitude.values; lon=((da.longitude.values+180)%360)-180; q=da.values.astype(np.float32)/25.4; q[q<0]=np.nan
valid=str(da.valid_time.values)[:16].replace("T"," ")
q=q[::2,::2]; lat=lat[::2]; lon=lon[::2]
stops=[(0.01,"#0b3d5c"),(0.5,"#0f7ea3"),(1,"#19b3b0"),(2,"#3ccf74"),(4,"#e9dc4c"),(8,"#f7953a"),(12,"#ef4a4f"),(16,"#de46b8"),(24,"#f6c2ff")]
bounds=[0.01,0.1,0.25,0.5,0.75,1,1.5,2,3,4,6,8,10,12,16,20,24]
def col(v):
    xs=[s[0] for s in stops]; i=max(0,min(len(xs)-2,np.searchsorted(xs,v)-1)); a,b=stops[i],stops[i+1]; t=(np.log(v)-np.log(a[0]))/(np.log(b[0])-np.log(a[0])); t=min(max(t,0),1)
    ca=np.array(matplotlib.colors.to_rgb(a[1])); cb=np.array(matplotlib.colors.to_rgb(b[1])); return tuple(ca+(cb-ca)*t)
cmap=matplotlib.colors.ListedColormap([col(v) for v in bounds[:-1]]); norm=BoundaryNorm(bounds,cmap.N)
r=shapefile.Reader(glob.glob(f"{S}/ne/ne_10m_admin_0_countries_lakes/*.shp")[0]); fl=[f[0] for f in r.fields[1:]]
US=make_valid([shape(s.shape.__geo_interface__) for s in r.iterShapeRecords() if dict(zip(fl,s.record))["ADM0_A3"]=="USA"][0])
USP=prep(US)
r=shapefile.Reader(glob.glob(f"{S}/ne/ne_10m_admin_1_states_provinces_lakes/*.shp")[0]); fl=[f[0] for f in r.fields[1:]]
ST=[make_valid(shape(s.shape.__geo_interface__)) for s in r.iterShapeRecords() if dict(zip(fl,s.record))["adm0_a3"]=="USA"]
BG="#0b0c14"; LAND="#171924"; GOLD="#d9b76f"
W,H=2160,2700; dpi=200
fig=plt.figure(figsize=(W/dpi,H/dpi),dpi=dpi,facecolor=BG)
proj=ccrs.AlbersEqualArea(central_longitude=-96,central_latitude=37.5,standard_parallels=(29.5,45.5))
ax=fig.add_axes([0.02,0.16,0.96,0.62],projection=proj); ax.set_extent([-121,-72.5,22.5,50.5],ccrs.PlateCarree()); ax.set_facecolor(BG); ax.spines["geo"].set_visible(False)
pc=ccrs.PlateCarree()
ax.add_feature(ShapelyFeature([US],pc),facecolor=LAND,edgecolor="none",zorder=1)
m=ax.pcolormesh(lon,lat,np.ma.masked_invalid(np.where(q>=0.01,q,np.nan)),cmap=cmap,norm=norm,transform=pc,zorder=2,shading="auto",rasterized=True)
m.set_clip_path(matplotlib.patches.PathPatch(matplotlib.path.Path([[0,0]]),transform=ax.transData))  # replaced below
from cartopy.mpl.patch import geos_to_path
clip=geos_to_path(proj.project_geometry(US,pc)); cp=matplotlib.path.Path.make_compound_path(*clip); m.set_clip_path(matplotlib.patches.PathPatch(cp,transform=ax.transData))
ax.add_feature(ShapelyFeature(ST,pc),facecolor="none",edgecolor=(1,1,1,0.26),linewidth=0.7,zorder=3)
for lw,al in ((7,0.10),(4,0.18),(1.6,0.85)): ax.add_feature(ShapelyFeature([US],pc),facecolor="none",edgecolor=matplotlib.colors.to_rgba(GOLD,al),linewidth=lw,zorder=4)
# callouts: biggest totals with town names
r=shapefile.Reader(glob.glob(f"{S}/ne/ne_10m_populated_places_simple/*.shp")[0]); fl=[f[0] for f in r.fields[1:]]
PL=[(d["name"],d["longitude"],d["latitude"]) for d in (dict(zip(fl,s.record)) for s in r.iterShapeRecords()) if d["adm0_a3"]=="USA" and d["pop_max"]>=8000]
A=np.array([[p[1],p[2]] for p in PL]); qq=np.nan_to_num(gaussian_filter(np.nan_to_num(q),1.5)); mx=(qq==maximum_filter(qq,size=60))&(qq>0.25)
LON,LAT=np.meshgrid(lon,lat); cand=sorted(zip(qq[mx],LON[mx],LAT[mx]),reverse=True); picks=[]
for v,x,y in cand:
    if x<-125 or x>-66 or y<24 or y>49.5 or not USP.contains(Point(x,y)): continue
    if any(np.hypot(x-p[1],y-p[2])<5 for p in picks): continue
    d=np.hypot((A[:,0]-x)*np.cos(np.radians(y)),A[:,1]-y); picks.append((v,x,y,PL[int(d.argmin())][0]))
    if len(picks)==4: break
for v,x,y,n in picks:
    ax.plot(x,y,"o",ms=7,mfc="white",mec="black",mew=1.5,transform=pc,zorder=6)
    s=(f"{v:.2f}" if v<1 else f"{v:.1f}").lstrip("0")+'"'
    ax.text(x,y,s+"\n",transform=pc,ha="center",va="bottom",fontproperties=DISP,fontsize=26,color="white",zorder=7,path_effects=[pe.withStroke(linewidth=6,foreground=(0.02,0.03,0.05,0.9))])
    ax.text(x,y,"\n\n"+n.upper(),transform=pc,ha="center",va="top",fontproperties=SB(10.5),color="white",zorder=7,path_effects=[pe.withStroke(linewidth=4,foreground=(0.02,0.03,0.05,0.9))])
fig.text(0.045,0.955,"SSWX WEATHER CENTER  ·  LAST 24 HOURS",fontproperties=SB(13),color=GOLD)
fig.text(0.955,0.955,"WEATHER.SSWX.SPACE",fontproperties=SB(13),color=GOLD,ha="right")
t=fig.text(0.045,0.875,"LAST 24 HOURS",fontproperties=DISP,fontsize=50,color=GOLD,path_effects=[pe.withStroke(linewidth=14,foreground=(0.85,0.72,0.43,0.18))])
fig.text(0.045,0.83,"OF RAIN",fontproperties=DISP,fontsize=50,color="white")
fig.text(0.045,0.80,f"MRMS MULTI-SENSOR · ENDING {valid} UTC",fontproperties=MO(13),color="#a3a8bd")
cax=fig.add_axes([0.045,0.085,0.91,0.012]); cb=fig.colorbar(m,cax=cax,orientation="horizontal",ticks=[0.25,1,2,4,8,16,24]); cb.outline.set_visible(False)
cb.ax.tick_params(colors="#a3a8bd",labelsize=11,length=0); cb.ax.set_xticklabels(["0.25","1","2","4","8","16","24"],fontproperties=MO(11))
fig.text(0.045,0.11,"TOTAL RAIN (INCHES)",fontproperties=SB(12),color="#d6d9e6")
fig.text(0.5,0.03,"NOAA MRMS multi-sensor precipitation (radar and gauges), Pass 2 · rendered with Cartopy, vector borders",fontproperties=SR(10),color="#a3a8bd",ha="center")
fig.savefig(f"{S}/site43/img/cartopy_hq.png",dpi=dpi,facecolor=BG); print("saved",valid,[(round(v,2),n) for v,_,_,n in picks])
