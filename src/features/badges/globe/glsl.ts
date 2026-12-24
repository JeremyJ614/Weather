/**
 * The globe maker's shaders (upgrade 4.1, "Storm in Glass"). One picture is one ray per pixel:
 * the stand and the metalwork are distance fields, the glass bends the ray, and inside it the
 * storm is marched through as real volume, lit by the sun of the minute it was sealed. A scene
 * switches parts on with #defines, so a phone only compiles what its badge needs.
 */

/** Fills the 128³ noise block, slice by slice. The hash is integer math: every device draws the same storm. */
export const NOISE_FRAG = `#version 300 es
precision highp float;precision highp int;
uniform int uZ;out vec4 o;
uvec3 pcg(uvec3 v){v=v*1664525u+1013904223u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;v^=v>>16u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;return v;}
vec3 h3(ivec3 p,int n){p=((p%n)+n)%n;return vec3(pcg(uvec3(p)+uvec3(n*131)))/4294967295.;}
float vn(vec3 x,int n){x*=float(n);ivec3 i=ivec3(floor(x));vec3 f=fract(x);f=f*f*(3.-2.*f);float r=0.;
 for(int k=0;k<8;k++){ivec3 c=ivec3(k&1,(k>>1)&1,k>>2);vec3 w=mix(1.-f,f,vec3(c));r+=w.x*w.y*w.z*h3(i+c,n).x;}return r;}
float wo(vec3 x,int n){x*=float(n);ivec3 i=ivec3(floor(x));vec3 f=fract(x);float d=9.;
 for(int a=-1;a<2;a++)for(int b=-1;b<2;b++)for(int c=-1;c<2;c++){ivec3 q=ivec3(a,b,c);vec3 v=vec3(q)+h3(i+q,n)-f;d=min(d,dot(v,v));}return 1.-min(sqrt(d),1.);}
void main(){vec3 p=(vec3(gl_FragCoord.xy,float(uZ)+.5))/128.;
 o=vec4(h3(ivec3(gl_FragCoord.xy,uZ),128).x,wo(p,6)*.625+wo(p,12)*.25+wo(p,24)*.125,wo(p,16)*.6+wo(p,32)*.4,
 vn(p,8)*.5+vn(p,16)*.25+vn(p,32)*.125+vn(p,64)*.0625);}`;

export const VERT = `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}`;

const HEAD = `#version 300 es
precision highp float;precision highp int;precision highp sampler3D;
uniform sampler3D uNZ;uniform sampler2D uTex;uniform float uN;
uniform vec3 uS;                       // where in the noise this storm lives
uniform vec3 uMetal,uGem;
uniform vec3 uSky0,uSky1,uKey,uL,uCl;  // zenith, horizon, sunlight and where it comes from, cloud
uniform vec4 uSun;uniform vec3 uSunC,uSd; // disc on the sky: place, size; its glow; the way to it from the ground
uniform float uT,uTurn;                // seconds the storm has run; how far the globe is turned
uniform vec4 uMoon;                    // place, lit part (0 none), brightness
uniform vec3 uFl;uniform vec4 uFp;     // lightning's color; where it lights the cloud from, how strongly
uniform float uLean,uRain,uSnow,uDeck,uFog,uStars,uAur,uBow,uFrost,uAmb,uWave;
uniform vec4 uAn;                      // the anvil: place and size
uniform vec4 uRc;                      // rain shaft: x, z, radius, height of the cloud base
uniform vec3 uG0,uG1;                  // the ground's two colors
#if SEG>0
uniform vec4 uA[SEG],uB[SEG];
#endif
#if PN>0
uniform vec4 uP[PN];
#endif
#if FN>0
uniform vec4 uF[FN];
#endif
out vec4 o;
const float PI=3.14159265;
float sat(float x){return clamp(x,0.,1.);}
float ss(float a,float b,float x){float t=clamp((x-a)/(b-a),0.,1.);return t*t*(3.-2.*t);}
vec4 nz(vec3 p){return textureLod(uNZ,p,0.);}
float ns(vec3 p){vec3 i=floor(p),f=p-i;f=f*f*(3.-2.*f);return textureLod(uNZ,(i+f+.5)/128.,0.).r;}
float fb(vec3 p){return nz(p/8.).a;}
float hs(vec2 p){uvec2 q=uvec2(ivec2(floor(p))+ivec2(20000))*uvec2(1597334673u,3812015801u);uint n=(q.x^q.y)*1597334673u;n^=n>>15u;return float(n)/4294967295.;}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
float cyl(float r,float y,float R,float h,float q){float a=r-R+q,b=abs(y)-h+q;return min(max(a,b),0.)+length(max(vec2(a,b),0.))-q;}
float box(vec3 p,vec3 b,float r){vec3 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r;}
float cap(vec3 p,vec3 a,vec3 b,float r){vec3 q=p-a,d=b-a;return length(q-d*sat(dot(q,d)/dot(d,d)))-r;}
`;

