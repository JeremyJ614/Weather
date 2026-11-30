import sys, json, time, gzip, numpy as np, pyart, warnings
warnings.filterwarnings("ignore")
S=sys.argv[1]; files=sys.argv[2:]
CEN=(35.50,-97.98)  # El Reno storm, 31 May 2013
NX=NY=160; NZ=40; HX=96000; ZT=16000
out={"frames":[]}
for i,f in enumerate(files):
    t0=time.time()
    radar=pyart.io.read_nexrad_archive(f)
    rlat=radar.latitude["data"][0]; rlon=radar.longitude["data"][0]
    gf=pyart.filters.GateFilter(radar); gf.exclude_transition(); gf.exclude_invalid("reflectivity"); gf.exclude_below("reflectivity",-5)
    fields=["reflectivity","cross_correlation_ratio"]
    if i==len(files)-1:
        vel=pyart.correct.dealias_region_based(radar,vel_field="velocity",gatefilter=gf,keep_original=False)
        radar.add_field("vel_dealiased",vel,replace_existing=True); fields.append("vel_dealiased")
    # grid origin over the storm; offsets relative to radar
    grid=pyart.map.grid_from_radars((radar,),gatefilters=(gf,),grid_shape=(NZ,NY,NX),
        grid_limits=((0,ZT),(-HX/2,HX/2),(-HX/2,HX/2)),grid_origin=CEN,grid_origin_alt=0.0,
        fields=fields,weighting_function="Barnes2",roi_func="dist_beam",min_radius=800.0,h_factor=1.3,nb=1.6,bsp=1.6)
    enc={"reflectivity":(-10,75),"cross_correlation_ratio":(0.2,1.05),"vel_dealiased":(-45,45)}
    fr={"time":str(pyart.util.datetime_from_radar(radar))+"Z","file":f.split("/")[-1],"fields":{}}
    for fld in fields:
        a=grid.fields[fld]["data"]; m=np.ma.getmaskarray(a); lo,hi=enc[fld]
        q=np.clip((np.ma.filled(a,lo)-lo)/(hi-lo)*254+1,1,255).astype(np.uint8); q[m]=0
        name=f"f{i}_{fld[:4]}"; open(f"{S}/vol/{name}.bin","wb").write(q.tobytes())
        fr["fields"][fld]={"file":name+".bin","lo":lo,"hi":hi,"units":grid.fields[fld].get("units",""),"valid":int((q>0).sum())}
        if fld=="reflectivity": np.save(f"{S}/vol/{name}.npy",np.ma.filled(a,np.nan).astype(np.float32))
    out["frames"].append(fr); print(f, round(time.time()-t0,1),"s", {k:v["valid"] for k,v in fr["fields"].items()}, flush=True)
out.update({"shape":[NZ,NY,NX],"dx":HX/NX,"dz":ZT/NZ,"origin":CEN,"radar":{"id":"KTLX","lat":float(rlat),"lon":float(rlon)},
  "encoding":"uint8, 0 = no data, 1..255 linear between lo and hi","method":"Py-ART grid_from_radars, Barnes2, dist_beam ROI (min 800 m, beam factor 1.6 to bridge tilt gaps)"})
json.dump(out,open(f"{S}/vol/manifest.json","w"),indent=1)
