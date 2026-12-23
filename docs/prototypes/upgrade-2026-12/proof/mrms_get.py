# Downloads and decodes each MRMS candidate for a storm time; saves the field on the thumbnail grid.
import re,sys,gzip,struct,io,urllib.request,numpy as np,datetime as dt,concurrent.futures as cf
from PIL import Image
Image.MAX_IMAGE_PIXELS=None
B="https://noaa-mrms-pds.s3.amazonaws.com/"
T=dt.datetime(2025,5,16,22,20)
W,H=480,320
merc=lambda a:np.log(np.tan(np.pi/4+np.radians(a)/2)); inv=lambda y:np.degrees(2*np.arctan(np.exp(y))-np.pi/2)
def grid(box):
    y0,y1=merc(box[3]),merc(box[1]); return inv(y0+(np.arange(H)+.5)/H*(y1-y0)), box[0]+(np.arange(W)+.5)/W*(box[2]-box[0])
BOX=dict(Z=[-89.7,36.05,-86.3,37.85],U=[-93,33,-79,41.2],R=[-91.6,35.9,-84.4,39.75],F=[-92,33.6,-84.5,37.6]); US=[-125,23.5,-66.5,50]
def near(p,t):
    a=t-dt.timedelta(minutes=95); a=a if a.date()==t.date() else t.replace(hour=0,minute=0)
    x=urllib.request.urlopen(f"{B}?list-type=2&prefix=CONUS/{p}/{t:%Y%m%d}/&start-after=CONUS/{p}/{t:%Y%m%d}/MRMS_{p}_{a:%Y%m%d-%H%M%S}&max-keys=300",timeout=60).read().decode()
    k=re.findall(r"<Key>([^<]*)</Key>",x)
    return min(k,key=lambda s:abs((dt.datetime.strptime(re.search(r"_(\d{8}-\d{6})",s).group(1),"%Y%m%d-%H%M%S")-t).total_seconds()))
def dec(b):
    b=gzip.decompress(b); o=16; s={}
    while b[o:o+4]!=b"7777":
        n=struct.unpack(">I",b[o:o+4])[0]; s[b[o+4]]=b[o:o+n]; o+=n
    g=s[3]; ni,nj=struct.unpack(">II",g[30:38]); la,lo=struct.unpack(">II",g[46:54]); di,dj=struct.unpack(">II",g[63:71])
    q=s[5]; tp=struct.unpack(">H",q[9:11])[0]; R=struct.unpack(">f",q[11:15])[0]; sg=lambda v:-(v&0x7fff) if v&0x8000 else v; E,D=map(sg,struct.unpack(">HH",q[15:19]))
    im=np.array(Image.open(io.BytesIO(s[7][5:])))
    if im.ndim==3: im=sum(im[...,c].astype(np.float64)*256**(im.shape[2]-1-c) for c in range(im.shape[2]))
    im=im.astype(np.float32); assert im.shape==(nj,ni),f"{im.shape} vs {(nj,ni)} tpl{tp}/{q[19]}" 
    return (R+im*2.0**E)/10.0**D,la/1e6,lo/1e6-360,dj/1e6,di/1e6,tp,q[19]
def one(a):
    p,box=a
    try:
        k=near(p,dt.datetime(2025,4,5,11,0) if box=='F' else T); v,la,lo,dj,di,tp,bits=dec(urllib.request.urlopen(B+k,timeout=100).read())
        lat,lon=grid(BOX[box]); yi=np.clip(((la-lat)/dj).round().astype(int),0,v.shape[0]-1); xi=np.clip(((lon-lo)/di).round().astype(int),0,v.shape[1]-1)
        out=v[yi][:,xi].astype(np.float32); key="x_"+p.split("_00.")[0].replace("-","m")
        out.tofile(f"fld/{key}.f32"); g=v[v>-90]; return f"OK {key} tpl{tp}/{bits}bit {k[-22:-9]} all {g.min():.3g}..{g.max():.3g} thumb {np.percentile(out,50):.3g} {np.percentile(out,95):.3g} {out.max():.4g}"
    except Exception as e: return f"FAIL {p} {type(e).__name__} {str(e)[:90]}"
if __name__=="__main__":
    with cf.ThreadPoolExecutor(5) as ex:
        for r in ex.map(one,[(a[:-2],a[-1]) if a[-2]=="@" else (a,"Z") for a in sys.argv[1:]]): print(r,flush=True)