/** The storm: how much cloud, rain or dust there is at a point inside the glass. */
const STORM = `
// an outline (1 at the heart, 0 at its edge, less outside) pushed out into billows
float puffy(vec3 p,float q,float k,bool fine){
 if(q<-.32)return 0.;vec3 m=vec3(uT*.0035,-uT*.0022,0.);
 float d=q+.31-(1.-nz(p*.80+uS+m).g)*.64;if(d<=0.)return 0.;
 if(fine){float h=nz(p*2.05+uS.yzx+m*1.6).b;d-=(1.-h)*.20*(1.-sat(d*1.5));}
 return sat(d/.21)*k;}
float smx(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return max(a,b)+h*h*k*.25;}
float wispy(vec3 q,float env,float cut,float k){return max(0.,env*1.35+fb(q+uS*8.)*2.6-cut)*k;}
float storm(vec3 p,bool fine){
 float r=length(p.xz),an=atan(p.z,p.x),d=0.;
#if K==1||K==4
 float q=-1.;for(int i=0;i<PN;i++){vec4 c=uP[i];vec3 v=p-c.xyz;v.x-=uLean*.25*max(0.,v.y);v.y*=v.y<0.?1.9:1.;q=smx(q,1.-length(v)/c.w,.30);}
 d=puffy(p,q,34.,fine);
#endif
#if K==4
 // the anvil
 {vec3 v=(p-uAn.xyz-vec3(uLean*.16,0.,0.))/(vec3(.80,.105,.60)*uAn.w);v.y*=v.y<0.?1.5:1.;float e=ss(1.,.45,length(v));if(e>0.)d+=wispy(vec3(p.x*3.-p.y*4.,p.y*9.,p.z*5.),e,1.95,20.);}
#endif
#if K==2
 // patches of cloud over one flat base
 {float h=p.y-.32;if(h>-.04&&h<.42){float c=nz(vec3(p.x*.40,.31,p.z*.40)+uS+vec3(uT*.002,0.,0.)).g,th=mix(.84,.34,uP[0].w),up=.30*sqrt(sat((c-th)/.30));if(up>.01)d=puffy(p,min(h/.09,(up-h)/.13),30.,fine);}}
#endif
#if K==3
 // seven rows, one behind the other
 {float z=p.z+.07*sin(p.x*2.1+.6)-.01,y0=.36+.52*z,row=clamp(floor(z/.19+.5),-3.,3.);vec3 v=vec3((z-row*.19)/.078,(p.y-y0)/.050,p.x/(.98-.10*abs(row)));d=puffy(p*1.9,(1.-length(v.xy))*.60-ss(.86,1.,abs(v.z)),40.,fine);}
#endif
#if K==5
 // a mothership: plates stacked over a turning base, a wall cloud under it
 {float t=(p.y-.02)/.52,tr=fract(p.y*8.5+.12*fb(vec3(an*2.,p.y*3.,r*3.)+uS*8.));float R=.26+.50*ss(-.05,.95,t)+.085*(1.-tr)*ss(1.05,.3,t);
 float ro=an+p.y*5.-uT*.5;vec3 n=vec3(cos(ro)*r*4.,p.y*7.,sin(ro)*r*4.);float e=ss(R+.05,R-.15,r)*ss(-.10,.02,p.y)*ss(.66,.50,p.y);
 d=max(0.,e*1.5+fb(n*1.4+uS*8.)*2.0-1.62)*26.*ss(.0,.22,e);if(fine&&d>0.)d=max(0.,d-(1.-nz(vec3(n.x*.4,p.y*1.6,n.z*.4)+uS).b)*7.*ss(1.1,.2,t));
 float w=ss(.27,.12,length(p.xz-vec2(-.10,-.05)))*ss(-.24,-.10,p.y)*ss(.08,-.02,p.y);d+=max(0.,w*1.4+fb(vec3(n.x*2.,p.y*8.,n.z*2.)+3.)*2.2-1.6)*22.*ss(0.,.25,w);
 float a=ss(1.,.4,length((p-vec3(.10,.66,.05))/vec3(.88,.13,.80)));if(a>0.)d+=wispy(vec3(p.x*3.,p.y*8.,p.z*4.),a,1.9,18.);}
#endif
#if K==6
 // a hurricane, tilted towards you
 {vec3 q=p;q.yz=vec2(p.y*.80-p.z*.60+.02,p.y*.60+p.z*.80);float R=length(q.xz),A=atan(q.z,q.x),sp=A*2.+5.2*log(R+.05)+uS.x*20.+uT*.55,arm=.5+.5*cos(sp);
 float n=fb(vec3(cos(sp*.5)*3.+R*7.,q.y*7.,sin(sp*.5)*3.+R*3.)+uS*8.);if(fine)n+=(nz(vec3(cos(sp*.5)*1.1+R*2.4,q.y*1.8,sin(sp*.5)*1.1)).b-.5)*.16;
 float top=-.02+.13*exp(-pow((R-.19)/.13,2.))+.10*(n-.5)+.05*arm,body=ss(-.19,-.11,q.y)*ss(top+.06,top-.05,q.y);
 d=max(0.,arm+n*2.3-1.52+ss(.34,.10,R)*.8-ss(.62,.90,R)*1.6)*body*20.*ss(.068,.112,R);}
#endif
#if K==7
 {float a=1.;for(int i=0;i<FN;i++){vec4 F=uF[i];vec3 q=p-vec3(F.x,0.,F.y);q.x-=.05*sin(p.y*5.+F.x*9.)+uLean*.18*(p.y+.5);q.z-=.03*cos(p.y*4.+F.x*5.);float R0=length(q.xz),A=atan(q.z,q.x);
 float t=sat((p.y+.50)/.75),R=F.z*(.13+1.*pow(t,2.6)),ro=A+t*9.-uT*2.6;float n=fb(vec3(cos(ro)*2.2+5.,p.y*4.2+A*.35,sin(ro)*2.2+R0*4.)+uS*8.);
 float o=ss(R*1.22+.014,R*.76,R0);d+=max(0.,o*1.3+n*1.3-.92)*34.*ss(0.,.16,o)*ss(.40,.24,p.y);
 float db=length(vec3(q.x,(p.y+.47)*2.6,q.z))/F.w;if(db<1.15)d+=ss(1.15,.8,db)*max(0.,ss(1.05,.3,db)*1.2+fb(vec3(q.x*11.,p.y*11.-A,q.z*11.)+uS*8.)*2.4-1.75)*13.;}
 float ro=an+r*3.4-uT*.32;float e=ss(.15+.16*ss(.25,.7,r),.35+.08*ss(.25,.7,r),p.y)*ss(.82,.62,p.y);
 if(e>0.){d+=max(0.,e*1.25+fb(vec3(cos(ro)*r*5.+4.,p.y*6.,sin(ro)*r*5.+7.)+uS*8.)*2.6-1.86)*13.;if(fine&&d>0.)d=max(0.,d-(1.-nz(p*1.5+uS).b)*3.2*e);}}
#endif
#if K==8
 for(int i=0;i<PN;i++){vec4 c=uP[i];vec3 v=(p-c.xyz)/vec3(c.w,c.w*.20,c.w*.8);v.y*=v.y<0.?1.7:1.;float e=ss(1.,.62,length(v)+.10*(fb(vec3(p.x*2.,p.y*16.,p.z*2.)+uS*8.)-.45));d+=e*17.;}
#endif
#if K==9
 // a shelf cloud: an arch of tiers, each one set back over the last, and the rain behind it
 {float y=p.y-.05-.20*(p.x-.12)*(p.x-.12)+.10*p.x;vec2 c=p.xz-vec2(.25,1.75);float R=length(c),a2=atan(c.x,-c.y),t=y/.40,tr=fract(t*4.6+.10*fb(vec3(a2*7.,2.,1.)+uS*8.));
 float edge=2.24-.80*pow(sat(t),.75)+.105*(1.-tr)*ss(1.05,.2,t);float e=ss(edge+.02,edge-.10,R)*ss(-.05,.02,y)*ss(1.12,.86,t);
 vec3 n=vec3(a2*6.,p.y*10.,R*4.5);if(e>0.){d=max(0.,e*1.5+fb(n+uS*8.+vec3(uT*.08,0.,0.))*1.9-1.5)*30.*ss(0.,.2,e);if(fine)d=max(0.,d-(1.-nz(vec3(a2*1.7,p.y*1.6,R*1.2)+uS).b)*9.*ss(.1,.9,t));}
 float g=ss(1.86,1.42,R)*ss(.10,-.02,y);d+=g*(.7+2.2*ns(vec3(p.x*34.+p.y*5.,p.y*2.+uT*3.,p.z*34.)));
 vec3 v=(p-vec3(.10,.60,.25))/vec3(.86,.10,.62);float an2=ss(1.,.4,length(v));if(an2>0.)d+=wispy(vec3(p.x*3.,p.y*9.,p.z*4.),an2,1.95,18.);}
#endif
#if K==10
 // mammatus: a ceiling of hanging pouches, its underside turned to you
 {float y=p.y-.04+.50*p.z;if(y>.10&&y<.90){vec2 q=vec2(p.x+.045*sin(p.z*9.+uS.x*20.),p.z*1.12)/.215+uS.xy*50.,g=floor(q);float hang=0.;for(int a=-1;a<2;a++)for(int b=-1;b<2;b++){vec2 c=g+vec2(a,b),v=c+.5+.55*(vec2(hs(c),hs(c+31.))-.5)-q;float r=.62+.22*hs(c+7.);hang=smx(hang,(.115+.085*hs(c+3.))*sqrt(max(0.,1.-dot(v,v)/(r*r)))*1.15,.045);}
  float y0=.52-hang+.014*nz(p*1.2+uS).g;d=ss(y0-.020,y0+.034,y)*ss(.90,.68,y)*26.;}}
#endif
#if K==11
 // a heart, as thick as a pillow
 {vec3 g=p-vec3(0.,.12,0.);g.xz=rot(.30)*g.xz;vec2 h=vec2(abs(g.x),g.y+.40)/.72;float s=h.x+h.y>1.?length(h-vec2(.25,.75))-.35355:sqrt(min(dot(h-vec2(0.,1.),h-vec2(0.,1.)),dot(h-.5*max(h.x+h.y,0.),h-.5*max(h.x+h.y,0.))))*sign(h.x-h.y);
 float w=sat(-s/.30),th=.27*sqrt(max(0.,1.-(1.-w)*(1.-w)));float e=s<0.?min((th-abs(g.z))/.20,-s/.16):-max(s/.22,length(vec2(max(s,0.),g.z))/.22);d=puffy(p*1.10,e*.80,34.,fine);}
#endif
#if K==13
 {float e=0.;for(int i=0;i<PN;i++){vec4 c=uP[i];e=1.-(1.-e)*(1.-ss(1.15,.45,length(p-c.xyz)/c.w));}
 d=sat((e-(1.-nz(p*1.5+uS).b)*.95)/.25)*46.;if(fine)d*=.35+1.3*ns(p*52.);}
#endif
 return d;}
float dens(vec3 p,bool fine){
 if(dot(p,p)>.865)return 0.;
 float d=storm(p,fine);
#if RAINY
 if(p.y<uRc.w){vec2 c=p.xz-uRc.xy;c.x-=uLean*.55*(uRc.w-p.y);float m=ss(uRc.z,uRc.z*.45,length(c));
  if(m>0.)d+=m*uRain*(.35+max(0.,ns(vec3(p.x*42.-p.y*(4.+uLean*26.),p.y*2.2+uT*3.2,p.z*42.)+uS*30.)-.45)*6.5)*ss(-.56,-.28,p.y+.1*ns(p*9.));}
#endif
#if DECKY
 {float h=(p.y-.58)/.26;if(h>0.&&h<1.){float c=nz(vec3(p.x*.4+.2,.7,p.z*.4)+uS).g,up=sqrt(sat((c-mix(.84,.30,sat(uDeck*1.5)))/.30));d+=puffy(p,min(h/.30,(up-h)/.40),16.,fine);}}
#endif
#if FOGGY
 d+=uFog*exp(-max(0.,p.y+.50)/.050)*max(0.,fb(vec3(p.x*3.+uT*.05,p.y*9.,p.z*3.)+uS*8.)*2.4-.72)*6.5;
#endif
 return d;}
// light that the air itself gives off
vec3 glow(vec3 p){vec3 e=vec3(0.);
#if AURORA
 for(int i=0;i<3;i++){float f=float(i),c=p.z-.10-f*.24-.17*sin(p.x*(2.6+f*.7)+uS.x*9.+f*2.+uT*.22)-.05*sin(p.x*9.+f*4.+uS.y*9.);float b=exp(-c*c/.0011);if(b>.01){float ray=.35+1.1*ns(vec3(p.x*34.+f*9.,p.y*.7,f*7.)+uS*20.);float y=(p.y+.02-f*.05)/.72;float v=ss(0.,.10,y)*exp(-y*2.3)*ss(1.1,.6,y);
  e+=b*ray*v*mix(vec3(.10,1.,.42),vec3(.62,.16,1.),ss(.15,.75,y))*uAur*11.;}}
#endif
#if SPRITES
 for(int i=0;i<4;i++){float f=float(i);vec2 c=vec2(-.44+f*.30+.05*sin(f*7.),.18-.10*mod(f,2.));float y=(p.y-uAn.y-.09)/.46,w=.012+.062*ss(.30,.95,y);vec2 q=p.xz-c;q.x+=.012*sin(p.y*60.+f*3.);float b=exp(-dot(q,q)/(w*w));
  e+=b*ss(0.,.35,y)*ss(1.05,.85,y)*(.5+.9*ns(vec3(p.x*70.,p.y*8.,p.z*70.)))*mix(vec3(.45,.25,1.),vec3(1.,.13,.20),ss(.02,.40,y))*(13.+5.*sin(f*5.));}
#endif
#if P==3
 {vec3 q=p-vec3(-.02,.06,.05);float R=length(q.xz),a=atan(q.z,q.x),s=0.;s=mod(a+2.2+uT*1.5,2.*PI);if(R>.13&&R<.90)e+=exp(-s*7.)*exp(-pow((q.y-R*.10)/(.012+R*.05),2.))*vec3(.16,1.,.48)*1.5*ss(.90,.4,R);}
#endif
 return e;}
`;

