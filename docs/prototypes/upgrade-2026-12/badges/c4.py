import numpy as np, numba as nb, sys, cv2, os
from PIL import Image, ImageDraw, ImageFont
f=np.float32; rng=np.random.default_rng(3); NZ=rng.random((64,64,64)).astype(f)
J=dict(fastmath=True)
@nb.njit(**J)
def ns(x,y,z):
    ix=int(np.floor(x));iy=int(np.floor(y));iz=int(np.floor(z));u=x-ix;v=y-iy;w=z-iz
    u=u*u*(3-2*u);v=v*v*(3-2*v);w=w*w*(3-2*w);a=ix&63;b=iy&63;c=iz&63;A=(a+1)&63;B=(b+1)&63;C=(c+1)&63
    x0=(NZ[a,b,c]*(1-u)+NZ[A,b,c]*u)*(1-v)+(NZ[a,B,c]*(1-u)+NZ[A,B,c]*u)*v
    x1=(NZ[a,b,C]*(1-u)+NZ[A,b,C]*u)*(1-v)+(NZ[a,B,C]*(1-u)+NZ[A,B,C]*u)*v
    return x0*(1-w)+x1*w
@nb.njit(**J)
def fb(x,y,z,o):
    s=0.;a=.5
    for i in range(o): s+=a*ns(x,y,z);a*=.5;x=x*2.03+17.1;y=y*2.01+5.3;z=z*2.02+9.7
    return s
@nb.njit(**J)
def ss(a,b,x):
    t=(x-a)/(b-a); t=0. if t<0 else (1. if t>1 else t); return t*t*(3-2*t)
@nb.njit(**J)
def dens(x,y,z,k,o):
    if x*x+y*y+z*z>.93: return 0.
    if k==1: y,z=y*.80-(z)*.60+.02,y*.60+z*.80
    r=np.sqrt(x*x+z*z);an=np.arctan2(z,x)
    if k==0:
        q=ss(.62,.30,np.sqrt((x/.95)**2+((y-.30)/.42)**2+(z/.95)**2)); n=fb(x*4+3,y*4,z*4,o)
        d=max(0.,q*1.35+n*2.7-1.88)*9*ss(.02,.12,y)*ss(.02,.35,q)
        if y<.14: d+=ss(.55,.2,r)*max(0.,ns(x*42+y*9,y*2.2,z*42)-.60)*5.2*ss(-.52,-.2,y)
        return d
    if k==1:
        sp=an*2+5.2*np.log(r+.05); arm=.5+.5*np.cos(sp); n=fb(np.cos(sp*.5)*3+r*7,y*7,np.sin(sp*.5)*3+r*3,o)
        top=-.02+.13*np.exp(-((r-.19)/.13)**2)+.10*(n-.5)+.05*arm; bot=-.16
        body=ss(bot-.03,bot+.05,y)*ss(top+.06,top-.05,y)
        c=arm*1.0+n*2.3-1.52+ss(.34,.10,r)*.8-ss(.62,.90,r)*1.6
        return max(0.,c)*body*17*ss(.070,.115,r)
    if k==2:
        R=.30+.62*ss(.16,.50,y)+.10*ss(.0,-.25,-y)*0; ro=an+y*7; n=fb(np.cos(ro)*2.6+3,y*5.5,np.sin(ro)*2.6+r*3,o); 
        d=(ss(R+.12,R-.16,r)*1.35+n*2.5-1.88)*ss(-.16,-.02,y)*ss(.74,.60,y)
        st=.75+.35*np.sin(y*46+n*8)*ss(.42,.15,y)
        g=max(0.,d)*13*st
        if y<.0: g+=ss(.34,.1,np.sqrt((x-.18)**2+z*z))*max(0.,ns(x*40+y*12,y*2,z*40)-.58)*4*ss(-.52,-.3,y)
        return g
    # tornado
    cx=.05*np.sin(y*5.);cz=.03*np.cos(y*4.);X=x-cx;Z=z-cz;r2=np.sqrt(X*X+Z*Z);a2=np.arctan2(Z,X)
    t=(y+.50)/.75; t=0. if t<0 else (1. if t>1 else t); R=.040+.30*t**2.6
    ro=a2*1.+t*9.; n=fb(np.cos(ro)*2.2+5,y*4.2+a2*.35,np.sin(ro)*2.2+r2*4,o)
    d=max(0.,ss(R*1.22+.014,R*.76,r2)*1.3+n*1.3-.92)*34*ss(.40,.24,y)
    ro=an+r*3.4; n2=fb(np.cos(ro)*r*5+4,y*6,np.sin(ro)*r*5+7,o); dk_=ss(.12,.22,y); d+=dk_*max(0.,ss(.16+.16*ss(.25,.7,r),.34+.10*ss(.25,.7,r),y)*1.35+n2*2.6-1.92)*10*ss(.80,.66,y)
    db=np.sqrt((x/.30)**2+((y+.47)/.115)**2+(z/.30)**2); d+=ss(1.15,.8,db)*max(0.,ss(1.05,.3,db)*1.2+fb(x*11,y*11-a2,z*11,o)*2.4-1.75)*12
    return d
