import numpy as np, cv2, json, sys, os
from scipy.ndimage import distance_transform_edt as edt
F=np.float32
def hsh(a,k=0): 
    x=np.sin(a*127.1+k*311.7+11.3)*43758.5453; return (x-np.floor(x)).astype(F)
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter1d as gf1
def dens(p,k):
    n=len(p); t=np.linspace(0,n-1,(n-1)*k+1); i=np.arange(n)
    return np.c_[np.interp(t,i,p[:,0]),np.interp(t,i,p[:,1])]
def kd(polys,a):
    """nearest point on polylines for each covered pixel: distance, arc length, direction to it"""
    P=[];Sg=[];off=0
    for p in polys:
        d=np.r_[0,np.cumsum(np.hypot(*np.diff(p,axis=0).T))]; P.append(p); Sg.append(d+off); off+=d[-1]+97.3
    P=np.concatenate(P); Sg=np.concatenate(Sg)
    ys,xs=np.where(a>0.01); q=np.c_[xs,ys].astype(np.float64)
    d,i=cKDTree(P).query(q,workers=4)
    o=[np.zeros(a.shape,F) for _ in range(4)]; g=(q-P[i])/np.maximum(d,1e-3)[:,None]
    o[0][ys,xs]=d; o[1][ys,xs]=Sg[i]; o[2][ys,xs]=g[:,0]; o[3][ys,xs]=g[:,1]
    return o
def blur(a,s): return cv2.GaussianBlur(a,(0,0),s)
def bparam(m):
    M=np.pad((m>0.5).astype(np.uint8),1)
    cs,_=cv2.findContours(M,cv2.RETR_CCOMP,cv2.CHAIN_APPROX_NONE); P=[]
    for c in cs:
        p=c[:,0,:].astype(np.float64)-1
        if len(p)<6: continue
        g=min(2.2,len(p)/12); p=np.c_[gf1(p[:,0],g,mode='wrap'),gf1(p[:,1],g,mode='wrap')]; P.append(dens(np.r_[p,p[:1]],4))
    if not P: P=[np.array([[0,0],[1,1.]])]
    return kd(P,m)
def norm(h,k=1.0):
    gx=cv2.Sobel(h,cv2.CV_32F,1,0,ksize=3)/8*k; gy=cv2.Sobel(h,cv2.CV_32F,0,1,ksize=3)/8*k
    n=1/np.sqrt(gx*gx+gy*gy+1); return -gx*n,-gy*n,n
def env(rx,ry,rz):
    """studio light tent for metal: returns brightness"""
    e=0.30+0.55*np.clip(-ry*0.9+0.25,0,1)
    e+=1.7*np.exp(-((ry+0.62)/0.16)**2)*np.clip(1.15-np.abs(rx+0.15),0,1)
    e+=0.95*np.exp(-((rx+0.72)/0.12)**2)
    e+=0.45*np.exp(-((rx-0.8)/0.10)**2)
    e+=0.35*np.exp(-((ry-0.55)/0.10)**2)
    e*=1-0.55*np.exp(-((ry+0.12)/0.13)**2)
    return e.astype(F)
def envc(rx,ry,rz,X,Y):
    """chrome: hard horizon, bright sky, coloured ground bounce (RGB in BGR order)"""
    k=ry+0.10*np.sin(rx*5+X*2.0)+0.05*np.sin(rx*13+Y*5)
    sky=np.clip(0.55-0.75*k,0,1.4)[...,None]*np.array([1.0,0.96,0.93],F)
    gnd=(0.10+0.62*np.clip(k,0,1)**1.3)[...,None]*np.array([0.98,0.62,0.78],F)
    h=1/(1+np.exp(-(k-0.02)/0.035)); e=sky*(1-h)[...,None]+gnd*h[...,None]
    e=e-(np.exp(-((k-0.05)/0.05)**2)*0.35)[...,None]
    s=1.9*np.exp(-((ry+0.70)/0.10)**2)*np.exp(-((rx+0.25)/0.45)**2)+1.3*np.exp(-((rx+0.80)/0.07)**2)+0.7*np.exp(-((rx-0.84)/0.06)**2)
    return np.clip(e,0.02,3)+s[...,None].astype(F)
