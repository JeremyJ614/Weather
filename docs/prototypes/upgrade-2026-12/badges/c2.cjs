const rast=require('./rast.cjs');
const both=s=>`${s}<g transform="translate(1000 0) scale(-1 1)">${s}</g>`;
const rnd=(s)=>()=>(s=(s*16807)%2147483647)/2147483647;
// tapered curved blade
const blade=(x0,y0,cx,cy,x1,y1,w,bk=.35)=>{const L=[],R=[];for(let i=0;i<=22;i++){const t=i/22,u=1-t,x=u*u*x0+2*u*t*cx+t*t*x1,y=u*u*y0+2*u*t*cy+t*t*y1,dx=2*u*(cx-x0)+2*t*(x1-cx),dy=2*u*(cy-y0)+2*t*(y1-cy),l=Math.hypot(dx,dy)||1,h=w*Math.pow(1-t,.75)*(bk+(1-bk)*Math.min(1,t*4));L.push([x-dy/l*h,y+dx/l*h]);R.push([x+dy/l*h*.7,y-dx/l*h*.7])}return `<path d="M${[...L,...R.reverse()].map(p=>p.map(v=>v.toFixed(1)).join(' ')).join('L')}Z"/>`};
const poly=(n,r,rot=0,cx=500,cy=500,sq=1)=>'M'+[...Array(n)].map((_,i)=>{const a=rot+i*2*Math.PI/n;return(cx+r*Math.cos(a)).toFixed(1)+' '+(cy+r*Math.sin(a)*sq).toFixed(1)}).join('L')+'Z';
const ringP=(a,b)=>`<path fill-rule="evenodd" d="${a} ${b}"/>`;
const circ=(r,cx=500,cy=500)=>`M${cx-r} ${cy}A${r} ${r} 0 1 1 ${cx+r} ${cy}A${r} ${r} 0 1 1 ${cx-r} ${cy}Z`;
const shield=(s,cy=500)=>{const q=(x,y)=>`${500+x*s} ${cy+y*s}`;return `M${q(0,-232)}C${q(70,-196)} ${q(140,-190)} ${q(208,-190)}C${q(226,-40)} ${q(196,110)} ${q(0,250)}C${q(-196,110)} ${q(-226,-40)} ${q(-208,-190)}C${q(-140,-190)} ${q(-70,-196)} ${q(0,-232)}Z`};
const C={t:'metal',chrome:1};
const plate=(svg,col,o={})=>({...C,h:16,bevel:30,round:0,shadow:14,...o,svg:`<g fill="${col}">${svg}</g>`});
const rim=(svg,col,o={})=>({...C,h:18,bevel:15,round:1,shadow:16,...o,svg:`<g fill="${col}">${svg}</g>`});
const glass=(d,c)=>[{t:'plain',svg:`<path d="${d}" fill="#05060a"/><path d="${d}" fill="url(#gl)"/>`}];
const shine=(d)=>({t:'plain',svg:`<clipPath id="sh"><path d="${d}"/></clipPath><g clip-path="url(#sh)"><path d="M230 250 Q500 170 780 300 L760 372 Q500 300 236 452Z" fill="#fff" opacity=".10"/><path d="M690 610 Q640 720 520 746" stroke="#fff" stroke-width="9" stroke-linecap="round" fill="none" opacity=".20"/></g>`});
const drips=(pts,w)=>pts.map(([x,y,l])=>`<path d="M${x} ${y}V${y+l}" stroke-width="${w}"/><circle cx="${x}" cy="${y+l}" r="${w*.72}" stroke="none"/>`).join('');
const splat=(seed,cx,cy,R,n)=>{const r=rnd(seed);let s='';for(let i=0;i<n;i++){const a=r()*6.283,d=R*(.55+r()*.7);s+=`<circle cx="${cx+d*Math.cos(a)}" cy="${cy+d*Math.sin(a)}" r="${1.5+r()*r()*9}" stroke="none"/>`}return s};
// wet paint: neon halo, thick gloss body, chalk outline
const paint=(svg,c,hot,sw)=>[{t:'glow',blur:26,amp:.85,svg:`<g fill="${c}" stroke="${c}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">${svg}</g>`},
 {t:'enamel',h:9,bevel:9,shadow:7,svg:`<g fill="${c}" stroke="${c}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">${svg}</g>`},
 {t:'plain',svg:`<g fill="none" stroke="${hot}" stroke-width="${sw*.2}" stroke-linecap="round" stroke-linejoin="round" opacity=".85" transform="translate(${-sw*.16} ${-sw*.18})">${svg.replace(/<circle[^>]*>/g,'')}</g>`}];