/** What stands on the ground, and the ground. */
const LAND = `
const float YG=-.50;
float roadX(float z){
#if ROAD==1
 return .30+.35*(z+.2);
#elif ROAD==2
 return -.10+.30*sin(z*4.4+.4)*ss(.95,-.75,z)+.18*z;
#else
 return 9.;
#endif
}
float hgt(vec2 q){
#if G==3||G==7||G==4
 float e=ss(.90,.55,length(q));
#if G==3
 vec2 c=q-vec2(.05,.18);float m=ss(.78,.0,length(c*vec2(1.,1.25)));
 float a=nz(vec3(q*.55,.37)+uS*.5).a,b=nz(vec3(q*1.6,.11)+uS*.5).a;float rid=1.-abs(a*2.-.94)*2.2;return e*max(0.,m*(.50+.42*rid)+(b-.46)*.34*m+.02*rid-.02);
#elif G==7
 float a=nz(vec3(q*.42,.37)+uS*.5).a;float b=nz(vec3(q*1.3,.61)+uS*.5).a;return e*max(0.,(a-.385)*1.55*ss(-.55,.40,q.y)+(b-.46)*.10);
#else
 float a=nz(vec3(q*.36,.21)+uS*.5).a,b=nz(vec3(q*1.7,.55)+uS*.5).a;return e*max(-.02,(a-.47)*.95+(b-.46)*.14);
#endif
#else
 return 0.;
#endif
}
vec2 u2(vec2 a,vec2 b){return a.x<b.x?a:b;}
vec3 bookAt(vec3 p){vec3 q=p-vec3(0.,YG+.012,-.50);q.yz=rot(-.30)*q.yz;q.z-=.355;return q;}
// distance, material
vec2 prop(vec3 p){vec2 d=vec2(9.,0.);
#if P==1
 vec3 q=p-vec3(-.30,YG,-.12);q.xz=rot(.42)*q.xz;
 d=vec2(box(q-vec3(0.,.075,0.),vec3(.115,.075,.080),.004),1.);
 vec3 g=q-vec3(0.,.150,0.);d=u2(d,vec2(max(dot(vec2(abs(g.z),g.y),vec2(.66,.75))-.062,max(abs(g.x)-.128,-g.y-.012)),2.));
 d=u2(d,vec2(box(q-vec3(.02,.05,-.080),vec3(.030,.048,.004),.002),3.));
 d=u2(d,vec2(box(vec3(abs(q.x-.0)-.080,q.y-.095,q.z+.080),vec3(.015,.018,.004),.002),4.));
 vec3 s=q-vec3(.175,0.,.03);float r=length(s.xz);d=u2(d,vec2(cyl(r,s.y-.12,.042,.12,.004),5.));d=u2(d,vec2(length(vec3(s.x,s.y-.235,s.z))-.042,5.));
 vec3 t=p-vec3(.44,YG,.22);d=u2(d,vec2(cap(t,vec3(0.),vec3(0.,.10,0.),.010),6.));d=u2(d,vec2(length(t-vec3(0.,.17,0.))-.085+.018*sin(t.x*70.)*sin(t.y*66.)*sin(t.z*62.),7.));
#endif
#if P==2
 vec3 q=p-vec3(-.02,YG,-.14);d=vec2(cap(q,vec3(0.),vec3(0.,.52,0.),.012-.004*q.y),6.);
 vec3 h=q-vec3(0.,.56,0.);h.xz=rot(-.42+uT*.6)*h.xz;float ax=abs(h.x);float R=.024+.105*pow(sat((ax-.03)/.185),1.7);
 d=u2(d,vec2(max(max(length(h.yz)-R,ax-.215),-(max(length(h.yz)-R+.009,.06-ax)))*.7,8.));d=u2(d,vec2(box(h,vec3(.046,.036,.036),.008),8.));
 d=u2(d,vec2(box(q-vec3(.030,.20,-.004),vec3(.026,.042,.018),.004),5.));d=u2(d,vec2(length(q-vec3(0.,.622,0.))-.014,9.));
#endif
#if P==3
 vec3 q=p-vec3(-.02,YG,.05);float t=sat(q.y/.42),w=.105-.045*t;vec2 a=abs(q.xz);
 d=vec2(max(length(a-w)-.0085,abs(q.y-.21)-.21),6.);
 float yy=mod(q.y,.105)-.0525;d=u2(d,vec2(max(max(abs(yy)-.0045,abs(max(a.x,a.y)-w)-.0055),abs(q.y-.21)-.205),6.));
 float k=abs(fract(q.y/.105)*2.-1.)*w;vec2 b=a.x>a.y?a.xy:a.yx;d=u2(d,vec2(max(length(vec2(b.y-k,b.x-w))-.0050,abs(q.y-.21)-.205)*.7,6.));
 d=u2(d,vec2(cyl(length(q.xz),q.y-.425,.085,.010,.003),6.));d=u2(d,vec2(length(q-vec3(0.,.555,0.))-.135,10.));
#endif
#if P==4||P==8
 float cz=
#if P==8
 -.42;
#else
 -.36;
#endif
 vec3 q=p-vec3(roadX(cz)+.028,YG+.004,cz);float sl=(roadX(cz+.05)-roadX(cz-.05))/.1;q.xz=rot(-atan(sl))*q.xz;
 d=vec2(box(q-vec3(0.,.048,0.),vec3(.046,.022,.098),.012),11.);d=u2(d,vec2(box(q-vec3(0.,.084,-.018),vec3(.039,.024,.062),.014),12.));d=u2(d,vec2(box(q-vec3(0.,.104,-.018),vec3(.034,.004,.054),.003),11.));
 vec3 w=vec3(abs(q.x)-.042,q.y-.020,abs(q.z)-.060);d=u2(d,vec2(max(length(w.yz)-.021,abs(w.x)-.009),13.));
 d=u2(d,vec2(box(vec3(abs(q.x)-.034,q.y-.056,q.z+.097),vec3(.010,.007,.004),.002),14.));d=u2(d,vec2(box(q-vec3(0.,.120,-.01),vec3(.020,.006,.006),.002),9.));
#endif
#if P==5
 vec3 q=bookAt(p);float x=abs(q.x);float top=.045+.060*sin(min(x/.50,1.)*2.5+.35)*ss(-.02,.06,x);
 d=vec2(max(max(x-.500,abs(q.z)-.330),max(q.y-top,-q.y+.012))*.7,15.);d=u2(d,vec2(box(q-vec3(0.,.010,0.),vec3(.525,.012,.355),.006),16.));d=u2(d,vec2(max(max(abs(q.x)-.50,abs(q.z)-.335),max(q.y+.002,YG-p.y))*.8,6.));
#endif
#if P==6
 vec3 q=p-vec3(0.,YG,.02);float bx=.02*sin(q.y*9.);d=vec2(length(vec2(q.x-bx,q.z))-(.045-.05*q.y+.05*exp(-q.y*22.)),6.);d.x=max(d.x,q.y-.50)*.8;
 for(int i=0;i<5;i++){float f=float(i),a=f*1.257+.5;d=u2(d,vec2(cap(q,vec3(.01,.26+.03*f,0.),vec3(cos(a)*.34,.52+.05*f,sin(a)*.26),.016),6.));}
#endif
#if P==7
 for(int i=0;i<7;i++){float f=float(i),a=f*2.4+.6,R=i==0?0.:.10+.045*f,h=i==0?.50:.34-.030*f,w=i==0?.066:.050-.003*f;vec3 q=p-vec3(cos(a)*R,YG-.02,-.05+sin(a)*R*.8);
  q.xy=rot(i==0?.05:cos(a)*.42)*q.xy;q.zy=rot(i==0?.03:sin(a)*.42)*q.zy;q.xz=rot(f*1.3)*q.xz;vec2 b=abs(q.xz);float hx=max(b.x*.866+b.y*.5,b.y);float tip=ss(0.,1.,(q.y-h*.72)/(h*.28));d=u2(d,vec2(max(hx-w*(1.-.98*tip*1.),max(q.y-h,-q.y))*.62,17.));}
#endif
 return d;}
vec3 pn(vec3 p){vec2 e=vec2(.0016,0.);return normalize(vec3(prop(p+e.xyy).x-prop(p-e.xyy).x,prop(p+e.yxy).x-prop(p-e.yxy).x,prop(p+e.yyx).x-prop(p-e.yyx).x));}
vec3 skyc(vec3 d){float v=pow(sat(d.y*.9+.12),.6);vec3 c=mix(uSky1,uSky0,v);float g=max(0.,dot(d,uSd));return c+uSunC*(pow(g,6.)*.35+pow(g,60.)*.8);}
float shade(vec3 p,float k){float s=0.;for(int i=0;i<6;i++){float w=.04+.095*float(i);s+=dens(p+uL*w,false)*.085;}return exp(-s*k);}
vec3 bolts(vec3 p){vec3 q=p-uFp.xyz;return uFl*uFp.w/(.06+dot(q,q));}
// the ground seen from above
vec3 land(vec3 p,vec3 rd){
 float sh=shade(p+vec3(0.,.02,0.),1.1);vec3 li=uKey*(sh*1.05*sat(uL.y*1.3+.18))+mix(uSky0,uSky1,.5)*.55*uAmb+bolts(p)*1.6;vec3 c;float n=fb(p*vec3(6.,1.,6.)+uS*8.),r=length(p.xz);
#if G==1||G==5
 // the sea, or a frozen lake
 float e=.016;vec3 q=vec3(p.x*8.+uLean*4.,uS.x*9.+uT*.35,p.z*19.);float a=fb(q)+.6*fb(q*2.7+4.),b=fb(q+vec3(e*8.,0.,0.))+.6*fb((q+vec3(e*8.,0.,0.))*2.7+4.),g=fb(q+vec3(0.,0.,e*19.))+.6*fb((q+vec3(0.,0.,e*19.))*2.7+4.);
 vec3 N=normalize(vec3(-(b-a)*uWave*1.15,1.,-(g-a)*uWave*.80));vec3 R=reflect(rd,N);float F=.03+.97*pow(1.-sat(-dot(rd,N)),5.);
 float cl=0.;for(int i=1;i<9;i++)cl+=dens(p+vec3(R.x,abs(R.y),R.z)*float(i)*.13,false)*.13;cl=1.-exp(-cl*1.6);
 vec3 re=mix(skyc(vec3(R.x,abs(R.y),R.z)),uCl*(uKey*.55+uSky1*.35),cl*.85)+bolts(p)*.5;
 float gl=pow(max(0.,dot(normalize(R*vec3(1.,.55,1.)),uSd)),70.);vec3 bq=uFp.xyz-p;float bl=pow(max(0.,dot(R,normalize(vec3(bq.x,bq.y*.55,bq.z)))),40.)*uFp.w*22.;
 c=mix(uG0,uG1,sat(n*1.4-.2+a*.2))*(li*.75+.06);
#if G==5
 float cr=abs(fb(p*vec3(9.,1.,14.)+uS*3.)-.47);c=mix(c,vec3(.75,.9,1.)*li*1.6,.55*ss(.022,.0,cr)+.16);
#endif
 c=mix(c,re,sat(F*1.5+.10))+uSunC*gl*1.6+uFl*bl*.10;c+=vec3(.9,.95,1.)*li*ss(.60,.80,a*.62)*.10*uWave;
#elif G==9
 // the bullseye in the field
 float R=length(p.xz-vec2(.04,-.06));float fur=.62+.8*ns(vec3(p.x*80.,2.,p.z*160.));c=mix(uG0,uG1,sat(n*1.6-.3))*fur;float k=floor(R/.105);if(k<4.)c=mix(c,(mod(k,2.)<.5?vec3(.86,.09,.10):vec3(.93,.92,.88))*(.75+.35*fur),.93*ss(0.,.006,.42-R));c*=li;
#else
 float fur=.60+.85*ns(vec3(p.x*70.,2.,p.z*150.));vec2 fq=rot(.35)*p.xz*3.1;float f=hs(floor(fq)+floor(uS.xy*40.));vec2 ed=abs(fract(fq)-.5);
 c=mix(uG0,uG1,sat(n*1.5-.35+(f-.5)*.9))*fur;c*=1.-.35*ss(.44,.49,max(ed.x,ed.y));
#if G==6
 c=mix(uG0,uG1,sat(n*1.5-.3))*(.8+.35*ns(vec3(p.x*24.+n*8.,1.,p.z*60.)));
#endif
#if G==8
 // four seasons, side by side
 float s=p.x*1.12+.10*(n-.5);vec3 w=vec3(.86,.92,1.),v=mix(vec3(.20,.46,.12),vec3(1.,.55,.72),ss(.62,.72,ns(vec3(p.x*60.,3.,p.z*90.)))),u=vec3(.24,.44,.08),x=mix(vec3(.52,.24,.06),vec3(.85,.42,.08),ns(vec3(p.x*50.,5.,p.z*80.)));
 c=mix(mix(mix(w,v,ss(-.44,-.32,s)),u,ss(-.06,.06,s)),x,ss(.32,.44,s))*(.75+.4*ns(vec3(p.x*70.,2.,p.z*150.)));
#endif
#if ROAD>0
 float rd_=abs(p.x-roadX(p.z)),W=.052-.020*p.z;c=mix(c,vec3(.075,.075,.085)*(.8+.4*fur),ss(W+.006,W-.004,rd_));c=mix(c,vec3(.95,.72,.16),ss(.0055,.0030,rd_)*step(0.,sin(p.z*52.)));c=mix(c,vec3(.7),ss(.0035,.0015,abs(rd_-W*.86))*.7);
#endif
 float fr=uFrost;c=mix(c,vec3(.80,.87,.97)*(.80+.25*ns(vec3(p.x*30.,4.,p.z*60.))),fr*ss(.10,.75,fr+n*.8-.30)*(1.-.75*ss(.07,.04,abs(p.x-roadX(p.z)))));
 c*=li;
#endif
#if P==3
 {vec2 q=p.xz-vec2(-.02,.05);float R=length(q),a=atan(q.y,q.x),s=mod(a+2.2+uT*1.5,2.*PI)/(2.*PI);float ring=ss(.010,.003,abs(fract(R/.20+.5)-.5)*.20)*step(.1,R)+ss(.006,.002,min(abs(q.x),abs(q.y)))*.6;
 float ec=fb(vec3(q*4.6,2.)+uS*8.)+.30*fb(vec3(q*13.,5.))-.14;vec3 pr=ec<.545?vec3(.05,.75,.20):ec<.60?vec3(.95,.85,.10):vec3(1.,.16,.10);
 c=c*.40+vec3(.12,.95,.42)*ring*.42*ss(.95,.7,R)+pr*ss(.485,.50,ec)*(.22+.95*exp(-s*3.2))+vec3(.12,1.,.42)*(exp(-s*5.)*.42+ss(.008,.0,s)*1.1)*ss(.95,.7,R);}
#endif
#if P>0
 c*=.35+.65*ss(0.,.085,prop(p+vec3(0.,.012,0.)).x);
#endif
#if P==4||P==8
 {float cz=-.36;
#if P==8
 cz=-.42;
#endif
 vec2 q=p.xz-vec2(roadX(cz+.1),cz+.10);float bm=ss(.02,.10,q.y)*ss(.62,.05,q.y)*ss(.06+q.y*.42,.0,abs(p.x-roadX(p.z)));c+=vec3(1.,.88,.62)*bm*(.10+c*3.2)*(1.5-sat(uKey.y));}
#endif
 return c;}
// the ground cut open, where the glass touches it
vec3 cut(vec3 p,vec3 n){float so=.35+.65*max(0.,dot(n,normalize(vec3(-.46,.5,-.62)))),q=(YG-p.y)/.48;vec3 k=mix(uKey,vec3(1.),.35);
#if G==1||G==5||G==4
 float ca=pow(sat(1.-abs(fb(vec3(p.x*9.,p.y*4.+uS.x*9.,p.z*9.))*2.-.94)*3.2),4.);vec3 c=mix(uG1*1.5+.02,uG0*.45,sat(q*1.5))*(so+.15)+ca*uG1*.55*(1.-q)*(1.-q);
#if G==5
 c=mix(vec3(.62,.80,.92)*so,c,ss(.03,.055,YG-p.y+.012*ns(p*30.)));
#endif
 return (c*k*1.25+uFl*uFp.w*.35*(1.-q))*(.55+.45*uAmb)+vec3(.7,.95,1.)*ss(.014,.0,YG-p.y)*.35*so;
#elif G==6
 float l=ns(vec3(p.x*9.,p.y*22.+fb(p*4.)*5.,p.z*9.));return mix(vec3(.62,.72,.84),vec3(.13,.17,.24),ss(.0,.28,q+l*.10-.03))*(.7+.5*l)*so*k*(.55+.45*uAmb);
#else
 float l=ns(vec3(p.x*3.+1.,p.y*26.+fb(p*3.)*4.,p.z*3.)),st=ss(.72,.80,ns(p*24.));vec3 c=mix(vec3(.17,.105,.060),vec3(.30,.205,.125),l);c=mix(c,vec3(.36,.33,.30),st*.7);c=mix(mix(uG0,uG1,.5),c,ss(.018,.045,YG-p.y+.020*ns(p*vec3(60.,8.,60.))));c=mix(c,vec3(.8,.87,.97),uFrost*ss(.05,.02,YG-p.y));return c*(1.-q*.45)*so*k*1.35*(.55+.45*uAmb);
#endif
}
vec3 paint(float m,vec3 p,vec3 n,vec3 rd){
 float df=max(0.,dot(n,uL)),up=.5+.5*n.y,fr=pow(1.-sat(-dot(n,rd)),4.);vec3 c=vec3(.6),e=vec3(0.);float gl=.05,dark=1.-sat(dot(uKey,vec3(.33)));
 if(m<1.5){c=vec3(.52,.075,.055)*(.8+.35*step(.5,fract(p.x*46.+p.z*30.)));}else if(m<2.5)c=vec3(.13,.13,.15);else if(m<3.5)c=vec3(.88);else if(m<4.5){c=vec3(.3,.2,.1);e=vec3(1.,.62,.22)*(1.0+2.2*dark);}
 else if(m<5.5){c=vec3(.70,.73,.77);gl=.25;}else if(m<6.5){c=vec3(.24,.19,.15);
#if P==2||P==3
 c=vec3(.40,.43,.47);gl=.2;
#endif
 }else if(m<7.5)c=vec3(.10,.24,.07);else if(m<8.5){c=vec3(.95,.70,.06);gl=.3;}else if(m<9.5){c=vec3(.5,.05,.03);e=vec3(1.,.16,.08)*4.5;}
 else if(m<10.5){vec3 q=normalize(p-vec3(-.02,YG+.555,.05));float a=atan(q.z,q.x)*10./(2.*PI)+.5*mod(floor((q.y+1.)*3.5),2.);float l=min(abs(fract(a)-.5),abs(fract((q.y+1.)*3.5)-.5)*.8);c=vec3(.93,.95,.98)*(.72+.28*ss(.0,.05,.5-l*1.02)*1.);c*=1.-.22*ss(.03,.0,min(.5-abs(fract(a)-.5),(.5-abs(fract((q.y+1.)*3.5)-.5))));gl=.25;}
 else if(m<11.5){c=vec3(.75,.77,.80);gl=.55;}else if(m<12.5){c=vec3(.03,.04,.06);gl=.8;}else if(m<13.5)c=vec3(.03);else if(m<14.5){c=vec3(.5,.02,.02);e=vec3(1.,.07,.05)*3.6;}
 else if(m<15.5){vec3 q=bookAt(p);float x=abs(q.x);c=vec3(.98,.93,.80);e=vec3(.30,.24,.15)*uFp.w*6.;float ln=step(.55,fract(q.z*26.))*step(.06,x)*step(x,.44)*step(abs(q.z),.27)*step(.22,ns(vec3(q.x*38.,floor(q.z*26.),1.)));c*=1.-.42*ln*step(.4,n.y);c*=.62+.38*ss(.0,.05,x);if(n.y<.4)c*=.78+.2*step(.5,fract(p.y*150.));}
 else if(m<16.5){c=vec3(.28,.05,.07);gl=.2;}else{c=vec3(.20,.62,.92);float f=.35+.65*fr;e=mix(vec3(.02,.16,.34),vec3(.75,.95,1.),f)*(.35+.65*uAmb)+vec3(.5,.9,1.)*pow(sat(dot(reflect(rd,n),uL)),24.)*2.;gl=.9;}
 vec3 R=reflect(rd,n);float sh=shade(p+n*.03,.8);
 return c*(uKey*df*sh*1.25+mix(uG1*.25+uSky1*.2,uSky0*.5+uSky1*.35,up)*uAmb*1.15+bolts(p)*max(.25,dot(n,normalize(uFp.xyz-p)))*1.3)+skyc(R)*gl*(.12+fr)+uKey*gl*pow(sat(dot(R,uL)),30.)*sh+e;}
`;

