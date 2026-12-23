import numpy as np, cv2
W,H=1200,900; F=np.float32; rng=np.random.default_rng(4)
Y,X=np.mgrid[0:H,0:W].astype(F); x=X/W; y=Y/H
def fbm(sx,sy,o=6,seed=0,warp=None):
    r=np.random.default_rng(seed); a=np.zeros((H,W),F); amp=1; t=0
    for k in range(o):
        n=r.standard_normal((max(3,int(sy*2**k)),max(3,int(sx*2**k)))).astype(F); n=cv2.resize(n,(W,H),interpolation=cv2.INTER_CUBIC)
        a+=n*amp; t+=amp; amp*=.55
    a=a/t; 
    if warp is not None: a=cv2.remap(a,X+warp[0],Y+warp[1],cv2.INTER_LINEAR,borderMode=cv2.BORDER_REFLECT)
    return a
def mix(a,b,t): t=np.clip(t,0,1)[...,None]; return np.array(a,F)*(1-t)+np.array(b,F)*t
def lay(c,col,t): return c*(1-np.clip(t,0,1)[...,None])+np.asarray(col,F)*np.clip(t,0,1)[...,None]
def ss(a,b,v): t=np.clip((v-a)/(b-a),0,1); return t*t*(3-2*t)
def save(n,c): cv2.imwrite(f'scn/{n}.png',(np.clip(c,0,1)[...,::-1]*255).astype(np.uint8))
def bolt(c,p0,p1,col,seed,w=5,depth=2):
    r=np.random.default_rng(seed); g=np.zeros((H,W),F)
    def seg(a,b,w,dep):
        P=[np.array(a,float),np.array(b,float)]
        for _ in range(6):
            Q=[P[0]]
            for u,v in zip(P,P[1:]): L=np.hypot(*(v-u)); m=(u+v)/2+r.standard_normal(2)*L*.13; Q+= [m,v]
            P=Q
        cv2.polylines(g,[np.array(P,np.int32)],False,1.0,max(1,int(w)),cv2.LINE_AA)
        if dep:
            for _ in range(5):
                i=r.integers(8,len(P)-8); d=np.array(b,float)-a; L=np.hypot(*d)*r.uniform(.2,.42); an=np.arctan2(d[1],d[0])+r.uniform(-.9,.9); seg(P[i],P[i]+L*np.array([np.cos(an),np.sin(an)]),w*.5,dep-1)
    seg(p0,p1,w,depth); 
    gl=cv2.GaussianBlur(g,(0,0),42)*3.2+cv2.GaussianBlur(g,(0,0),12)*1.8
    return c+gl[...,None]*np.array(col,F)+g[...,None]*1.4
# ---- chaser
hz=.60
c=mix([.10,.12,.18],[.62,.60,.55],ss(.1,hz,y)); c=lay(c,[.86,.74,.52],ss(.18,0,np.abs(y-hz))*.75)
w=(fbm(3,2,5,1)*90,fbm(3,2,5,2)*40); n=fbm(4,6,7,3,w); 
c=lay(c,mix([.05,.06,.10],[.42,.43,.50],.5+n*1.1),ss(.52,.18,y+n*.10))
# rotating wall cloud
cx=.36; rr=np.hypot((x-cx)/.34,(y-.20)/.15); an=np.arctan2((y-.20)/.15,(x-cx)/.34)
sw=np.sin(an*3+rr*9+n*5)*.5+.5; c=lay(c,mix([.06,.07,.11],[.50,.50,.56],sw*.8+n*.5),ss(1.25,.75,rr))
# funnel
ty=np.clip((y-.24)/(hz+.02-.24),0,1); fx=cx+.05*np.sin(ty*2.6)+.03*ty; fw=.19*(1-ty)**1.5+.042+.012*ty
u=(x-fx)/fw; fn=fbm(3,30,5,9); st=np.sin((u*3+ty*26)+fn*7)*.5+.5
sh=np.clip(.5-.55*u,0,1)*.6+.05; f=(sh*(.72+.5*st))[...,None]*np.array([.80,.82,.92],F)
m=ss(1.06,.86,np.abs(u)+fn*.10)*(y>.2)*(y<hz+.02); c=c*(1-m[...,None])+f*m[...,None]
# debris
dn=fbm(8,8,6,12); dr=np.hypot((x-fx)/.135,(y-(hz+.005))/.075); c=lay(c,mix([.20,.17,.15],[.62,.54,.44],.5+dn),ss(1.1,.4,dr+dn*.45))
# ground
g=ss(hz-.004,hz+.004,y+fbm(10,2,3,20)*.004); pz=np.clip((y-hz)/(1-hz),1e-3,1)
gr=fbm(60,18,4,21); c=lay(c,mix([.20,.26,.10],[.74,.62,.26],.5+gr*.9+(.4-pz)*.6),g); c=lay(c,[.10,.14,.08],g*ss(.10,0,pz)*.8)
# wet road
rc=.50-.10*np.sin(pz**.6*3.0)+.30*pz; rw=.012+.21*pz; ru=(x-rc)/rw; rm=ss(1.0,.95,np.abs(ru))*g
wet=mix([.12,.13,.18],[.50,.48,.60],ss(.5,1,1-np.abs(ru))*.5+fbm(4,40,4,30)*.5); c=c*(1-rm[...,None])+wet*rm[...,None]
c=lay(c,[.95,.80,.30],rm*ss(.05,.03,np.abs(ru))*(np.sin(1/(pz+.06)*9)>.0)); c=lay(c,[.9,.9,.9],rm*ss(.045,.02,np.abs(np.abs(ru)-.9)))
c=bolt(c,(760,60),(800,int(hz*H)),[.52,.30,1.0],5,6); c=lay(c,c+np.array([.35,.2,.7],F),rm*ss(.5,0,np.abs(x-.66)/.2)*.7)
ra=(fbm(150,6,2,33)>.95)&(y<.9); ra=cv2.warpAffine(ra.astype(F),np.float32([[1,-.35,150],[0,1,0]]),(W,H)); c=lay(c,[.8,.85,.95],ra*.35)
save('chaser',c)
# ---- hurricane from above
ex,ey=.5,.5; dx=(x-ex)*W/H; dy=(y-ey); r=np.hypot(dx,dy*1.12)+1e-4; a=np.arctan2(dy*1.12,dx)
sp=a+3.1*np.log(r+.03); 
def pol(s,k,seed): # noise in the spiral frame
    n=np.random.default_rng(seed).standard_normal((128,256)).astype(F); n=cv2.GaussianBlur(np.tile(n,(1,3)),(0,0),1.1)[:,256:512]; 
    U=((sp/(2*np.pi)*k)%1)*255; V=np.clip(np.log(r+.02)*s+90,0,127); return cv2.remap(n,U.astype(F),V.astype(F),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REFLECT)*2.6