@nb.njit(**J)
def env(x,y,z):
    s=.10+.34*max(0.,y*.9+.25)+1.9*np.exp(-((y-.66)/.13)**2)*max(0.,1.15-abs(x+.2))+1.3*np.exp(-((x+.78)/.09)**2)+.7*np.exp(-((x-.84)/.07)**2)+.22*np.exp(-((y+.5)/.12)**2)
    return s*(1-.6*np.exp(-((y-.06)/.10)**2))
@nb.njit(**J)
def cyl(r,y,R,h,q):
    a=r-R+q;b=abs(y)-h+q; m=max(a,b); return min(m,0.)+np.sqrt(max(a,0.)**2+max(b,0.)**2)-q
@nb.njit(**J)
def metal(x,y,z,k):
    """distance, material (0 metal, 1 dark enamel, 2 gem)"""
    r=np.sqrt(x*x+z*z);an=np.arctan2(z,x);m=0
    d=cyl(r,y+1.44,.86 if k else .74,.155,.035); 
    e=cyl(r,y+1.235,.70 if k else .58,.055,.03); d=min(d,e)
    if k>=1: d=min(d,cyl(r,y+1.13,.50,.07,.04))
    if k>=2: 
        q=np.sqrt((r-.885)**2+(y+1.30)**2)-.022; d=min(d,q); q=np.sqrt((r-.885)**2+(y+1.58)**2)-.03; d=min(d,q)
    d=min(d,np.sqrt((r-.44)**2+(y+.955)**2)-.065)
    if k==0: # iron cap and band
        d=min(d,cyl(r,y-1.0,.30,.075,.03)); d=min(d,np.sqrt((r-.30)**2+(y-.955)**2)-.03); d=min(d,np.sqrt(r*r+(y-1.13)**2)-.075)
    n=0 if k==0 else (3 if k==1 else (4 if k==2 else 6))
    if n:
        s=2*np.pi/n;a=(an+np.pi/2)%s-s*.5; X=r*np.cos(a);Z=r*np.sin(a)  # claws hug the glass
        ph=np.arctan2(y,X);lo=-1.35;hi=-.35 if k==1 else (-.12 if k==2 else -.28); pc=min(max(ph,lo),hi);w=.062*(1-.80*(pc-lo)/(hi-lo))+.010
        R=1.035; qx=R*np.cos(pc);qy=R*np.sin(pc); c=np.sqrt((X-qx)**2+(y-qy)**2+(Z*.8)**2)-w; d=min(d,c)
    if k>=2: # tilted ring
        c_,s_=.93,.367; y2=(y+.02)*c_-z*s_;z2=z*c_+(y+.02)*s_; r2=np.sqrt(z2*z2+x*x); q=max(abs(r2-1.15)-.030,abs(y2)-.010)-.008; d=min(d,q)
    if k==3:
        r2=np.sqrt(x*x+y*y); q=max(abs(r2-1.11)-.026,abs(z)-.020)-.010; d=min(d,q)
        s=2*np.pi/24;a=(np.arctan2(y,x)+s*.5)%s-s*.5; q=np.sqrt((r2*np.cos(a)-1.145)**2+(r2*np.sin(a))**2+z*z)-.022; d=min(d,q)
        d=min(d,np.sqrt((r-.20)**2+(y-1.02)**2)-.042); s=2*np.pi/7;a=(an+np.pi/2+s*.5)%s-s*.5;X=r*np.cos(a);Z=r*np.sin(a); u=min(max((y-1.02)/.22,0.),1.); px=.20+.07*u; c=np.sqrt((X-px)**2+(Z*1.0)**2+(y-1.02-.22*u)**2)-(.045*(1-u)+.008); d=min(d,c)
        g=np.sqrt((X-.275)**2+Z*Z+(y-1.27)**2)-.026
        if g<d: d=g;m=2
        g=np.sqrt(r*r+(y-1.15)**2)-.10
        if g<d: d=g;m=2
    if k>=2:
        s=2*np.pi/12;a=(an+np.pi/2+s*.5)%s-s*.5;X=r*np.cos(a);Z=r*np.sin(a); g=np.sqrt((X-.71)**2+Z*Z+(y+1.235)**2)-.034
        if g<d: d=g;m=2
    return d,m