/** Worlds instead of weather: the two badges that never end or span the Earth. */
const WORLD = `
#if G==20||G==21
vec3 world(vec3 n,vec3 rd){
 vec3 L=normalize(vec3(-.55,.42,-.72));float df=dot(n,L),li=ss(-.18,.75,df);vec3 q=n;q.xy=rot(G==20?.16:-.38)*q.xy;float la=asin(clamp(q.y,-1.,1.)),lo=atan(q.x,-q.z)+uS.x*
#if G==20
 0.;
#else
 6.28;
#endif
 vec3 c;
#if G==20
 vec2 s=vec2((lo-.10)*cos(la),(la+.22)*1.55);float r=length(s),sw=exp(-r*r*9.)*5.5;vec2 t=rot(sw)*s;float w=fb(vec3(lo*7.,la*22.,3.)+uS*8.)-.47,w2=fb(vec3(lo*16.+w*7.,la*52.+w*5.,7.)+uS*8.)-.47;
 float y=la+w*.055+w2*.030+.055*exp(-r*r*7.)*sign(s.y)*(.5+w);float b=.5+.5*sin(y*15.5+.7),b2=.5+.5*sin(y*33.+w*4.);
 c=mix(vec3(.66,.40,.23),vec3(.96,.88,.74),ss(.25,.75,b+w2*.8));c=mix(c,vec3(.50,.23,.12),ss(.72,1.,b2)*.60);c=mix(c,vec3(.60,.62,.66),ss(.75,1.25,abs(la)));c*=.86+.62*(w2+.5)*.5;
 float sp=ss(.36,.24,r+w2*.05),ed=ss(.46,.34,r)*ss(.24,.34,r);float st=fb(vec3(t*11.,2.)+uS*8.)-.47;c=mix(c,vec3(.98,.92,.84),ed*.75);c=mix(c,mix(vec3(.80,.20,.09),vec3(.98,.46,.24),sat(.5+st*2.4))*(1.-.25*ss(.10,.0,r)),sp);
 c*=li*.92+.02;c+=vec3(1.,.72,.45)*.6*pow(1.-sat(-dot(n,rd)),3.)*li*.5;
#else
 vec3 k=vec3(q.x*cos(uS.x*6.28)-q.z*sin(uS.x*6.28),q.y,q.x*sin(uS.x*6.28)+q.z*cos(uS.x*6.28));float h=fb(k*2.6+uS*8.)+.30*fb(k*9.+4.)-.14,ld=ss(.492,.502,h),dt=fb(k*22.+9.);
 vec3 la3=mix(mix(vec3(.10,.27,.07),vec3(.55,.42,.22),ss(.35,.62,fb(k*4.+20.)+.10-abs(abs(la)-.42)*.5)),vec3(.32,.28,.22),ss(.53,.60,h));vec3 oc=mix(vec3(.008,.050,.16),vec3(.03,.24,.36),ss(.43,.495,h));
 c=mix(oc,la3*(.7+.7*dt),ld);c=mix(c,vec3(.93,.96,1.),ss(1.12,1.22,abs(la)+dt*.18));
 vec3 v=k;for(int i=0;i<3;i++){float f=float(i);vec3 a=normalize(vec3(sin(f*2.4+uS.y*9.),(f-1.)*.62,cos(f*2.4+uS.y*9.)));float m=acos(clamp(dot(k,a),-1.,1.));float g=exp(-m*m*26.)*4.6;v=mix(v,v*cos(g)+cross(a,v)*sin(g)+a*dot(a,v)*(1.-cos(g)),step(.001,g));}
 float cl=fb(v*vec3(4.2,7.5,4.2)+uS*8.+1.)+.42*fb(v*13.+2.)-.16;float cc=ss(.50,.68,cl);c=mix(c,vec3(1.),cc*.92);
 float ct=(1.-cc)*ld*ss(.60,.72,ns(k*48.))*ss(.48,.60,fb(k*7.+30.));vec3 R=reflect(rd,n);c=c*(li*1.12+.012)+vec3(1.,.95,.85)*pow(sat(dot(R,L)),38.)*(1.-ld)*(1.-cc)*.9*li+vec3(1.,.66,.26)*ct*ss(.12,-.12,df)*2.6;
 c+=vec3(.22,.52,1.)*pow(1.-sat(-dot(n,rd)),2.6)*(li*1.5+.06);
#endif
 return c;}
#endif
`;

