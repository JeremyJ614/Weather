// one full-screen shader in its own small canvas, let go of when it leaves the page
const NOISE=`float h31(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float ns(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*ns(p);p=p*2.03+7.1;a*=.5;}return s;}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
float smin(float a,float b,float k){float h=clamp(.5+.5*(b-a)/k,0.,1.);return mix(b,a,h)-k*h*(1.-h);}
float smax(float a,float b,float k){return -smin(-a,-b,k);}
vec3 irid(float t){return .5+.5*cos(6.2832*(t+vec3(0.,.33,.67)));}
vec3 tone(vec3 c){return pow(c*(2.51*c+.03)/(c*(2.43*c+.59)+.14),vec3(.4545));}
`;
function glx(el,h,frag,init={},q=1){const c=document.createElement('canvas');c.className='cv';c.style.height=h+'px';el.append(c);const g=c.getContext('webgl2',{antialias:false,premultipliedAlpha:false,powerPreference:'low-power'});const u={...init};
 if(!g){c.replaceWith($h('<p class="hint">This preview needs 3D graphics, which this browser has turned off.</p>'));return{c:el,u,poke(){},stop(){}}}
 const sh=(t,s)=>{const o=g.createShader(t);g.shaderSource(o,s);g.compileShader(o);if(!g.getShaderParameter(o,g.COMPILE_STATUS))console.error(g.getShaderInfoLog(o));return o};
 const p=g.createProgram();g.attachShader(p,sh(g.VERTEX_SHADER,'#version 300 es\nvoid main(){vec2 v=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(v*2.-1.,0,1);}'));
 g.attachShader(p,sh(g.FRAGMENT_SHADER,`#version 300 es\nprecision highp float;uniform vec2 R;uniform float T;out vec4 O;\n${NOISE}\n${frag}`));g.linkProgram(p);g.useProgram(p);const L={},loc=n=>L[n]??=g.getUniformLocation(p,n);
 let ql=q;let slow=0,lt=0;const draw=t=>{const d=Math.min(2,devicePixelRatio||1)*ql,w=Math.max(8,Math.round(c.clientWidth*d)),hh=Math.round(h*d);if(c.width!==w||c.height!==hh){c.width=w;c.height=hh}g.viewport(0,0,w,hh);g.uniform2f(loc('R'),w,hh);g.uniform1f(loc('T'),t);for(const k in u){const v=u[k];Array.isArray(v)?g['uniform'+v.length+'fv'](loc(k),v):g.uniform1f(loc(k),v)}g.drawArrays(g.TRIANGLES,0,3);
  const n=performance.now();if(!window.FULLQ&&lt&&n-lt>30&&n-lt<400){if(++slow>14&&ql>.42){ql*=.8;slow=0}}else slow=Math.max(0,slow-1);lt=n};
 let pre=null;const l=loop(el,(t,dt)=>{pre&&pre(t,dt);draw(t)});
 return{c,u,each(f){pre=f},poke(){l.poke()},stop(){l.stop();g.getExtension('WEBGL_lose_context')?.loseContext()}}}
