import json,struct,urllib.request,sys,numpy as np
S="20260906"
E="https://ecmwf-forecasts.s3.eu-central-1.amazonaws.com"
def rng(u,a,b): return urllib.request.urlopen(urllib.request.Request(u,headers={"Range":f"bytes={a}-{b}"}),timeout=60).read()
def secs(b):
    o=16
    while b[o:o+4]!=b"7777":
        n=struct.unpack(">I",b[o:o+4])[0]; yield b[o+4],b[o:o+n]; o+=n
u=f"{E}/{S}/12z/ifs/0p25/oper/{S}120000-12h-oper-fc"
idx=[json.loads(l) for l in urllib.request.urlopen(u+".index").read().decode().splitlines() if l.strip()]
for want in ("mucape","2t","10fg"):
    d=next(x for x in idx if x["param"]==want)
    b=rng(u+".grib2",d["_offset"],d["_offset"]+d["_length"]-1); open(f"fld/ec_{want}.grib2","wb").write(b)
    for n,s in secs(b):
        if n==3: print(want,"grid tpl",struct.unpack(">H",s[12:14])[0],"ni,nj",struct.unpack(">II",s[30:38]),"lat1,lon1",struct.unpack(">iI",s[46:54]),"scan",s[71])
        if n==5: print("  tpl",struct.unpack(">H",s[9:11])[0],"npts",struct.unpack(">I",s[5:9])[0],"R",struct.unpack(">f",s[11:15])[0],"E,D",struct.unpack(">HH",s[15:19]),"bits",s[19],"flags",s[21],"block",s[22],"rsi",struct.unpack(">H",s[23:25])[0],len(b))
def tpl(u,m):
    i=[l.split(":") for l in urllib.request.urlopen(u+".idx").read().decode().splitlines()]
    k=next(n for n,l in enumerate(i) if m in ":"+":".join(l[3:5])+":")
    b=rng(u,int(i[k][1]),int(i[k+1][1])-1)
    return [struct.unpack(">H",s[9:11])[0] for n,s in secs(b) if n==5],[struct.unpack(">H",s[12:14])[0] for n,s in secs(b) if n==3],len(b)
import re
B="https://noaa-rap-pds.s3.amazonaws.com/"
x=urllib.request.urlopen(f"{B}?list-type=2&prefix=rap.{S}/rap.t12z&max-keys=1000").read().decode()
fs=sorted(set(re.sub(r"f\d\d\.","fNN.",re.search(r"rap\.t12z\.(.*)",k).group(1)) for k in re.findall(r"<Key>([^<]*grib2)</Key>",x)))
print(fs)
for f in fs:
    if "NN" in f:
        try: print(f,tpl(f"{B}rap.{S}/rap.t12z.{f.replace('NN','12')}",":CAPE:surface:"))
        except Exception as e: print(f,"no",str(e)[:60])