/** The stand, the glass, and the ray through all of it. */
/** The stand: what it reflects, and its shape. */
const STAND = `
float env(vec3 q){return (.10+.34*max(0.,q.y*.9+.25)+1.9*exp(-pow((q.y-.66)/.13,2.))*max(0.,1.15-abs(q.x+.2))+1.3*exp(-pow((q.x+.78)/.09,2.))+.7*exp(-pow((q.x-.84)/.07,2.))+.22*exp(-pow((q.y+.5)/.12,2.)))*(1.-.6*exp(-pow((q.y-.06)/.10,2.)));}
// distance; material: 0 metal, 2 gem
vec2 stand(vec3 p){
 float r=length(p.xz),an=atan(p.z,p.x),m=0.,d=cyl(r,p.y+1.44,TIER>0?.86:.74,.155,.035);
 d=min(d,cyl(r,p.y+1.235,TIER>0?.70:.58,.055,.03));d=min(d,max(-1.,length(vec2(r-(TIER>0?.86:.74),p.y+1.592))-.018));
#if TIER>0
 d=min(d,cyl(r,p.y+1.13,.50,.07,.04));
#endif
#if TIER>1
 d=min(d,length(vec2(r-.885,p.y+1.30))-.022);d=min(d,length(vec2(r-.885,p.y+1.58))-.03);
#endif
 d=min(d,length(vec2(r-.44,p.y+.955))-.065);
#if TIER==0
 d=min(d,cyl(r,p.y-1.0,.30,.075,.03));d=min(d,length(vec2(r-.30,p.y-.955))-.03);d=min(d,length(vec2(r,p.y-1.13))-.075);
#else
 {const float n=TIER==1?3.:(TIER==2?4.:6.),hi=TIER==1?-.35:(TIER==2?-.12:-.28);float s=2.*PI/n,a=mod(an+PI/2.,s)-s*.5,X=r*cos(a),Z=r*sin(a),pc=clamp(atan(p.y,X),-1.35,hi),w=.062*(1.-.80*(pc+1.35)/(hi+1.35))+.010;
 d=min(d,length(vec3(X-1.035*cos(pc),p.y-1.035*sin(pc),Z*.8))-w);}
#endif
#if TIER>1
 {float y2=(p.y+.02)*.93-p.z*.367,z2=p.z*.93+(p.y+.02)*.367,q=length(vec2(z2,p.x));d=min(d,max(abs(q-1.15)-.030,abs(y2)-.010)-.008);
 float s=2.*PI/12.,a=mod(an+PI/2.+s*.5,s)-s*.5,g=length(vec3(r*cos(a)-.71,r*sin(a),p.y+1.235))-.034;if(g<d){d=g;m=2.;}}
#endif
#if TIER==3
 {float q=length(p.xy);d=min(d,max(abs(q-1.11)-.026,abs(p.z)-.020)-.010);float s=2.*PI/24.,a=mod(atan(p.y,p.x)+s*.5,s)-s*.5;float b=length(vec3(q*cos(a)-1.145,q*sin(a),p.z))-.022;if(b<d){d=b;m=0.;}
 b=length(vec2(r-.20,p.y-1.02))-.042;if(b<d){d=b;m=0.;}
 s=2.*PI/7.;a=mod(an+PI/2.+s*.5,s)-s*.5;float X=r*cos(a),Z=r*sin(a),u=sat((p.y-1.02)/.22),px=.20+.07*u;b=length(vec3(X-px,Z,p.y-1.02-.22*u))-(.045*(1.-u)+.008);if(b<d){d=b;m=0.;}
 b=length(vec3(X-.275,Z,p.y-1.27))-.026;if(b<d){d=b;m=2.;}b=length(vec3(p.x,p.y-1.15,p.z))-.10;if(b<d){d=b;m=2.;}}
#endif
 return vec2(d,m);}`;

