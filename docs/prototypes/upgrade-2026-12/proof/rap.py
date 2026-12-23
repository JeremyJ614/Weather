import struct,urllib.request,numpy as np,eccodes as ec,io,sys
S="20260906"; U=f"https://noaa-rap-pds.s3.amazonaws.com/rap.{S}/rap.t12z.wrfprsf12.grib2"
i=[l.split(":") for l in urllib.request.urlopen(U+".idx").read().decode().splitlines()]
W,H=360,230; box=[-125,23.5,-66.5,50]
merc=lambda a:np.log(np.tan(np.pi/4+np.radians(a)/2)); inv=lambda y:np.degrees(2*np.arctan(np.exp(y))-np.pi/2)
y0,y1=merc(box[3]),merc(box[1])
lat=inv(y0+(np.arange(H)+.5)/H*(y1-y0))[:,None]*np.ones((1,W)); lon=(box[0]+(np.arange(W)+.5)/W*(box[2]-box[0]))[None,:]*np.ones((H,1))
def rec(m):
    k=next(n for n,l in enumerate(i) if m in ":"+":".join(l[3:5])+":")
    b=urllib.request.urlopen(urllib.request.Request(U,headers={"Range":f"bytes={i[k][1]}-{int(i[k+1][1])-1}"})).read()
    o=16
    while b[o:o+4]!=b"7777":
        n=struct.unpack(">I",b[o:o+4])[0]
        if b[o+4]==3: s=b[o:o+n]
        o+=n
    sg=lambda v:-(v&0x7fffffff) if v&0x80000000 else v
    ni,nj=struct.unpack(">II",s[30:38]); la1,lo1=(sg(x)/1e6 for x in struct.unpack(">II",s[46:54])); lac,loc=(sg(x)/1e6 for x in struct.unpack(">II",s[55:63])); di,dj=(x/1e9 for x in struct.unpack(">II",s[63:71]))
    g=ec.codes_new_from_message(b); v=ec.codes_get_values(g).reshape(nj,ni)
    return v,(ni,nj,la1,lo1,lac,loc,di,dj,s[71])
def rot(la,lo,lac,loc):
    a,c=np.radians(la),np.radians(lac); d=np.radians(lo-loc)
    x=np.cos(c)*np.cos(a)*np.cos(d)+np.sin(c)*np.sin(a); y=np.cos(a)*np.sin(d); z=-np.sin(c)*np.cos(a)*np.cos(d)+np.cos(c)*np.sin(a)
    return np.degrees(np.arcsin(z)),np.degrees(np.arctan2(y,x))
for key,m in dict(m_rap_cape=":CAPE:90-0 mb above ground:",m_rap_esp=":ESP:0-3000 m above ground:",m_rap_srh=":HLCY:1000-0 m above ground:",m_rap_hgt=":HGT:surface:").items():
    v,(ni,nj,la1,lo1,lac,loc,di,dj,scan)=rec(m)
    r0,l0=rot(np.array(la1),np.array(lo1 if lo1<180 else lo1-360),lac,loc if loc<180 else loc-360)
    r,l=rot(lat,lon,lac,loc if loc<180 else loc-360)
    x=((l-l0)/di).round().astype(int); y=((r-r0)/dj).round().astype(int)
    ok=(x>=0)&(x<ni)&(y>=0)&(y<nj); o=np.full((H,W),np.nan,np.float32); o[ok]=v[y[ok],x[ok]]; o.tofile(f"fld/{key}.f32")
    print(key,ni,nj,la1,lo1,lac,loc,di,dj,scan,"range",v.min(),v.max(),"covered",ok.mean())
    if key=="m_rap_hgt":
        for n,a,b,t in(("Denver",39.74,-104.99,1609),("New Orleans",29.95,-90.07,2),("Albuquerque",35.08,-106.65,1619),("Oklahoma City",35.47,-97.52,366)):
            q,w=rot(np.array(a),np.array(b),lac,loc-360 if loc>180 else loc); print(n,v[int(round(float((q-r0)/dj))),int(round(float((w-l0)/di)))],"true",t)
