# Level 2 volumes to small cubes around one storm: python grid.py site-file-prefix lat lon half_km n nz dz out  (t0 t1 as HHMM)
import sys,glob,re,numpy as np,datetime as D,warnings; warnings.filterwarnings("ignore")
from metpy.io import Level2File
from concurrent.futures import ProcessPoolExecutor
def vol(a):
    f,sla,slo,la0,lo0,half,n,nz,dz=a
    try: L=Level2File(f)
    except Exception as e: return f,None,str(e)
    X=(np.arange(n)+.5)/n*2*half-half; gx,gy=np.meshgrid(X,X)   # y north
    ox=(lo0-slo)*111.32*np.cos(np.radians((la0+sla)/2)); oy=(la0-sla)*110.95
    r=np.hypot(gx+ox,gy+oy); az=np.degrees(np.arctan2(gx+ox,gy+oy))%360
    els=[];sw=[]
    for s in L.sweeps:
        try:
            el=float(np.median([ray[0].el_angle for ray in s])); m=s[0][4].get(b"REF")
            if m is None: continue
            h=m[0]; A=np.array([ray[0].az_angle for ray in s]); 
            ng=max(len(ray[4][b"REF"][1]) for ray in s if b"REF" in ray[4]); Z=np.full((len(s),ng),np.nan,np.float32)
            for i,ray in enumerate(s):
                if b"REF" in ray[4]: q=ray[4][b"REF"][1]; Z[i,:len(q)]=q
        except Exception: continue
        if els and abs(el-els[-1])<.15: continue
        o=np.argsort(A); A=A[o]; Z=Z[o]
        ia=np.searchsorted(A,az)%len(A); ir=((r/np.cos(np.radians(el))-h.first_gate)/h.gate_width).astype(int)
        v=np.where((ir>=0)&(ir<ng),Z[ia,np.clip(ir,0,ng-1)],np.nan); els.append(el); sw.append(v)
    e=np.argsort(els); els=np.array(els)[e]; sw=np.array(sw)[e]
    H=np.array([r*np.tan(np.radians(x))+r**2/(2*8494) for x in els])
    out=np.zeros((nz,n,n),np.float32); S=np.nan_to_num(np.maximum(sw,-5),nan=-5)
    for k in range(nz):
        z=(k+.5)*dz
        up=(H<z).sum(0); lo=np.clip(up-1,0,len(els)-1); hi=np.clip(up,0,len(els)-1)
        I,J=np.indices(r.shape); a0=S[lo,I,J]; a1=S[hi,I,J]; h0=H[lo,I,J]; h1=H[hi,I,J]
        w=np.where(h1>h0,(z-h0)/np.maximum(h1-h0,.01),0); v=a0*(1-np.clip(w,0,1))+a1*np.clip(w,0,1)
        v=np.where(up>=len(els),np.where(z-H[-1]<1.2,v-(z-H[-1])*20,-5),v); out[k]=v
    return f,out,round(float(els.max()),1)
if __name__=="__main__":
    pre,sla,slo,la,lo,half,n,nz,dz,t0,t1,outf=sys.argv[1:]; fs=[f for f in sorted(glob.glob(f"v/{pre}*")) if t0<=re.search(r"_(\d{4})\d\d",f)[1]<=t1]
    def mid(f):
        m=re.search(r"_(\d\d)(\d\d)(\d\d)",f); t=int(m[1])*60+int(m[2])+int(m[3])/60
        x=np.interp(t,[1307,1355,1382],[4,3.5,4]); y=np.interp(t,[1307,1355,1382],[-28,-5.6,-1]); return float(la)+y/110.95,float(lo)+x/(111.32*np.cos(np.radians(float(la))))
    P=[(f,float(sla),float(slo),*mid(f),float(half),int(n),int(nz),float(dz)) for f in fs]
    with ProcessPoolExecutor(3) as ex: R=list(ex.map(vol,P))
    R=[r for r in R if r[1] is not None]; C=np.array([r[1] for r in R]); T=[re.search(r"_(\d{6})",r[0])[1] for r in R]
    np.savez_compressed(outf,c=C,t=np.array(T),mid=np.array([mid(f) for f in fs])); 
    for t,c,r in zip(T,C,R):
        col=c.max(0); top=[(k+.5)*float(dz) for k in range(int(nz)) if (c[k]>18).sum()>3]; y,x=np.unravel_index(col.argmax(),col.shape); print(t,"max",round(float(col.max())),"at",x,y,"top",max(top or [0]),"cells>40",int((col>40).sum()),r[2])
