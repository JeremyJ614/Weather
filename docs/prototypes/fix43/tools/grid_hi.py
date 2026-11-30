import numpy as np, json, time, warnings, pyart, sys
from scipy.ndimage import uniform_filter1d
from PIL import Image
warnings.filterwarnings("ignore")
S=sys.argv[1]; O=f"{S}/vol43"; f=f"{S}/radar/KTLX20130531_231434_V06.gz"
t0=time.time(); radar=pyart.io.read_nexrad_archive(f)
gf=pyart.filters.GateFilter(radar); gf.exclude_transition(); gf.exclude_invalid("reflectivity"); gf.exclude_below("reflectivity",-5)
vel=pyart.correct.dealias_region_based(radar,vel_field="velocity",gatefilter=gf,keep_original=False)
V=np.ma.masked_invalid(vel["data"]).astype(np.float32)
# storm motion from the SPC-surveyed El Reno path (23:03 -> 23:43 UTC): ~9 m/s toward the east
U,Vn=9.0,1.0
az=np.radians(radar.azimuth["data"])[:,None]; el=np.radians(radar.elevation["data"])[:,None]
srv=V-(U*np.sin(az)+Vn*np.cos(az))*np.cos(el)
# azimuthal shear per sweep: (1/r) dV/dphi over +-2 radials, light smoothing along range
r=radar.range["data"][None,:].astype(np.float32); azs=np.ma.zeros(V.shape,np.float32); azs.mask=True
Vf=np.ma.filled(V,np.nan)
for s in range(radar.nsweeps):
    a,b=radar.sweep_start_ray_index["data"][s],radar.sweep_end_ray_index["data"][s]+1
    v=Vf[a:b]; ang=np.unwrap(np.radians(radar.azimuth["data"][a:b]))
    if np.all(np.isnan(v)): continue
    vs=uniform_filter1d(np.nan_to_num(v),5,axis=1); vs[np.isnan(v)]=np.nan
    d=(np.roll(vs,-2,0)-np.roll(vs,2,0)); dphi=(np.roll(ang,-2)-np.roll(ang,2))[:,None]
    sh=d/(np.maximum(r,1000)*np.where(np.abs(dphi)<1e-6,np.nan,dphi))
    sh[:3]=np.nan; sh[-3:]=np.nan
    if (b-a)<300: sh[:]=np.nan
    azs[a:b]=np.ma.masked_invalid(sh)
for name,arr,units in (("srv",srv,"m/s"),("azshear",azs,"s-1")):
    radar.add_field(name,{"data":np.ma.masked_invalid(arr),"units":units},replace_existing=True)
print("decoded+derived",round(time.time()-t0,1),"s",flush=True)
NX=NY=240; NZ=64; HX=72000; ZT=16000; CEN=(35.50,-97.99)
grid=pyart.map.grid_from_radars((radar,),gatefilters=(gf,),grid_shape=(NZ,NY,NX),grid_limits=((0,ZT),(-HX/2,HX/2),(-HX/2,HX/2)),grid_origin=CEN,grid_origin_alt=0.0,
    fields=["reflectivity","cross_correlation_ratio","srv","azshear"],weighting_function="Barnes2",roi_func="dist_beam",min_radius=550.0,h_factor=1.2,nb=1.5,bsp=1.5)
print("gridded",round(time.time()-t0,1),"s",flush=True)
Z=np.ma.filled(grid.fields["reflectivity"]["data"],np.nan)
enc={"reflectivity":(-10,75,None),"cross_correlation_ratio":(0.2,1.05,0.99),"srv":(-45,45,0.0),"azshear":(-0.03,0.03,0.0)}
man={"shape":[NZ,NY,NX],"dx":HX/NX,"dz":ZT/NZ,"origin":CEN,"radar":{"id":"KTLX","lat":float(radar.latitude["data"][0]),"lon":float(radar.longitude["data"][0])},
 "atlas":{"cols":8,"rows":8},"method":"Py-ART 2.3 grid_from_radars, Barnes2, dist_beam ROI (min 550 m, beam factor 1.5); region-based dealiasing",
 "storm_motion":{"u":U,"v":Vn,"source":"SPC El Reno path, 23:03-23:43 UTC"},"frames":[{"time":"2013-05-31 23:14:34Z","file":"KTLX20130531_231434_V06.gz","fields":{}}]}
for fld,(lo,hi,fill) in enc.items():
    a=np.ma.filled(grid.fields[fld]["data"],np.nan).astype(np.float32)
    if fill is not None: a[~np.isfinite(a)|~(Z>=(30 if fld in ("cross_correlation_ratio","azshear") else 20))]=fill
    q=np.clip((np.nan_to_num(a,nan=lo)-lo)/(hi-lo)*254+1,1,255).astype(np.uint8)
    if fill is None: q[~np.isfinite(a)]=0
    atlas=np.zeros((8*NY,8*NX),np.uint8)
    for z in range(NZ): atlas[(z//8)*NY:(z//8+1)*NY,(z%8)*NX:(z%8+1)*NX]=q[z]
    fn=f"hi_{fld[:4]}.png"; Image.fromarray(atlas,"L").save(f"{O}/{fn}",optimize=True)
    man["frames"][0]["fields"][fld]={"file":fn,"lo":lo,"hi":hi,"units":grid.fields[fld].get("units",""),"display_fill":fill}
    if fld=="azshear": print("azshear max s-1", float(np.nanmax(a)), "p99.9", float(np.nanpercentile(a[a>0],99.9)) if (a>0).any() else 0)
    if fld=="srv": print("srv range", float(np.nanmin(a)), float(np.nanmax(a)))
json.dump(man,open(f"{O}/manifest.json","w"),indent=1); np.save(f"{O}/refl.npy",Z); print("done",round(time.time()-t0,1),"s")
