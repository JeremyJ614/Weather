import numpy as np, json, sys
from PIL import Image
from pyproj import Transformer
from scipy.ndimage import map_coordinates
S=sys.argv[1]; g=json.load(open(f"{S}/ov/grid.json")); W0,S0,E0,N0=g["bbox"]; W,H=g["w"],g["h"]
my=lambda lat: np.log(np.tan(np.pi/4+np.radians(lat)/2))
lons=np.linspace(W0,E0,W,endpoint=False)+(E0-W0)/W/2
yy=np.linspace(my(N0),my(S0),H,endpoint=False)+(my(S0)-my(N0))/H/2
lats=np.degrees(2*np.arctan(np.exp(yy))-np.pi/2)
LON,LAT=np.meshgrid(lons,lats)
h=35786023.0
tr=Transformer.from_crs("EPSG:4326",f"+proj=geos +h={h} +lon_0=-75.2 +sweep=x +ellps=GRS80",always_xy=True)
X,Y=tr.transform(LON,LAT); X=X/h; Y=Y/h
x0,x1,y0,y1=-0.101360,0.038640,0.128240,0.044240
col=(X-x0)/(x1-x0)*5000-0.5; row=(y0-Y)/(y0-y1)*3000-0.5
bad=~np.isfinite(col)|~np.isfinite(row)|(row>2860)|((row>2560)&(col<380))
col[~np.isfinite(col)]=-10; row[~np.isfinite(row)]=-10
for name in ("GEOCOLOR","13"):
    src=np.array(Image.open(f"{S}/data/sat/goes_{name}.jpg").convert("RGB")).astype(np.float32)
    out=np.stack([map_coordinates(src[...,c],[row,col],order=1,cval=0) for c in range(3)],-1)
    if False:
        # enhanced IR: grayscale -> cold tops colored
        v=out.mean(-1)
        stops=[(0,(6,8,14)),(90,(40,44,58)),(150,(120,128,150)),(185,(205,212,228)),(205,(110,170,255)),(222,(80,220,170)),(236,(250,220,80)),(246,(255,110,60)),(255,(255,60,200))]
        xs=[s[0] for s in stops]; out=np.stack([np.interp(v,xs,[s[1][c] for s in stops]) for c in range(3)],-1)
    a=np.full(out.shape[:2],255,np.uint8); a[bad]=0
    Image.fromarray(np.dstack([np.clip(out,0,255).astype(np.uint8),a]),"RGBA").save(f"{S}/ov/sat_{name.lower()}.png",optimize=True)
    print(name,"ok")