@nb.njit(parallel=True,**J)
def go(N,k,mc,gc,sky0,sky1,cl,fl,seg,flp,tex,gt):
    out=np.zeros((N,N,4),f)
    for j in nb.prange(N):
        for i in range(N):
            ux=(i+.5)/N*2-1;uy=1-(j+.5)/N*2
            ox,oy,oz=0.,1.15,-7.1;dx=ux*1.66;dy=uy*1.66-.29-oy;dz=7.1;l=np.sqrt(dx*dx+dy*dy+dz*dz);dx/=l;dy/=l;dz/=l
            # glass
            b=ox*dx+oy*dy+oz*dz;c=ox*ox+oy*oy+oz*oz-.985**2;D=b*b-c;tg=1e9
            if D>0: tg=-b-np.sqrt(D)
            t=5.3;hit=False;m=0
            for s in range(110):
                d,m=metal(ox+dx*t,oy+dy*t,oz+dz*t,k)
                if d<.0009: hit=True;break
                t+=d*.85
                if t>9.6: break
            R=G=B=A=0.; T=1.
            if D>0 and (not hit or tg<t):
                x=ox+dx*tg;y=oy+dy*tg;z=oz+dz*tg;nx,ny,nz=x/.985,y/.985,z/.985;ci=-(nx*dx+ny*dy+nz*dz);fr=.05+.95*(1-ci)**4.2
                e=1/1.16;h=np.sqrt(max(0.,1-e*e*(1-ci*ci)));rx=e*dx+(e*ci-h)*nx;ry=e*dy+(e*ci-h)*ny;rz=e*dz+(e*ci-h)*nz
                tb=-2*(x*rx+y*ry+z*rz);tm=tb;gh=False
                yg=-.50
                if y<yg:
                    lay=ns(y*26+fb(x*3,y*3,z*3,3)*3,1.,2.);so=.35+.65*max(0.,-.46*nx+.3*ny-.62*nz)
                    if k<2:
                        q=(yg-y)/.48;cr,cg,cb=.02+.02*lay,.17*(1-q*.8)+.02*lay,.24*(1-q*.7)+.03
                    else: cr,cg,cb=.10+.12*lay,.065+.07*lay,.045+.04*lay
                    R=cr*so*gt[0]*1.5;G=cg*so*gt[1]*1.5;B=cb*so*gt[2]*1.5;T=0.;tm=0.
                elif ry<0:
                    q=(yg-y)/ry
                    if 0<q<tb: tm=q;gh=True
                st=max(tm,1e-4)/96;tt=st*ns(ux*900,uy*900,3.3)
                # bolt glow along the ray
                for s in range(96):
                    px=x+rx*tt;py=y+ry*tt;pz=z+rz*tt;de=dens(px,py,pz,k,5) if T>0. else 0.
                    if de>.004:
                        # short march towards the key light, plus lightning inside
                        sh=0.
                        for q in range(4): w=.05+q*.075;sh+=dens(px-.46*w,py+.66*w,pz-.60*w,k,3)*.075
                        rl=(de-dens(px-.46*.075,py+.66*.075,pz-.60*.075,k,5))/(de+.6);rl=min(max(rl,-1.),1.);li=(np.exp(-sh*2.0)*.95+np.exp(-sh*.5)*.12)*(.50+1.05*max(0.,rl)-.22*max(0.,-rl));pw=1-np.exp(-sh*2.6-.45)
                        fx=px-flp[0];fy=py-flp[1];fz=pz-flp[2];ff=fl[3]/(.020+fx*fx+fy*fy+fz*fz)
                        am=.10+.16*(py+.6); al=1-np.exp(-de*st*9)
                        R+=T*al*cl[0]*(am*sky0[0]*1.6+li*pw*1.30*gt[0]+ff*fl[0]);G+=T*al*cl[1]*(am*sky0[1]*1.6+li*pw*1.30*gt[1]+ff*fl[1]);B+=T*al*cl[2]*(am*sky0[2]*1.6+li*pw*1.30*gt[2]+ff*fl[2]);T*=1-al
                        if T<.01: break
                    for q in range(seg.shape[0]):
                        ax,ay,az,bx,by,bz,sw=seg[q]; ex=bx-ax;ey=by-ay;ez=bz-az;u=((px-ax)*ex+(py-ay)*ey+(pz-az)*ez)/(ex*ex+ey*ey+ez*ez);u=min(max(u,0.),1.)
                        d2=(px-ax-ex*u)**2+(py-ay-ey*u)**2+(pz-az-ez*u)**2
                        if d2<.05: g=sw*st*(.0009/(d2+.00005)+.020*np.exp(-d2/.006));R+=T*g*fl[0]*1.2;G+=T*g*fl[1]*1.2;B+=T*g*fl[2]*1.2
                    tt+=st
                    if tt>tm or T<=0.: break
                if gh and T>.01:
                    px=x+rx*tm;pz=z+rz*tm;n=fb(px*9,1.,pz*9,5);rr=np.sqrt(px*px+pz*pz)
                    if k==1 or k==0: wv=.35+.9*fb(px*22,pz*60,2.,3);cr,cg,cb=.02*wv,.16*wv,.22*wv
                    else:
                        fur=.55+.9*ns(px*70,2.,pz*150);n2=fb(px*3+5,2.,pz*3,3);cr,cg,cb=(.10+.34*max(0.,n2-.3))*fur,(.13+.20*max(0.,n2-.3))*fur,.045*fur
                        rd=abs(px-.30-.35*(pz+.2)); 
                        if rd<.045: cr,cg,cb=.07,.07,.085
                        if rd<.004 and np.sin(pz*70)>0: cr,cg,cb=.8,.6,.15
                    sh=0.
                    for q in range(5): w=.06+q*.11;sh+=dens(px-.4*w,-.5+.75*w,pz-.5*w,k,3)*.11
                    fx=px-flp[0];fz=pz-flp[2];ff=fl[3]*.5/(.10+fx*fx+fz*fz+.3);li=np.exp(-sh*1.1)*1.5+.25
                    R+=T*(cr*(li*gt[0]+ff*fl[0]*2));G+=T*(cg*(li*gt[1]+ff*fl[1]*2));B+=T*(cb*(li*gt[2]+ff*fl[2]*2));T=0.
                if T>.01:
                    q=min(max((y+ry*tm+.5)/1.3,0.),1.);v=q**.55;hz=(1-v)**1.6*.85; R+=T*(sky1[0]*hz+sky0[0]*v*.22);G+=T*(sky1[1]*hz+sky0[1]*v*.22);B+=T*(sky1[2]*hz+sky0[2]*v*.22)
                # glass: rim darkening, reflections, caustic at the bottom
                dk=1-.55*(1-ci)**3.5;R*=dk;G*=dk;B*=dk
                w=2*ci;qx,qy,qz=dx+w*nx,dy+w*ny,dz+w*nz;ev=env(qx,qy,qz)*fr*1.35
                sp=max(0.,-.46*nx*-1*-1+.0);hx,hy,hz=-.42,.66,-.62;hl=max(0.,nx*hx+ny*hy+nz*hz)
                win=ss(.965,.975,hl)*.75*(1. if abs(nx+.42)>.012 and abs(ny-.66)>.012 else .2);ca=ss(.90,1.,max(0.,nx*.40-ny*.72-nz*.55))*.35
                R+=ev*(.8+.2*gc[0])+win+ca*gt[0]+(1-ci)**5*.55*gc[0];G+=ev*(.8+.2*gc[1])+win+ca*gt[1]+(1-ci)**5*.55*gc[1];B+=ev*(.8+.2*gc[2])+win+ca*gt[2]+(1-ci)**5*.55*gc[2];A=1.
            elif hit:
                x=ox+dx*t;y=oy+dy*t;z=oz+dz*t;e=.0012
                nx=metal(x+e,y,z,k)[0]-metal(x-e,y,z,k)[0];ny=metal(x,y+e,z,k)[0]-metal(x,y-e,z,k)[0];nz=metal(x,y,z+e,k)[0]-metal(x,y,z-e,k)[0]
                rr=np.sqrt(x*x+z*z);tx=0.
                if m==0 and abs(y+1.44)<.135 and rr>.55 and z<0:
                    a=np.arctan2(x,-z);u=(a/1.9+.5)*tex.shape[1];v=(.135-(y+1.44))/.27*tex.shape[0]
                    if 1<u<tex.shape[1]-2 and 1<v<tex.shape[0]-2:
                        iu=int(u);iv=int(v);tx=tex[iv,iu];nx+=(tex[iv,iu+1]-tex[iv,iu-1])*.0016;ny-=(tex[iv+1,iu]-tex[iv-1,iu])*.0016
                l=np.sqrt(nx*nx+ny*ny+nz*nz)+1e-9;nx/=l;ny/=l;nz/=l;w=-2*(nx*dx+ny*dy+nz*dz);qx,qy,qz=dx+w*nx,dy+w*ny,dz+w*nz
                ev=env(qx+.03*(ns(x*60,y*60,z*60)-.5),qy,qz);ao=1.
                for q in range(1,4): dd=metal(x+nx*.05*q,y+ny*.05*q,z+nz*.05*q,k)[0];ao-=max(0.,(.05*q-dd))*1.7/q
                ao=max(.2,ao); 
                if m==2: R=.10*gc[0]+ev*gc[0]*1.5+max(0.,ev-.9)*.8;G=.10*gc[1]+ev*gc[1]*1.5+max(0.,ev-.9)*.8;B=.10*gc[2]+ev*gc[2]*1.5+max(0.,ev-.9)*.8
                else:
                    en=1.-.80*ss(.10,.03,abs(0.))*0; R=mc[0]*(ev*1.25+.05);G=mc[1]*(ev*1.25+.05);B=mc[2]*(ev*1.25+.05)
                    if tx>0.: R=R*(1-tx*.0)+tx*mc[0]*.55;G=G+tx*mc[1]*.55;B=B+tx*mc[2]*.55
                    elif abs(y+1.44)<.128 and rr>.55: R=R*.20+.05*gc[0];G=G*.20+.05*gc[1];B=B*.20+.05*gc[2]
                # light spilling from the storm
                sp=max(0.,-(nx*x+ny*y+nz*z))/(rr*rr+y*y+.2); R=R*ao+sp*fl[0]*.22;G=G*ao+sp*fl[1]*.22;B=B*ao+sp*fl[2]*.22;A=1.
            out[j,i,0]=R;out[j,i,1]=G;out[j,i,2]=B;out[j,i,3]=A
    return out
