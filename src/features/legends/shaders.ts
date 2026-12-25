/**
 * The ghost card's light (upgrade 10.4, owner's pick zzg:1): the look of the card they sent,
 * a skull burning inside a foil frame, rebuilt from nothing. The skull is a shape made of math
 * (no model file), and it rides a funnel that walks the storm's real path.
 */
export const VERT = `#version 300 es
in vec2 a;out vec2 uv;
void main(){uv=a*.5+.5;gl_Position=vec4(a,0.,1.);}`;

/** Four seamless cloud patterns in one picture, so a frame reads them instead of working them out. */
export const NOISE = `#version 300 es
precision highp float;
in vec2 uv;out vec4 o;
float h(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*37.);}
float n(vec2 p,float w,float s){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);
  vec2 a=mod(i,w)+s,b=mod(i+1.,w)+s;
  return mix(mix(h(a),h(vec2(b.x,a.y)),f.x),mix(h(vec2(a.x,b.y)),h(b),f.x),f.y);}
float c(float s){float v=0.,a=.5,w=6.;for(int i=0;i<5;i++){v+=a*n(uv*w,w,s+float(i)*17.);a*=.5;w*=2.;}return v/.97;}
void main(){o=vec4(c(3.),c(61.),c(127.),c(211.));}`;