/** The way from the eye through one pixel. */
const EYE = `vec2 u=gl_FragCoord.xy/uN*2.-1.;vec3 O=vec3(0.,1.15,-7.1),D=normalize(vec3(u.x*1.72,u.y*1.72-1.485,7.1));float b=dot(O,D),dd=b*b-dot(O,O)+.985*.985,tg=dd>0.?-b-sqrt(dd):1e9,t=5.3;vec2 m=vec2(1.,0.);bool hit=false;`;

const MAIN = `
vec3 bg(vec3 p,vec3 rd){
 float q=sat((p.y+.5)/1.3),v=pow(q,.55),hz=pow(1.-v,1.6)*.85;vec3 c=uSky1*hz+uSky0*v*.42;
#if SUNNY
 {vec2 s=p.xy-uSun.xy;float r=length(s);c+=uSunC*(.55*exp(-r*r/(uSun.w*uSun.w*16.))+.26*exp(-r*2.8))+mix(vec3(1.,.95,.84),uKey/max(uKey.r,.01),.6)*2.3*ss(uSun.w,uSun.w*.62,r);}
#endif
#if HALO
 {vec2 s=p.xy-uSun.xy;float r=length(s);float R=.47;c+=mix(vec3(1.,.55,.35),vec3(.75,.9,1.),ss(R-.012,R+.03,r))*(exp(-pow((r-R)/.018,2.))*.85+.10*ss(R,R+.25,r)*ss(R+.6,R+.1,r));
 for(int i=-1;i<2;i+=2){vec2 k=s-vec2(float(i)*R*1.02,0.);c+=vec3(1.,.92,.80)*(1.7*exp(-dot(k*vec2(1.,.75),k*vec2(1.,.75))/.0022)+.35*exp(-abs(k.y)*34.)*exp(-max(0.,k.x*float(i))*7.)*step(-.02,k.x*float(i)));}
 c+=vec3(1.,.95,.88)*.35*exp(-abs(s.y)*46.)*ss(.95,.3,r);float ta=length(vec2(s.x*.72,s.y-R-.10))-.135;c+=vec3(1.,.9,.8)*.55*exp(-ta*ta/.00016)*step(s.y,R+.03);}
#endif
#if NIGHT
 {vec2 g=p.xy*34.;vec2 id=floor(g);float h=hs(id+floor(uS.xy*90.));vec2 k=fract(g)-.5-.35*(vec2(hs(id+7.),hs(id+13.))-.5);float tw=h>.80?(h-.80)*5.:0.;c+=uStars*tw*exp(-dot(k,k)*90.)*mix(vec3(.75,.85,1.),vec3(1.,.86,.7),hs(id+3.))*2.6*ss(-.35,.1,p.y);
 float mw=exp(-pow((p.y-.28-p.x*.55)/.20,2.));c+=uStars*mw*(.05+.22*max(0.,fb(vec3(p.xy*7.,3.)+uS*8.)-.36))*vec3(.62,.66,1.);}
#endif
#if MOONY
 {vec2 s=(p.xy-uMoon.xy)/.105;float r=length(s);c+=vec3(.55,.68,.95)*uMoon.w*.42*exp(-r*.95);if(r<1.){float z=sqrt(1.-r*r),a=uMoon.z*2.*PI,li=ss(-.10,.16,s.x*sin(a)-z*cos(a));c+=vec3(1.,.97,.90)*uMoon.w*1.25*(li+.018)*(.78+.40*fb(vec3(s*2.4,5.)))*ss(1.,.95,r);}}
#endif
#if BOW
 for(int i=0;i<2;i++){float r=(length((p.xy-vec2(.05,-.52))*vec2(.98,1.))-(i==0?.62:.84))/(i==0?.10:.13);if(i==1)r=1.-r;if(r>0.&&r<1.){float h=(1.-r)*.80;vec3 k=clamp(abs(mod(h*6.+vec3(0.,4.,2.),6.)-3.)-1.,0.,1.);k=mix(vec3(dot(k,vec3(.33))),k,.85);c+=k*uBow*(i==0?.95:.26)*sin(r*PI)*ss(-.50,-.36,p.y);}}
#endif
 return c;}
void main(){
 vec3 C=vec3(0.);float A=0.;${EYE}
#if LIVE
 // the live globe only paints what is seen through the glass (uTex is its window)
 {vec2 q=gl_FragCoord.xy/uN,e=vec2(1.3/uN,0.);if(textureLod(uTex,q,0.).r+textureLod(uTex,q+e,0.).r+textureLod(uTex,q-e,0.).r+textureLod(uTex,q+e.yx,0.).r+textureLod(uTex,q-e.yx,0.).r<.01){o=vec4(0.);return;}}
#else
 for(int i=0;i<120;i++){m=stand(O+D*t);if(m.x<.0009){hit=true;break;}t+=m.x*.85;if(t>9.4)break;}
#endif
 if(dd>0.&&(!hit||tg<t)){
  vec3 p=O+D*tg,n=p/.985;float ci=-dot(n,D),fr=.05+.95*pow(1.-ci,4.2),T=1.;const float e=1./1.16;float h=sqrt(max(0.,1.-e*e*(1.-ci*ci)));vec3 r=e*D+(e*ci-h)*n;float tm=-2.*dot(p,r);int what=0;vec3 p0=p,r0=r;mat2 tn=rot(uTurn);p.xz=tn*p.xz;r.xz=tn*r.xz;float mt=0.;
#if G==20||G==21
  {float R=.80,bb=dot(p,r),q=bb*bb-dot(p,p)+R*R;if(q>0.){tm=-bb-sqrt(q);what=4;}}
#else
  if(p.y<YG){C=cut(p,n);T=0.;}else if(r.y<0.){float q=(YG-p.y)/r.y;if(q>0.&&q<tm){tm=q;what=1;}}
#if G==3||G==4||G==7
  if(T>0.){float a=0.,s0=tm/56.;for(int i=0;i<57;i++){vec3 q=p+r*a;if(q.y<YG+hgt(q.xz)){float lo=a-s0,hi=a;for(int j=0;j<6;j++){float k=.5*(lo+hi);vec3 w=p+r*k;if(w.y<YG+hgt(w.xz))hi=k;else lo=k;}tm=max(hi,.001);what=2;break;}a+=s0;if(a>tm)break;}}
#endif
#if P>0
  if(T>0.){float a=0.;for(int i=0;i<72;i++){vec2 q=prop(p+r*a);if(q.x<.0012){tm=a;what=3;mt=q.y;break;}a+=q.x*.8;if(a>tm)break;}}
#endif
#endif
  // through the storm
#if K>0||RAINY||FOGGY||DECKY||AURORA||SPRITES||SEG>0||P==3
  if(T>0.){float st=max(tm,1e-4)/STEPS,tt=st*hs(gl_FragCoord.xy);float ph=dot(r,uL),fw=.55+.9*pow(sat(.5+.5*ph),5.);
#if SEG>0
  vec2 bl[6];int bj=0;for(int k=0;k<6;k++)bl[k]=vec2(0.);
  for(int k=0;k<SEG;k++){vec3 a=uA[k].xyz-p,l=uB[k].xyz-uA[k].xyz;float w=uA[k].w,ll=dot(l,l),b1=dot(l,r),dn=ll-b1*b1,s=dn>1e-7?sat((b1*dot(r,a)-dot(l,a))/dn):0.,q=max(dot(r,a+l*s),0.);if(q>tm+.03)continue;vec3 v=a+l*s-r*q;float d2=dot(v,v);int j=int(clamp(q/tm*6.,0.,5.));
   bl[j]=max(bl[j],vec2(w*2.8*exp(-d2/(1.15e-5*(.35+w))),w*(.80*exp(-d2/.00030)+.30*exp(-d2/.0030)+.10*exp(-d2/.020))));}
#endif
  for(int i=0;i<int(STEPS);i++){vec3 q=p+r*tt;float de=dens(q,true);
   if(de>.004){float s=0.,d1=0.;for(int k=0;k<5;k++){float w=.018+.022*float(k*k),e=dens(q+uL*w,k<2);if(k==1)d1=e;s+=e*(.020+.040*float(k));}
    float rl=clamp((de-d1)/(de+1.5),-1.,1.);
    float al=1.-exp(-de*st*6.),li=(exp(-s*1.05)*.95+exp(-s*.24)*.20+exp(-s*.05)*.05)*(.66+.62*max(rl,0.)-.30*max(-rl,0.)),pw=1.-exp(-s*2.6-.62);
    vec3 am=mix(uSky1*.26,uSky0*.55+uSky1*.12,ss(-.45,.55,q.y))*uAmb*(.42+.70*ss(-.05,.60,q.y))*(.55+.45*exp(-de*.05)),c=uCl;
#if K==9
    c=mix(vec3(.10,.36,.38),c,ss(-.02,.06,q.y-.05-.20*(q.x-.12)*(q.x-.12)+.10*q.x));
#elif RAINY
    c*=mix(.55,1.,ss(uRc.w-.05,uRc.w+.05,q.y));
#endif
#if K==13
    {float x=q.x*1.12;vec3 g=mix(mix(mix(vec3(.72,.80,.92),vec3(.98,.42,.62),ss(-.42,-.26,x)),vec3(.13,.36,.06),ss(-.08,.08,x)),vec3(.92,.30,.03),ss(.26,.42,x));c=g*(.75+.5*ns(q*40.));am*=.9;pw=1.;}
#endif
    vec3 f=q-uFp.xyz;C+=T*al*c*(am+uKey*li*pw*fw*1.18+uFl*uFp.w/(.020+dot(f,f)));T*=1.-al;if(T<.012)break;}
   C+=T*st*glow(q);
#if SEG>0
   while(bj<6&&tt>=(float(bj)+.5)*tm/6.){C+=T*(uFl*bl[bj].y+mix(uFl,vec3(1.2),.75)*bl[bj].x);bj++;}
#endif
   tt+=st;if(tt>tm)break;}
#if SEG>0
  for(;bj<6;bj++)C+=T*(uFl*bl[bj].y+mix(uFl,vec3(1.2),.75)*bl[bj].x);
#endif
  }
#endif
#if SNOWY
  // flakes, in sheets from the front of the glass to the back
  if(T>.02)for(int i=0;i<9;i++){float z=-.72+.17*float(i),a=(z-p.z)/r.z;if(a<0.||a>tm)continue;vec3 q=p+r*a;if(dot(q,q)>.86)continue;float f=float(i);vec2 g=vec2(q.x+q.y*uLean*.6-uT*.03,q.y+uT*(.07+.012*f))*(9.+f*1.4)+f*7.3+uS.xy*50.,id=floor(g);float h=hs(id);if(h<uSnow*.75){vec2 k=fract(g)-.5-.55*(vec2(hs(id+3.),hs(id+9.))-.5);float s=.055+.085*hs(id+5.);
   vec3 fc=vec3(.95,.98,1.);
#if G==8
   fc=q.x<-.36?fc:q.x<0.?vec3(1.,.62,.78):q.x>.36?vec3(1.,.48,.10):vec3(0.);if(q.x>=0.&&q.x<=.36)s=0.;
#endif
   C+=T*fc*ss(s,s*.25,length(k))*(uKey*.62+uSky0*.35+.12+bolts(q)*.4);}}
#endif
  if(T>.01){vec3 q=p+r*tm;
#if G==20||G==21
   if(what==4)C+=T*world(normalize(q),r);else
#endif
#if P>0
   if(what==3)C+=T*paint(mt,q,pn(q),r);else
#endif
#if G==3||G==4||G==7
   if(what==2){vec2 f=vec2(.006,0.);float h0=hgt(q.xz);vec3 N=normalize(vec3(hgt(q.xz-f)-hgt(q.xz+f),.012,hgt(q.xz-f.yx)-hgt(q.xz+f.yx)));float df=max(0.,dot(N,uL)),ns1=fb(q*14.+uS*8.);vec3 c;
#if G==4
    float s=ss(.008,.022,h0);c=mix(vec3(.88,.80,.58),mix(vec3(.16,.40,.13),vec3(.50,.44,.30),ss(.08,.24,h0+ns1*.06)),s)*(.75+.5*ns1);c*=1.-.45*ss(.10,.0,abs(fract(h0*24.)-.5)*2.)*ss(.01,.03,h0);
#else
    float sn=ss(.62,.80,N.y+ns1*.35-.12)*ss(.10,.30,h0+ns1*.10-uFrost*.4);c=mix(mix(vec3(.09,.16,.07),vec3(.24,.21,.20),ss(.04,.20,h0+ns1*.12)),vec3(.90,.94,1.),max(sn,uFrost*ss(.35,.7,N.y)))*(.75+.55*ns1);
#endif
    C+=T*c*(uKey*df*shade(q+N*.03,.9)*1.55+(uSky0*.6+uSky1*.3)*uAmb*(.45+.55*N.y)+bolts(q)*.7);}else
#endif
   if(what==1){C+=T*land(q,r);
#if G==4
    // the map's own lines on the water
    {vec2 g=abs(fract(rot(.12)*q.xz*4.6)-.5);float l=max(ss(.476,.492,g.x),ss(.476,.492,g.y));C+=T*vec3(.20,.95,1.)*l*.42;}
#endif
   }else C+=T*bg(p0+r0*tm,r0);}
  // the glass
  C*=1.-.55*pow(1.-ci,3.5);vec3 q=D+2.*ci*n;float ev=env(q)*fr*1.35,hl=max(0.,dot(n,normalize(vec3(-.42,.66,-.62)))),win=ss(.965,.975,hl)*.62*(abs(n.x+.42)>.012&&abs(n.y-.66)>.012?1.:.2)*(.72+.5*(n.y-.5)),ca=ss(.90,1.,max(0.,dot(n,normalize(vec3(.40,-.72,-.55)))))*.35;
  C+=ev*(.8+.2*uGem)+win+ca*mix(uKey,vec3(1.),.4)*.8+pow(1.-ci,5.)*.62*uGem+uGem*.05*pow(1.-ci,1.6);A=1.;
 }else if(hit){
  vec3 p=O+D*t;vec2 e=vec2(.0012,0.);vec3 n=vec3(stand(p+e.xyy).x-stand(p-e.xyy).x,stand(p+e.yxy).x-stand(p-e.yxy).x,stand(p+e.yyx).x-stand(p-e.yyx).x)/.0024;float r=length(p.xz),tx=0.,band=0.;
  if(m.y<1.&&abs(p.y+1.44)<.128&&r>.55){band=1.;if(p.z<0.){float a=atan(p.x,-p.z);vec2 uv=vec2(a/1.9+.5,(p.y+1.575)/.27);if(uv.x>.01&&uv.x<.99){const vec2 q=vec2(1./750.,1./110.);tx=texture(uTex,uv).r;n.x+=(textureLod(uTex,uv+vec2(q.x,0.),0.).r-textureLod(uTex,uv-vec2(q.x,0.),0.).r)*.9;n.y+=(textureLod(uTex,uv+vec2(0.,q.y),0.).r-textureLod(uTex,uv-vec2(0.,q.y),0.).r)*.9;}}}
  n=normalize(n);vec3 q=reflect(D,n);float ev=env(vec3(q.x+.03*(ns(p*60.)-.5),q.yz)),ao=1.;for(int i=1;i<4;i++){float f=float(i);ao-=max(0.,.05*f-stand(p+n*.05*f).x)*1.7/f;}ao=max(.2,ao);
  if(m.y>1.)C=uGem*(.10+ev*1.5)+max(0.,ev-.9)*.8+uGem*pow(sat(1.+dot(n,D)),2.)*.8;
  else{vec3 mc=mix(uMetal,uMetal*uMetal*1.15,.35*(1.-sat(ev)));C=mc*(ev*1.25+.05);if(band>.5)C=mix(C*.20+.05*uGem,uMetal*(TIER==0?.95+ev*1.2:.55+ev*1.1),tx);}
  // the storm lights its own stand
  float s=max(0.,-dot(n,p))/(dot(p,p)+.2);C=C*ao+s*(uFl*uFp.w*3.2+uSky1*.10+uSunC*.10);A=1.;}
 o=vec4(C,A);}`;