def bolt(p,q,seed,w=1.,dep=2):
    r=np.random.default_rng(seed);S=[]
    def seg(a,b,w,d):
        P=[np.array(a,float),np.array(b,float)]
        for _ in range(4):
            Q=[P[0]]
            for u,v in zip(P,P[1:]): Q+=[(u+v)/2+r.standard_normal(3)*np.linalg.norm(v-u)*.13*np.array([1,.6,.6]),v]
            P=Q
        S.extend([(*u,*v,w) for u,v in zip(P,P[1:])])
        if d:
            for _ in range(2): i=r.integers(3,12);D=(np.array(b)-a)*.38;D[0]+=r.uniform(-.25,.25);seg(P[i],P[i]+D,w*.45,d-1)
    seg(p,q,w,dep);return np.array(S,dtype=np.float64)
def tex(a,b):
    W=Image.new('L',(1500,220),0);d=ImageDraw.Draw(W);F='/tmp/claude-0/s/167506468528/scratchpad/bad/'
    A=ImageFont.truetype(F+'slab.ttf',104);C=ImageFont.truetype(F+'black.ttf',50)
    w=d.textlength(a,A);d.text((750-w/2,-4),a,255,A);w=d.textlength(b,C)+18*len(b);x=750-w/2+9
    for ch in b: d.text((x,140),ch,235,C);x+=d.textlength(ch,C)+18
    return cv2.GaussianBlur(np.array(W),(0,0),1.6).astype(np.float64)/255