/** r: light, g: rim, b: the embers in its eyes, a: where it is. */
export const SKULL = `#version 300 es
precision highp float;
in vec2 uv;out vec4 o;
uniform sampler2D uNoise;uniform vec2 uLook,uGaze;uniform float uJaw,uPx;
float sm(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
float sx(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return max(a,b)+h*h*k*.25;}
float el(vec3 p,vec3 r){float k=length(p/r);return k*(k-1.)/length(p/(r*r));}
float cap(vec3 p,vec3 a,vec3 b,float r){p-=a;b-=a;return length(p-b*clamp(dot(p,b)/dot(b,b),0.,1.))-r;}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
float teeth(vec3 p,float y,float r,float tall){
  vec2 q=vec2(p.x,p.z-.14);
  float i=(clamp(floor(atan(q.x,q.y)/.2),0.,4.)+.5)*.2;
  vec3 d=p-vec3(sin(i)*r,y,.14+cos(i)*r*1.12);
  d.xz=rot(-i)*d.xz;
  return el(d,vec3(.05-.004*i,tall*(1.-.14*i),.045));
}
vec3 eyeAt(){return vec3(.255,-.05,.44);}
float map(vec3 p){
  vec3 q=vec3(abs(p.x),p.yz);
  float d=el(q-vec3(0.,.31,-.16),vec3(.6,.575,.8));
  d=sm(d,el(q-vec3(0.,.235,.2),vec3(.465,.43,.46)),.24);
  d=sx(d,-el(q-vec3(.77,.02,.4),vec3(.27,.36,.36)),.16);
  d=sm(d,cap(q,vec3(.06,.065,.645),vec3(.42,.15,.45),.07),.12);
  d=sm(d,cap(q,vec3(.23,-.27,.52),vec3(.465,-.19,.33),.078),.12);
  d=sm(d,cap(q,vec3(.465,-.19,.33),vec3(.565,-.11,.03),.042),.08);
  d=sm(d,cap(q,vec3(.565,-.11,.03),vec3(.55,-.05,-.28),.038),.05);
  d=sm(d,el(q-vec3(0.,-.36,.35),vec3(.3,.25,.325)),.15);
  vec3 e=q-vec3(.255,-.05,.64);e.xy=rot(.36)*e.xy;
  d=sx(d,-el(e,vec3(.186,.146,.32)),.045);
  vec3 n=q-vec3(.052,-.27,.7);n.xy=rot(-.28)*n.xy;
  d=sx(d,-el(n,vec3(.05,.125,.22)),.022);
  d=sx(d,-el(q-vec3(.47,-.45,.27),vec3(.145,.19,.27)),.09);
  d=sm(d,teeth(q,-.565,.295,.1),.014);
  vec3 j=p-vec3(0.,-.16,-.1);j.yz=rot(-uJaw)*j.yz;j+=vec3(0.,-.16,-.1);j.x=abs(j.x);
  float m=cap(j,vec3(.49,-.2,-.07),vec3(.41,-.62,.03),.06);
  m=sm(m,cap(j,vec3(.41,-.62,.03),vec3(.18,-.88,.4),.08),.1);
  m=sm(m,cap(j,vec3(.18,-.88,.4),vec3(0.,-.905,.45),.1),.12);
  m=sm(m,cap(j,vec3(.32,-.75,.22),vec3(0.,-.81,.4),.06),.08);
  m=sm(m,teeth(j,-.742,.272,.088),.014);
  return min(d,m);
}
void main(){
  vec2 s=(uv*2.-1.)*1.13;
  float cy=cos(uLook.x),sy=sin(uLook.x),cp=cos(uLook.y),sp=sin(uLook.y);
  mat3 R=mat3(cy,0.,-sy,0.,1.,0.,sy,0.,cy)*mat3(1.,0.,0.,0.,cp,sp,0.,-sp,cp);
  vec3 ro=R*vec3(s*.985,2.2),rd=R*normalize(vec3(s*.05,-1.));
  float t=.9,near=1.,d=1.;
  for(int i=0;i<72;i++){d=map(ro+rd*t);near=min(near,d);if(d<.0007||t>3.6)break;t+=d*.8;}
  t+=map(ro+rd*t);t+=map(ro+rd*t);
  float a=1.-clamp(near/(uPx*1.4),0.,1.);
  if(a<=0.){o=vec4(0.);return;}
  vec3 p=ro+rd*t;vec2 k=vec2(1.,-1.)*.009;
  vec3 n=normalize(k.xyy*map(p+k.xyy)+k.yyx*map(p+k.yyx)+k.yxy*map(p+k.yxy)+k.xxx*map(p+k.xxx));
  float ao=clamp(map(p+n*.06)/.06,0.,1.)*.45+clamp(map(p+n*.2)/.2,0.,1.)*.55;
  vec3 v=-rd,l=R*normalize(vec3(-.45,.75,.6)),l2=R*normalize(vec3(.7,-.35,.35));
  float key=max(dot(n,l),0.),low=max(dot(n,l2),0.);
  float old=texture(uNoise,p.xy*vec2(.9,.8)+p.z*vec2(.5,.3)).r*.6+texture(uNoise,p.xy*2.6+p.z).g*.4;
  float shade=key*(.18+.82*ao)+.1*low*ao;
  shade*=smoothstep(.22,.62,old)*.5+.5;
  shade=shade*(.2+.8*ao)+.34*pow(max(dot(reflect(-l,n),v),0.),26.)*ao;
  vec2 so=rot(.36)*(vec2(abs(p.x),p.y)-vec2(.255,-.05))/vec2(.186,.146);
  float dark=smoothstep(1.12,.72,length(so))*step(.0,p.z);
  shade*=1.-.92*dark;
  // The fire over its head and the funnel under its jaw both light its edges.
  float rim=pow(1.-max(dot(n,v),0.),2.2)*(.4+.6*ao)*(.75+.5*n.y)*(1.-.85*dark)+.3*pow(max(-n.y,0.),2.)*ao*smoothstep(-.2,-.8,p.y);
  vec3 q=vec3(abs(p.x),p.yz);
  float sg=p.x<0.?-1.:1.;
  vec3 g=eyeAt()+vec3(uGaze.x*sg,uGaze.y,0.);
  float r=length(q-g),lit=max(dot(n,normalize((vec3(g.x*sg,g.yz))-p)),0.);
  float em=.0015*lit/(r*r+.0032)+smoothstep(.05,.0,length((q-g).xy))*step(p.z,g.z+.1)*1.5;
  em+=.0007/(dot(p-vec3(0.,-.27,.3),p-vec3(0.,-.27,.3))+.006)*smoothstep(.62,.4,p.z)*.6;
  o=vec4(clamp(shade,0.,1.),clamp(rim,0.,1.),clamp(em*.7,0.,1.),1.)*a;
}`;