const head = (d: Record<string, number>, steps: number) =>
  HEAD.replace(
    "precision highp float;",
    `${Object.entries({
      TIER: 0,
      K: 0,
      G: 0,
      P: 0,
      ROAD: 0,
      SEG: 0,
      PN: 0,
      FN: 0,
      RAINY: 0,
      SNOWY: 0,
      DECKY: 0,
      FOGGY: 0,
      AURORA: 0,
      SPRITES: 0,
      SUNNY: 0,
      HALO: 0,
      NIGHT: 0,
      MOONY: 0,
      BOW: 0,
      LIVE: 0,
      ...d,
    })
      .map(([k, v]) => `#define ${k} ${v}`)
      .join("\n")}\n#define STEPS ${steps.toFixed(1)}\nprecision highp float;`,
  );
export const globeFrag = (d: Record<string, number>, steps: number) =>
  head(d, steps) + STORM + LAND + WORLD + STAND + MAIN;

/** Where the glass is seen, with nothing of the stand before it. */
export const windowFrag = (tier: number) =>
  `${head({ TIER: tier }, 1)}${STAND}
void main(){${EYE}
 if(dd<=0.){o=vec4(0.);return;}
 for(int i=0;i<120;i++){m=stand(O+D*t);if(m.x<.0009){hit=true;break;}t+=m.x*.85;if(t>tg)break;}
 o=vec4(hit&&t<tg?0.:1.);}`;