V=np.array
CF={'common':(0,V([.62,.66,.70]),V([.55,.75,.9]),V([.30,.42,.56]),V([.62,.72,.80]),V([.95,.98,1.]),V([.5,.7,1.,.0]),np.zeros((0,7)),V([0,0,0.]),('RAINY DAY','COMMON'),V([.95,1.,1.05])),
'rare':(1,V([.86,.92,1.]),V([.15,.75,1.]),V([.06,.22,.42]),V([.18,.62,.78]),V([1.,1.,1.]),V([.3,.8,1.,.004]),np.zeros((0,7)),V([0,-.12,0.]),('EYE OF THE STORM','RARE'),V([1.,1.,1.])),
'epic':(2,V([.80,.74,.98]),V([.62,.28,1.]),V([.14,.09,.34]),V([.46,.24,.62]),V([.74,.72,.92]),V([.66,.42,1.,.055]),bolt([.10,.05,-.25],[.22,-.50,-.35],8,1.),V([.06,.16,-.06]),('LIVE WIRE','EPIC'),V([.85,.88,1.1])),
'legendary':(3,V([1.,.74,.32]),V([1.,.12,.16]),V([.20,.16,.32]),V([1.05,.50,.16]),V([.74,.72,.78]),V([1.,.62,.26,.034]),bolt([.42,.22,.10],[.50,-.50,.05],21,.9),V([.40,.30,.05]),('STORM CHASER','LEGENDARY'),V([1.35,1.0,.68]))}
if __name__=='__main__':
    N=int(sys.argv[1])
    for n in sys.argv[2:]:
        k,mc,gc,s0,s1,cl,fl,sg,flp,tt,gt=CF[n];o=go(N,k,mc,gc,s0,s1,cl,fl,sg,flp,tex(*tt),gt)
        a=o[...,3:].copy();c=o[...,:3]; S=N/1000
        br=np.clip(c-.9,0,4);c=c+(cv2.GaussianBlur(br,(0,0),6*S)*.5+cv2.GaussianBlur(br,(0,0),26*S)*.45)*a
        c=c*.95;c=np.where(c<.6,c,.6+.4*(1-np.exp(-(c-.6)/.4)));c=np.clip(c,0,1)**(1/2.0);g=c.mean(-1,keepdims=True);c=np.clip(g+(c-g)*1.18,0,1)
        p=np.dstack([c*a,a]);p=cv2.resize(p.astype(f),(1000,1000),interpolation=cv2.INTER_AREA);al=p[...,3:];rg=np.where(al>1e-3,p[...,:3]/np.maximum(al,1e-3),0)
        cv2.imwrite(f'out/c4_{n}.png',(np.clip(np.dstack([rg[...,::-1],al]),0,1)*255).astype(np.uint8));print(n)