/** The whole card: foil frame, the window and what lives in it. Lengths are in half card heights. */
export const CARD = `#version 300 es
precision highp float;
in vec2 uv;out vec4 o;
uniform sampler2D uSkull,uNoise,uMap;
uniform vec2 uHalf,uTilt,uFoot;uniform float uT,uWalk,uPx,uFlash;
uniform vec3 uEdge,uBase,uEye,uMetal;
vec4 N(vec2 p){return texture(uNoise,p);}
float box(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return min(max(q.x,q.y),0.)+length(max(q,0.))-r;}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
const vec2 WC=vec2(0.,.285);
const float FOOT=-.272,TOP=.27;
vec3 foil(vec2 p,float bev){
  float g=N(p*vec2(5.,.16)).r-.5,s=dot(p,vec2(.86,.5))+uTilt.x*.62-uTilt.y*.5+(N(p*.35).g-.5)*.16;
  vec3 rain=.5+.5*cos(6.2832*(s*1.25+g*.12+vec3(0.,.33,.67)));
  float band=pow(.5+.5*sin(s*8.2+g*1.8),4.),thin=pow(.5+.5*sin(s*23.+1.3),10.);
  vec3 c=uMetal*(.26+g*.2+bev*.8)*(1.-band*.4)+(rain*.9+.12)*(band*.75+thin*.35);
  vec2 f=rot(.6)*p*46.,i=floor(f),u=fract(f)-.5;vec4 r=N(i*.0713+.017);
  float w=pow(.5+.5*cos(6.2832*(r.r*7.+uTilt.x*1.6+uTilt.y*1.2+uT*.05)),26.);
  return c+w*smoothstep(.34,.0,length(u+(r.gb-.5)*1.5))*(rain*.8+.5)*1.1;
}
vec3 inside(vec2 p){
  vec2 q=p+uTilt*.15;
  float a=N(q*.3+vec2(uT*.004,.1)).r,b=N(q*.75-vec2(uT*.009,uT*.003)).g;
  float cl=smoothstep(.34,.78,a*.6+b*.45);
  vec3 c=mix(vec3(.010,.012,.026),uBase*.62,cl*smoothstep(-.35,.95,p.y));
  c+=(uEdge*.6+.4)*cl*cl*uFlash*smoothstep(.6,.0,length(q-vec2(.34,.62)))*1.4;
  // Far lightning, drawn only while it strikes.
  if(uFlash>.02){float bx=.33+(N(vec2(p.y*.55,uT*.0)+floor(uT/9.7)*.37).r-.5)*.5+(N(vec2(p.y*2.4,.3)+floor(uT/9.7)*.21).g-.5)*.12;
    float bd=abs(q.x-bx);c+=(uEdge*.4+.8)*uFlash*(smoothstep(.007,.0,bd)*1.6+smoothstep(.07,.0,bd)*.22)*smoothstep(.0,.1,p.y)*smoothstep(1.,.7,p.y);}
  vec2 st=q*21.,si=floor(st);vec4 sr=N(si*.0917);
  c+=(1.-cl)*step(.62,sr.r)*smoothstep(.16,.0,length(fract(st)-.5+(sr.gb-.5)*.6))*(.35+.4*sin(uT*1.3+sr.a*40.))*.7;
  // The ground: the storm's own map, sliding by under its foot.
  vec2 g=p+uTilt*vec2(.07,.04);float hz=.02;
  if(g.y<hz){
    float z=.12/(hz-g.y+.02),zf=.12/(hz-FOOT+.02);
    vec2 m=uFoot+vec2(g.x*z,z-zf)*.62;
    float far=smoothstep(3.2,.3,z);
    vec2 e=abs(fract(m*10.)-.5);float aw=.02*z+.012;
    float grid=smoothstep(.5-aw*2.6,.5,max(e.x,e.y));
    c=mix(c*.55,uBase*.16+vec3(.006,.008,.016),far*.85)+uBase*grid*.36*far;
    vec4 t=texture(uMap,m);
    vec2 q0=step(abs(m-.5),vec2(.5));t*=q0.x*q0.y;
    float done=t.r>.02?smoothstep(.012,-.012,t.g/t.r-uWalk):0.;
    c+=uEdge*t.r*(.32+done*2.3)*far+vec3(1.,.9,.8)*t.r*t.r*done*.8*far;
    vec2 l=vec2(g.x*z,z-zf)*3.;c+=uBase*1.6*exp(-dot(l,l)*1.1)*.6;
  }
  // The funnel it rides.
  float y=(p.y-FOOT)/(TOP-FOOT);
  if(y>-.12&&y<1.25){
    float v=clamp(y,0.,1.25),w=mix(.02,.4,pow(v,1.3))+.012*N(vec2(uT*.11,v*.5)).b;
    float x0=(sin(uT*.62+v*3.1)*.045+sin(uT*.23)*.03)*(1.-min(v,1.))*min(v*5.,1.)+uTilt.x*.03*v;
    float u=(p.x-x0)/w;
    if(abs(u)<1.5&&y>0.){
      float an=asin(clamp(u,-1.,1.));
      float s1=N(vec2(an*.13+uT*.17-v*.35,v*.55+uT*.02)).b,s2=N(vec2(an*.3+uT*.33-v*.7,v*1.4)).a;
      float body=smoothstep(1.06,.62,abs(u)+(s2-.5)*.35),lines=smoothstep(.36,.72,s1*.6+s2*.45);
      vec3 f=mix(uBase*.5,uEdge*1.05,lines*(.45+.55*abs(u)))+uEdge*pow(abs(clamp(u,-1.,1.)),3.)*.35;
      c=mix(c,f,body*(.45+.5*lines)*smoothstep(1.1,.62,y)*smoothstep(0.,.06,y));
    }
    vec2 d=(p-vec2(x0,FOOT))*vec2(1.,2.1);
    float puff=smoothstep(.17,.02,length(d)+(N(vec2(atan(d.y,d.x)*.16+uT*.13,length(d)*2.-uT*.16)).g-.5)*.2);
    c+=mix(uBase,uEdge,.45)*puff*.8;
  }
  return c;
}
void main(){
  vec2 p=(uv*2.-1.)*uHalf;
  float card=box(p,uHalf-uPx,.085),win=box(p-WC,vec2(uHalf.x-.052,.665),.055);
  float plate=box(p-vec2(0.,-.672),vec2(uHalf.x-.052,.272),.05);
  float edge=min(win,plate);
  vec3 c;float lift=1.;
  if(win<0.){
    c=inside(p);
    // The window has walls: the side you lean away from shows its foil edge.
    float w2=box(p-WC+uTilt*.042,vec2(uHalf.x-.056,.661),.05);
    c*=.3+.7*smoothstep(.0,-.11,w2);
    c=mix(c,foil(p*1.3,-.05)*.34,smoothstep(-uPx,uPx,w2));
  }else if(plate<0.){
    float g=N(p*vec2(3.,.12)).b-.5;
    c=mix(vec3(.022,.025,.038),uBase*.2,.4+p.y*.4)+uMetal*(g*.05+.02);
    c+=(.5+.5*cos(6.2832*(dot(p,vec2(.5,.9))+uTilt.x*.5-uTilt.y*.4+vec3(0.,.33,.67))))*.022;c*=.65+.35*smoothstep(0.,-.05,plate);
  }else{
    float bv=smoothstep(.022,.0,-card)*.9-smoothstep(.016,.0,edge)*.5;
    c=foil(p,bv*(p.y*.5+.55));lift=smoothstep(-.02,.2,win);
  }
  float line=smoothstep(uPx*1.6,0.,abs(edge-.003))+smoothstep(uPx*1.4,0.,abs(card+.012))*.6;
  c+=line*(uEdge*.55+uMetal*.5);
  // The spirit, and the light it throws over its own frame.
  vec2 bob=vec2(sin(uT*.41)*.014,sin(uT*.73)*.016);
  vec2 s=(p-vec2(0.,.425)-bob+uTilt*.035)/.51*.5+.5;
  vec2 in01=smoothstep(vec2(-.5),vec2(0.),s)*smoothstep(vec2(1.5),vec2(1.),s);
  float near=in01.x*in01.y;
  if(near>0.){
    vec4 n1=N(p*vec2(1.05,.55)-vec2(.0,uT*.13)),n2=N(p*vec2(1.5,.95)-vec2(uT*.02,uT*.235));
    float fl=0.;
    for(int i=1;i<6;i++){float k=float(i);
      vec2 q=s+vec2((n1.r-.5)*.17*k*.6+(n2.g-.5)*.06,-.085*k-.015*k*n2.r);
      fl+=textureLod(uSkull,q,1.2+k*.55).a*smoothstep(.3+.055*k,.62+.05*k,n1.g*.55+n2.b*.5)*(1.-k*.13);}
    fl=clamp(fl*.62,0.,1.6);
    vec4 k0=texture(uSkull,s),k4=textureLod(uSkull,s,4.),k5=textureLod(uSkull,s,5.4);
    float out1=win<0.?1.:.3*exp(-win*9.);
    float up=smoothstep(.35,1.,s.y);
    vec3 fire=mix(uEdge*1.25,uBase*1.7,clamp(up*1.1-fl*.25,0.,1.));
    c+=fire*fl*out1*near;
    c+=(uBase*1.1+uEdge*.25)*k5.a*.6*out1*near+uEye*(k4.b*2.1+k5.b*1.5)*out1;
    if(win<0.){
      float veins=smoothstep(.44,.6,n2.a*.6+n1.b*.42);
      vec3 bone=uBase*(.05+.42*veins*(1.-k0.r)*smoothstep(.0,.12,k0.r+k0.g))+mix(uBase*1.5,mix(uEdge,vec3(1.),.3),smoothstep(.0,.75,k0.r))*k0.r*1.05;
      bone+=vec3(1.,.97,.95)*k0.r*k0.r*k0.r*.9+uEdge*k0.g*1.7+vec3(1.)*k0.g*k0.g*.5;
      bone+=(uEye*1.6+.6)*k0.b*k0.b*2.6+uEye*k0.b*1.2;
      c=mix(c,bone,k0.a*.96);
      // The funnel's mouth turns in front of its jaw.
      vec2 r0=(p-vec2(bob.x+uTilt.x*.02,.045))/vec2(.25,.075);
      float rr=length(r0),an=atan(r0.y,r0.x);
      float sw=N(vec2(an*.159+uT*.13,rr*.35-uT*.03)).r*.55+N(vec2(an*.318+uT*.22+.3,rr*.8)).b*.5;
      float ring=smoothstep(1.5,.75,rr+(sw-.5)*1.1)*smoothstep(.1,.7,rr+(sw-.5)*.5)*smoothstep(.35,-.35,r0.y);
      c=mix(c,mix(uBase*.7,uEdge*1.15,smoothstep(.36,.72,sw)),ring*.8);
    }
  }
  // Embers between you and it. They drift out over the frame.
  for(int i=0;i<2;i++){float k=float(i);
    vec2 e=p*(3.6+k*2.6)-uTilt*(.4+k*.4)+vec2(sin(uT*.3+k)*.3,-uT*(.24+k*.14));
    vec2 id=floor(e);vec4 r=N(id*.1137+k*.31);
    vec2 f=fract(e)-.5-(r.gb-.5)*1.1;f.x+=sin(f.y*9.+uT+r.r*30.)*.02;
    float on=step(.5,r.a)*(.45+.55*sin(uT*(1.+r.r*2.)+r.g*30.)),big=.012+.05*r.r*r.r;
    c+=(uEdge*1.6+.25)*max(on,0.)*pow(smoothstep(big*2.4,.0,length(f*vec2(1.,.62))),2.)*(win<0.?1.:.35)*step(-.36,p.y);}
  if(win<0.){float sh=dot(p,vec2(.55,-1.))+uTilt.x*.8-uTilt.y*.4;
    c+=vec3(.85,.92,1.)*(smoothstep(.12,.0,abs(sh+.25))*.045+smoothstep(.03,.0,abs(sh+.05))*.04);}
  c=1.-exp(-max(c,0.)*1.45);
  c=pow(c,vec3(.94));
  float al=smoothstep(uPx,-uPx,card);
  o=vec4(c*al,al);
}`;