/** The finishing passes: glow around what is bright, a film curve, a little more color. */
export const BRIGHT_FRAG = `#version 300 es
precision highp float;uniform sampler2D uI;uniform float uTo;out vec4 o;
void main(){vec2 u=gl_FragCoord.xy/uTo;vec4 s=vec4(0.);for(int i=0;i<16;i++)s+=min(max(textureLod(uI,u+(vec2(float(i&3),float(i>>2))-1.5)*.25/uTo,0.)-vec4(vec3(.9),0.),0.),4.);o=s/16.;}`;
export const BLUR_FRAG = `#version 300 es
precision highp float;uniform sampler2D uI;uniform vec2 uD;out vec4 o;
void main(){vec2 z=1./vec2(textureSize(uI,0)),u=gl_FragCoord.xy*z;vec4 s=vec4(0.);float w=0.;for(int i=-12;i<=12;i++){float g=exp(-float(i*i)/60.);s+=g*textureLod(uI,u+uD*z*float(i),0.);w+=g;}o=s/w;}`;
const finish = (live: boolean) => `#version 300 es
precision highp float;uniform sampler2D uI,uB1,uB2,uM;uniform vec2 uR;uniform float uHit;out vec4 o;
void main(){vec2 u=gl_FragCoord.xy/uR;vec3 c=vec3(0.);float w=0.,a=0.,wa=0.,z=${live ? "max(.85,.6*uR.x/float(textureSize(uI,0).x))" : ".85"};
 for(int y=-3;y<=3;y++)for(int x=-3;x<=3;x++){vec2 d=vec2(x,y)/3.;float g=exp(-dot(d,d)*2.6);vec4 s=textureLod(uI,u+d*z/uR,0.);a+=g*s.a;wa+=g;float k=g*s.a/(1.+max(s.r,max(s.g,s.b))*.6);c+=k*s.rgb;w+=k;}
 a/=wa;c/=max(w,1e-4);vec3 B=textureLod(uB1,u,0.).rgb*.50+textureLod(uB2,u,0.).rgb*.45,k=(c+B)*.95;
 k=mix(k,.6+.4*(1.-exp(-(k-.6)/.4)),step(.6,k));k=pow(clamp(k,0.,1.),vec3(.5));float g=dot(k,vec3(1./3.));k=clamp(g+(k-g)*1.18,0.,1.);
 ${live ? "a=textureLod(uM,u,0.).r;o=vec4(k*a+(1.-exp(-B*1.6))*uHit*(1.-a),a);" : "o=vec4(k*a,a);"}}`;
export const FINISH_FRAG = finish(false);
/** The live globe: only the glass, cut to its window, and lightning's light on what is around it. */
export const LIVE_FRAG = finish(true);