const tag=(s,c,y,size,rot=-5)=>[{t:'plain',svg:`<text x="500" y="${y}" transform="rotate(${rot} 500 ${y})" font-family="Sedg" font-size="${size}" text-anchor="middle" fill="#05060a" stroke="#05060a" stroke-width="30" stroke-linejoin="round">${s}</text>`},
 {t:'enamel',h:8,bevel:7,shadow:5,svg:`<text x="500" y="${y}" transform="rotate(${rot} 500 ${y})" font-family="Sedg" font-size="${size}" text-anchor="middle" fill="${c}" stroke="${c}" stroke-width="3">${s}</text>`}];
const tier=(w,col,y,en,gem)=>{const W=w.length*27+78,x=500-W/2,d=`M${x-26} ${y}L${x} ${y-28}H${1000-x}L${1026-x} ${y}L${1000-x} ${y+28}H${x}Z`;return[rim(`<path d="${d}"/>`,col,{bevel:8,h:12,shadow:14}),{t:'plain',svg:`<path d="${d}" fill="${en}" transform="translate(500 ${y}) scale(${1-26/W} .68) translate(-500 ${-y})"/>`},{...C,h:5,bevel:4,shadow:2,svg:`<text x="501.500" y="${y+11.500}" font-family="Black" font-size="31" letter-spacing="4" text-anchor="middle" fill="${col}">${w}</text>`},...(gem?[{t:'gem',h:9,bevel:7,shadow:3,svg:`<circle cx="${x-4}" cy="${y}" r="8" fill="${gem}"/><circle cx="${1004-x}" cy="${y}" r="8" fill="${gem}"/>`}]:[])]};
const bolt='<path d="M545 318 L430 520 L512 520 L462 690 L590 470 L506 470 Z"/>';
const torn='<path d="M352 372 H652"/><path d="M382 424 H636"/><path d="M420 476 H610"/><path d="M452 528 H588"/><path d="M484 578 H574"/><path d="M506 626 H552"/>';
const eyeI='<path d="M330 500 Q500 330 670 500 Q500 670 330 500Z" fill="none"/><circle cx="500" cy="500" r="54"/>';
const crownI='<path fill="none" d="M352 606 L330 404 L432 502 L500 360 L568 502 L670 404 L648 606 Z"/><path d="M360 656 H640"/><circle cx="330" cy="386" r="9"/><circle cx="500" cy="342" r="10"/><circle cx="670" cy="386" r="9"/><path d="M440 560 L500 520 L560 560" fill="none"/>';
const G=(a,b)=>`<radialGradient id="gl" cx="500" cy="430" r="330" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></radialGradient>`;
const heatFeather=(rows,col,o)=>rows.map(r=>plate(both(r),col,o));
const fan=(n,x0,y0,dx,dy,a0,a1,l0,l1,w,b=.22)=>{let s='';for(let i=0;i<n;i++){const u=i/(n-1),x=x0+dx*u,y=y0+dy*u,a=(a0+(a1-a0)*u)*Math.PI/180,l=l0+(l1-l0)*u,ex=x+l*Math.cos(a),ey=y+l*Math.sin(a),mx=x+l*.55*Math.cos(a+b),my=y+l*.55*Math.sin(a+b);s=blade(x,y,mx,my,ex,ey,w)+s}return s};
const jobs=[
 {name:'c2_common',defs:G('#1b2430','#07090d'),layers:[
  plate(both(blade(700,330,790,250,800,170,20))+both(blade(700,670,790,750,800,830,20)),'#8e99a6'),
  rim(ringP(poly(8,292,Math.PI/8),poly(8,232,Math.PI/8)),'#9aa5b1',{bevel:18}),...glass(poly(8,234,Math.PI/8)),
  ...paint(eyeI+drips([[430,580,56],[560,590,84],[610,560,38]],13),'#cfd8e2','#ffffff',26),shine(poly(8,234,Math.PI/8)),
  ...tag('first look','#eef2f7',842,92),...tier('COMMON','#aab4c0',905,'#1b222b')]},
 {name:'c2_rare',defs:G('#06304a','#03080f'),layers:[
  plate(both(fan(4,690,430,20,70,-52,8,250,170,34)),'#b9d6ea',{bevel:34}),plate(both(fan(3,676,420,14,80,-40,14,150,110,24)),'#e6f3fb',{bevel:24}),
  plate(both(blade(610,760,720,800,770,730,26))+blade(500,770,500,820,500,880,30),'#a9cfe6'),
  rim(ringP(circ(286),circ(226)),'#cfe4f2',{bevel:20}),plate(ringP(circ(226),circ(214)),'#4f86a6',{bevel:8,shadow:0}),...glass(circ(216)),
  ...paint(torn+drips([[400,440,70],[612,392,92],[560,600,66],[470,596,38]],14),'#19c6ff','#d8f6ff',30),{t:'enamel',h:5,bevel:5,shadow:0,svg:`<g fill="#19c6ff">${splat(5,500,500,170,26)}</g>`},shine(circ(216)),
  ...tag('twister','#8fe6ff',846,100),...tier('RARE','#d4e8f4',912,'#06283c')]},
 {name:'c2_epic',defs:G('#2a0f5a','#07040f'),layers:[
  plate(both(blade(640,300,820,250,800,60,46)+blade(690,350,900,330,905,170,38)),'#d9cdf4',{bevel:46,heat:.55}),
  plate(both(blade(700,600,870,640,880,800,40)+blade(660,680,760,760,750,880,30)),'#d9cdf4',{bevel:40,heat:.55}),
  plate(both(fan(4,728,430,10,140,-34,34,190,170,28)),'#efe7ff',{bevel:28,heat:.35}),
  rim(ringP(poly(6,318,Math.PI/6),poly(6,246,Math.PI/6)),'#e2d8f8',{bevel:24,heat:.6}),plate(ringP(poly(6,248,Math.PI/6),poly(6,232,Math.PI/6)),'#7a4bd8',{bevel:9,shadow:0}),
  plate('<path d="M500 128 L548 214 L500 268 L452 214Z"/>','#f4eeff',{bevel:40}),{t:'gem',h:14,bevel:14,shadow:4,svg:'<path d="M500 168 L522 212 L500 240 L478 212Z" fill="#8a4dff"/>'},
  ...glass(poly(6,234,Math.PI/6)),...paint(bolt+drips([[470,676,70],[446,560,48],[560,500,96]],14),'#a24dff','#f3e6ff',16),{t:'enamel',h:5,bevel:5,shadow:0,svg:`<g fill="#a24dff">${splat(9,500,500,180,34)}</g>`},shine(poly(6,234,Math.PI/6)),
  ...tag('live wire','#d9b8ff',852,104),...tier('EPIC','#e6dcff',920,'#241050','#9a5cff')]},
 {name:'c2_legend',defs:G('#5a1606','#0a0302'),layers:[
  plate(both(fan(7,690,520,26,-150,30,-68,250,330,34)),'#ffcf74',{bevel:34,heat:.0}),
  plate(both(fan(6,680,500,22,-140,24,-62,160,220,27)),'#fff0cf',{bevel:27}),
  plate(both(fan(5,672,480,18,-120,18,-56,96,130,20)),'#ff9d4a',{bevel:20,heat:.3}),
  plate(both(blade(590,250,640,120,560,20,40)+blade(640,280,760,190,720,70,32)),'#ffd88a',{bevel:40}),
  plate(both(blade(610,700,740,770,730,900,36)+blade(560,740,640,830,610,930,28))+blade(500,740,500,850,500,980,40),'#ffc860',{bevel:40}),
  rim(ringP(shield(1.28,494),shield(1.0,494)),'#ffd680',{bevel:26}),plate(ringP(shield(1.01,494),shield(.95,494)),'#b3541a',{bevel:9,shadow:0}),...glass(shield(.955,494)),
  {t:'glow',blur:5,amp:2.2,svg:`<g fill="none" stroke="#ff7a1e" stroke-width="3.500" stroke-linejoin="round"><path d="M262 330 L286 372 L272 410 L300 462 L286 520"/><path d="M272 410 L250 436"/><path d="M724 610 L700 566 L716 530 L694 480"/><path d="M716 530 L742 508"/><path d="M430 720 L462 742 L488 730 L520 768"/></g>`},
  ...paint(crownI+drips([[372,680,78],[446,690,46],[560,690,104],[628,676,58]],15),'#ffb020','#fff5d6',24),{t:'enamel',h:5,bevel:5,shadow:0,svg:`<g fill="#ffb020">${splat(14,500,480,180,40)}</g>`},shine(shield(.955,494)),
  {t:'gem',h:16,bevel:16,shadow:6,svg:'<path d="M500 196 L532 236 L500 282 L468 236Z" fill="#ff2b3a"/>'},
  ...tag('CHAMPION','#ffe3a0',858,96,-4),...tier('LEGENDARY','#ffd98a',926,'#3a0a06','#ff2b3a')]}];
const p=process.argv[2];rast(p?jobs.filter(j=>j.name.includes(p)):jobs,1.6);
