import numpy as np, json, math, os, sys, glob, shapefile
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates
from skimage.measure import find_contours
from shapely.geometry import LineString, shape, Point
from shapely.prepared import prep
from shapely.validation import make_valid
from pyproj import Transformer
S=sys.argv[1]; T=f"{S}/tiles/dem"; O=f"{S}/geo"
def mosaic(z,w,s,e,n):
    tx=lambda lon:int((lon+180)/360*2**z); ty=lambda lat:int((1-math.log(math.tan(math.radians(lat))+1/math.cos(math.radians(lat)))/math.pi)/2*2**z)
    x0,x1,y0,y1=tx(w),tx(e),ty(n),ty(s); A=np.zeros(((y1-y0+1)*256,(x1-x0+1)*256),np.float32)
    for x in range(x0,x1+1):
        for y in range(y0,y1+1):
            p=f"{T}/{z}/{x}/{y}.png"
            if not os.path.exists(p): continue
            a=np.array(Image.open(p).convert("RGB")).astype(np.float32); A[(y-y0)*256:(y-y0+1)*256,(x-x0)*256:(x-x0+1)*256]=a[...,0]*256+a[...,1]+a[...,2]/256-32768
    def px2ll(r,c):
        X=(x0+c/256)/2**z; Y=(y0+r/256)/2**z; lon=X*360-180; lat=np.degrees(np.arctan(np.sinh(np.pi*(1-2*Y)))); return lon,lat
    def ll2px(lon,lat):
        X=(np.asarray(lon)+180)/360*2**z; Y=(1-np.log(np.tan(np.radians(lat))+1/np.cos(np.radians(lat)))/np.pi)/2*2**z; return (Y-y0)*256,(X-x0)*256
    return A,px2ll,ll2px
r=shapefile.Reader(glob.glob(f"{S}/ne/ne_10m_admin_0_countries_lakes/*.shp")[0]); fl=[f[0] for f in r.fields[1:]]
US=make_valid([shape(s.shape.__geo_interface__) for s in r.iterShapeRecords() if dict(zip(fl,s.record))["ADM0_A3"]=="USA"][0]); USP=prep(US)
feats=[]; dots=[]
for (w,s,e,n,z,step,sm) in ((-128,23,-64,50,6,300,2.2),(-170,51,-129,72,5,400,1.6),(-161,18.5,-154,22.6,6,300,1.2)):
    A,px2ll,ll2px=mosaic(z,w,s,e,n); B=gaussian_filter(A,sm)
    for lv in range(step,4400,step):
        for c in find_contours(B,lv):
            if len(c)<12: continue
            lon,lat=px2ll(c[:,0],c[:,1]); ls=LineString(np.c_[lon,lat]).simplify(0.01)
            if ls.length<0.25: continue
            feats.append({"type":"Feature","properties":{"e":lv,"idx":int(lv%1500==0)},"geometry":{"type":"LineString","coordinates":[[round(x,3),round(y,3)] for x,y in ls.coords]}})
    # dot matrix: an even grid in equal-area meters, elevation sampled at each dot
    crs={"conus":"EPSG:5070","ak":"EPSG:3338","hi":"ESRI:102007"}["conus" if w>-129 and n<51 else "ak" if n>60 else "hi"]
    fw=Transformer.from_crs("EPSG:4326",crs,always_xy=True); bw=Transformer.from_crs(crs,"EPSG:4326",always_xy=True)
    xs,ys=fw.transform([w,e,w,e],[s,s,n,n]); sp=30000 if crs=="EPSG:5070" else 60000 if crs=="EPSG:3338" else 9000
    gx,gy=np.meshgrid(np.arange(min(xs),max(xs),sp),np.arange(min(ys),max(ys),sp)); lon,lat=bw.transform(gx.ravel(),gy.ravel())
    rr,cc=ll2px(np.array(lon),np.array(lat)); el=map_coordinates(B,[rr,cc],order=1,mode="nearest")
    for lo,la,ev in zip(lon,lat,el):
        if USP.contains(Point(lo,la)): dots.append({"type":"Feature","properties":{"e":int(max(ev,0))},"geometry":{"type":"Point","coordinates":[round(lo,3),round(la,3)]}})
json.dump({"type":"FeatureCollection","features":feats},open(f"{O}/contours.geojson","w"),separators=(",",":"))
json.dump({"type":"FeatureCollection","features":dots},open(f"{O}/dots.geojson","w"),separators=(",",":"))
print("contours",len(feats),os.path.getsize(f"{O}/contours.geojson")//1024,"KB; dots",len(dots),os.path.getsize(f"{O}/dots.geojson")//1024,"KB")