sea=mix([.01,.10,.20],[.03,.36,.44],.45+fbm(6,5,6,40)*.7); c=sea
arms=.5+.5*np.cos(sp*2); arms=arms*.75+.25*(.5+.5*np.cos(sp*5)); tx=pol(9,1,1)*.22+pol(20,2,2)*.14+fbm(14,11,5,41)*.20
cov=ss(.30,.72,arms*ss(.72,.10,r)*1.25+tx+ss(.30,.06,r)*.9); lit=np.clip(.74+tx*1.0-.25*ss(.05,.5,r)+.18*np.cos(a+.9),0,1.15)
c=c*(1-cov[...,None])+(lit[...,None]*np.array([.93,.97,1.0],F))*cov[...,None]
eye=ss(.052,.040,r); wall=np.exp(-((r-.062)/.016)**2); c=c+wall[...,None]*.25*np.clip(np.cos(a-2.2),0,1)[...,None]; c=lay(c,[.0,.13,.24],eye*.96); c=lay(c,[.45,.85,.95],np.exp(-((r-.043)/.007)**2)*.55)
c=lay(c,[.10,.95,.95],ss(.0045,.002,np.abs(r-.34))*.0); save('eye',c)
# ---- first look: an eye whose iris is a radar scope
c=mix([.05,.09,.18],[.98,.62,.34],ss(.05,1.0,y)); cl=fbm(5,9,6,50); c=lay(c,[.35,.22,.36],ss(.05,.55,cl)*.6)
dx=(x-.5)*W/H; dy=y-.47; lid=.30*(1-(np.abs(dx)/.60)**2.0); e=ss(.012,-.004,np.abs(dy)-lid)
c=lay(c,mix([.72,.78,.85],[.96,.97,.98],ss(.3,-.2,dy)),e); r=np.hypot(dx,dy); a=np.arctan2(dy,dx)
ir=ss(.262,.256,r); sc=mix([.02,.10,.13],[.03,.22,.24],1-r/.26); en=fbm(16,12,5,60)+.9*np.exp(-(((a+.6+r*5)/.35)**2))*ss(.25,.1,r)
for th,col in((.35,[.10,.55,.30]),(.52,[.20,.80,.32]),(.72,[.96,.86,.22]),(.92,[.98,.50,.14]),(1.1,[.92,.12,.20])): sc=lay(sc,col,ss(th,th+.03,en))
for q in(.085,.17,.25): sc=lay(sc,[.55,.95,.90],ss(.004,.002,np.abs(r-q))*.8)
sc=lay(sc,[.55,.95,.9],ss(.003,.0015,np.minimum(np.abs(dx),np.abs(dy)))*.5); swp=((a+2.2)%(2*np.pi))/(2*np.pi); sc=sc+ (ss(.80,1.0,swp)*.42)[...,None]*np.array([.4,1,.85],F)
c=c*(1-(ir*e)[...,None])+sc*(ir*e)[...,None]; c=lay(c,[.02,.04,.07],ss(.052,.047,r)); c=lay(c,[1,1,1],ss(.030,.022,np.hypot(dx+.085,dy+.10)))
c=lay(c,[.05,.07,.13],ss(.020,.008,np.abs(np.abs(dy)-lid))*(np.abs(dx)<.60)); save('radar',c)