L=np.array([-0.42,-0.62,0.66],F); L/=np.linalg.norm(L)
Hv=(L+np.array([0,0,1],F)); Hv/=np.linalg.norm(Hv)
def render(name,out=1000):
    D='layers/'+name; meta=json.load(open(D+'/meta.json')); C=A0=H=None
    for i,m in enumerate(meta):
        im=cv2.imread(f'{D}/{i:02d}.png',cv2.IMREAD_UNCHANGED).astype(F)/255
        N=im.shape[0]; S=N/1000
        if C is None:
            C=np.zeros((N,N,3),F); A0=np.zeros((N,N),F); H=np.zeros((N,N),F); GL=np.zeros((N,N,3),F)
        a=im[...,3]; ys,xs=np.where(a>0.02)
        if len(ys)==0: continue
        pad=int((26 if m['t']!='glow' else 3.2*m.get('blur',10))*S); y0,y1,x0,x1=max(0,ys.min()-pad),min(N,ys.max()+pad),max(0,xs.min()-pad),min(N,xs.max()+pad)
        sl=np.s_[y0:y1,x0:x1]; a=a[sl].copy(); rgb=im[sl][...,:3]
        rgb=np.where(a[...,None]>0.02,rgb,0)
        t=m['t']; w=m.get('w',5)*S; hh=m.get('h',5)*S; me=m.get('metal',0); sh=m.get('sheen',1.0)
        Y,X=np.mgrid[y0:y1,x0:x1].astype(F)
        if t=='glow':
            k=blur(a,m.get('blur',10)*S); GL[sl]+=blur(rgb*a[...,None],m.get('blur',10)*S)*m.get('amp',1); continue
        if t=='plain':
            C[sl]=C[sl]*(1-a[...,None])+rgb*rgb*a[...,None]*m.get('amp',1); A0[sl]=np.maximum(A0[sl],a); continue
        # drop shadow on what is below
        so=int((m.get('shadow',hh/S*0.8))*S)
        if so>0:
            shd=blur(np.roll(np.roll(a,so,0),int(so*.6),1),max(1,so*.75))*0.72
            C[sl]*=(1-shd*(A0[sl])*(1-a*0.0))[...,None]
        if t in('satin','cord','merrow'):
            sl_=m.get('slant',0.0)
            if t=='satin': d,s,gx,gy=bparam(a)
            else:
                P=[dens(np.array(p)*S-[x0,y0],8) for p in m['pts']]; dc,s,gx,gy=kd(P,a)
                R=max(1.0,float(np.percentile(dc[a>0.5],99.5))); d=dc
            if t=='satin':
                q=(s+sl_*d)/w; tx,ty=gx+(-gy)*-sl_*0.0,gy
                prof=1-np.exp(-d/(m.get('puff',9)*S))
            else:
                x_=np.clip(d/R,0,1); prof=np.sqrt(np.clip(1-x_**2,0,1)); sl_=m.get('slant',0.9 if t=='cord' else 0.35)
                # which side of the line: cross product with the local direction of travel
                sgx,sgy=cv2.Sobel(s,cv2.CV_32F,1,0),cv2.Sobel(s,cv2.CV_32F,0,1); side=np.sign(sgx*gy-sgy*gx); side[side==0]=1
                side=np.sign(cv2.medianBlur((side+1).astype(np.uint8),5).astype(F)-1); 
                q=(s+sl_*side*d)/w; tx,ty=gx*side,gy*side
                ax,ay=-ty,tx; tx,ty=tx-ax*sl_,ty-ay*sl_; nn=np.hypot(tx,ty)+1e-3; tx=(tx/nn).astype(F); ty=(ty/nn).astype(F)
            idx=np.floor(q); fr=q-idx; z=np.sqrt(np.clip(1-(2*fr-1)**2,0,1))
            jit=hsh(idx,i); stc=idx
            h=prof*hh+z*w*0.42*(0.35+0.65*prof)
            sx=xs; 
        elif t in('fill','twill','photo'):
            th=np.deg2rad(m.get('a',0)); 
            if t=='photo' and m.get('flow'):
                g=cv2.cvtColor(rgb,cv2.COLOR_BGR2GRAY); g=blur(g,3*S)
                jx=cv2.Sobel(g,cv2.CV_32F,1,0); jy=cv2.Sobel(g,cv2.CV_32F,0,1); r=m['flow']*S
                xx,yy,xy=blur(jx*jx,r),blur(jy*jy,r),blur(jx*jy,r)
                ang=0.5*np.arctan2(2*xy,xx-yy)+np.pi/2
                ang=np.round(ang/(np.pi/10))*(np.pi/10)
                ct,st=np.cos(ang),np.sin(ang)
            else: ct,st=np.cos(th),np.sin(th)
            wob=(blur(np.random.default_rng(i).standard_normal(a.shape).astype(F),9*S)*22*S if t=='photo' else 0)
            u=X*ct+Y*st; v=-X*st+Y*ct+wob*0.35
            q=v/w; idx=np.floor(q); fr=q-idx; ln=m.get('len',26)*S
            ph=hsh(idx,3)*ln if t!='twill' else idx*ln*0.34
            sidx=np.floor((u+ph)/ln); fu=(u+ph)/ln-sidx
            z=np.sqrt(np.clip(1-(2*fr-1)**2,0,1)); dip=np.clip(np.minimum(fu,1-fu)*ln/(w*0.9),0,1)
            jit=hsh(idx*13.7+sidx,i); d=edt(a>0.5).astype(F); prof=1-np.exp(-d/(5*S))
            h=prof*hh+z*w*0.42*(0.45+0.55*dip); tx,ty=np.broadcast_to(ct,a.shape).astype(F),np.broadcast_to(st,a.shape).astype(F)
            if t=='photo': # one colour per stitch
                cu=(sidx+0.5)*ln-ph; cv_=(idx+0.5)*w-wob*0.35 if not np.isscalar(wob) else (idx+0.5)*w
                px=(cu*ct-cv_*st)-x0; py=(cu*st+cv_*ct)-y0
                q8=cv2.remap(rgb,px.astype(F),py.astype(F),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
                am=cv2.remap(a,px.astype(F),py.astype(F),cv2.INTER_LINEAR)
                rgb=np.where(am[...,None]>0.9,q8*0.86+rgb*0.14,rgb)
        elif t in('metal','gem','enamel','holo'):
            d=edt(a>0.5).astype(F); bv=m.get('bevel',7)*S
            x_=np.clip(d/bv,0,1); prof=np.sqrt(np.clip(1-(1-x_)**2,0,1)) if m.get('round',1) else x_
            h=prof*hh; h=blur(h,0.8*S)
            if m.get('tex'): h=h+m['tex']
        h=np.asarray(h,F); hs=blur(h,0.6*S)
        nx,ny,nz=norm(hs*m.get('nk',1.0),1.6)
        if t in('metal','enamel','gem','holo'):
            nx,ny,nz=norm(h*m.get('nk',1.0),1.4)
            rx,ry,rz=2*nz*nx,2*nz*ny,2*nz*nz-1
            if t=='metal' and m.get('brush'):
                rn=np.random.default_rng(5).standard_normal(a.shape).astype(F); rn=cv2.blur(rn,(int(90*S)|1,1))*6*m['brush']; ry=ry+rn; 
            e=env(rx+(X/N-.5)*0.5,ry+(Y/N-.5)*0.5,rz)
            if t=='holo':
                g=m.get('cell',15)*S; gx_=np.floor(X/g+np.floor(Y/g)*0.5); gy_=np.floor(Y/g); fx=X/g+gy_*0.5-gx_; fy=Y/g-gy_; tri=(fx+fy>1).astype(F)
                hc=hsh(gx_*3.1+gy_*17.7+tri*5.3,2); ph=(X/N*2.6+Y/N*1.7+hc*0.34+nx*0.5+ny*0.4)*6.283
                rb=np.stack([0.5+0.5*np.sin(ph+4.2),0.5+0.5*np.sin(ph+2.1),0.5+0.5*np.sin(ph)],-1).astype(F); rb=0.12+0.95*rb**1.5
                c=rb*(0.55+0.75*hc)[...,None]*(0.55+0.6*np.clip(e,0,1.4))[...,None]+(np.clip(e-0.9,0,2)*0.55+(hc>0.965)*0.9)[...,None]
            elif t=='metal' and m.get('chrome'):
                ec=envc(rx,ry,rz,X/N,Y/N); base=rgb**1.4
                if m.get('heat'):
                    f=np.clip(blur(1-x_,3*S)*1.0+0.25*np.sin(X/N*9+Y/N*7),0,1)[...,None]; ph=f*5.2
                    tint=np.concatenate([0.62+0.45*np.sin(ph-0.4),0.58+0.34*np.sin(ph+1.3),0.72+0.42*np.sin(ph+2.7)],-1); base=base*(1-m['heat'])+base*tint*1.25*m['heat']
                c=base*ec*1.12
            elif t=='metal':
                base=rgb**1.5; 
                c=base*e[...,None]*1.55+np.clip(e-1.15,0,3)[...,None]*0.5*(0.5+0.5*rgb)
            else:
                dif=np.clip(nx*L[0]+ny*L[1]+nz*L[2],0,1); 
                c=rgb*rgb*(0.28+0.9*dif)[...,None]+np.clip(e-0.55,0,2)[...,None]*0.32
                if t=='gem': c=c*1.5+rgb*rgb*np.clip(ny*1.5+0.2,0,1)[...,None]*1.4
        else:
            col=rgb*rgb  # to linear-ish
            vj=m.get('jit',0.16); col=col*(1+(jit-0.5)*2*vj)[...,None]
            if m.get('iris'):
                P=np.array(m['iris'],F)[:,::-1]/255; k=(hsh(stc,7)*0.6+0.4*(np.sin(stc*0.043)*.5+.5)); k=k*(len(P)-1); k0=np.floor(k).astype(int); k0=np.clip(k0,0,len(P)-2); fk=(k-k0)[...,None]
                col=(P[k0]*(1-fk)+P[k0+1]*fk)**2*(1+(jit-0.5)*0.5)[...,None]
            dif=np.clip(nx*L[0]+ny*L[1]+nz*L[2],0,1)
            # thread sheen (Kajiya-Kay) with bulge along the thread
            gu=(cv2.Sobel(blur(h,2.2*S),cv2.CV_32F,1,0)*tx+cv2.Sobel(blur(h,2.2*S),cv2.CV_32F,0,1)*ty)/8*1.9
            n_=1/np.sqrt(1+gu*gu); TH=(tx*Hv[0]+ty*Hv[1]+gu*Hv[2])*n_
            sp=np.sqrt(np.clip(1-TH*TH,0,1)); s1=sp**26; s2=sp**120
            zz=(z**1.5)
            lum=(0.20+0.95*dif)*(0.42+0.58*z)
            c=col*lum[...,None]*1.25
            tint=(0.35+0.65*(col/(col.max(-1,keepdims=True)+1e-3)))
            c=c+tint*((0.16+0.55*me)*s1*zz*sh*(col.max(-1)**0.5)+(0.10+0.85*me)*s2*zz*sh*(0.35+jit))[...,None]
        aa=np.clip(a,0,1)
        if t in('merrow','satin','cord'): # let thread ends break the edge slightly
            aa=np.clip(a*1.4-0.2,0,1)
        ao=1-0.35*np.exp(-edt(a>0.5).astype(F)/(2.0*S)) if t not in('photo',) else 1
        c=c*(ao[...,None] if not np.isscalar(ao) else 1)
        C[sl]=C[sl]*(1-aa[...,None])+c*aa[...,None]; A0[sl]=np.maximum(A0[sl],aa)
        H[sl]=np.where(aa>0.5,H[sl]*0.2+h,H[sl])
    C=C+GL
    br=np.clip(C-0.85,0,4); C=C+(blur(br,5*S)*0.55+blur(br,22*S)*0.4)*np.clip(A0*1.0,0,1)[...,None]
    C=C*1.06; C=np.where(C<0.72,C,0.72+0.28*(1-np.exp(-(C-0.72)/0.28)))
    out_=np.dstack([np.sqrt(np.clip(C,0,1)),A0])
    pm=out_.copy(); pm[...,:3]*=A0[...,None]; pm=cv2.resize(pm,(out,out),interpolation=cv2.INTER_AREA)
    al=pm[...,3:]; rg=np.where(al>1e-3,pm[...,:3]/np.maximum(al,1e-3),0)
    return np.dstack([rg,al])
if __name__=='__main__':
    for n in sys.argv[1:]:
        r=render(n); cv2.imwrite(f'out/{n}.png',(np.clip(r,0,1)*255).astype(np.uint8)); print(n)
