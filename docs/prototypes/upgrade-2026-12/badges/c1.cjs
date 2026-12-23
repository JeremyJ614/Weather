const rast=require('./rast.cjs');
const R=(s)=>{let a=s;return()=>(a=(a*16807)%2147483647)/2147483647};
// silhouette: anvil cloud shoulders running down into a funnel tip
const SH='M205 168 Q500 52 795 168 L812 214 C842 206 900 214 925 262 C946 306 916 338 893 350 C905 500 884 640 806 742 C786 768 800 792 826 806 C806 846 744 846 716 816 C690 838 664 846 640 864 C590 900 540 926 500 968 C460 926 410 900 360 864 C336 846 310 838 284 816 C256 846 194 846 174 806 C200 792 214 768 194 742 C116 640 95 500 107 350 C84 338 54 306 75 262 C100 214 158 206 188 214 Z';
const star=(x,y,r,k=.42,rot=0)=>{let p='';for(let i=0;i<10;i++){const a=-Math.PI/2+rot+i*Math.PI/5,q=i%2?r*k:r;p+=(i?'L':'M')+(x+q*Math.cos(a)).toFixed(1)+' '+(y+q*Math.sin(a)).toFixed(1)}return p+'Z'};
const half=(x,y,r,k,s)=>{let p='';for(let i=0;i<5;i++){const a=-Math.PI/2+i*2*Math.PI/5,b=a+(s?1:-1)*Math.PI/5;p+=`M${x} ${y}L${x+r*Math.cos(a)} ${y+r*Math.sin(a)}L${x+k*r*Math.cos(b)} ${y+k*r*Math.sin(b)}Z`}return p};
const GOLD='#e8b04a',GOLD2='#f6cf72',DK='#8a5a1c';
const T={ // tier dress
 common:{twill:'#39465a',twill2:'#2a3547',rib:'#2f5f86',rib2:'#1d4263',edge:'#aeb9c6',txt:'#dfe6ee',iris:null,mer:'#66758a',metal:0.15,starC:'#b9c4d1',n:1,word:'COMMON'},
 rare:{twill:'#123a55',twill2:'#0c2a40',rib:'#0f7fa8',rib2:'#0a5575',edge:'#d5e2ee',txt:'#f2f8ff',iris:[[90,190,225],[210,235,245],[40,110,160],[150,215,235],[230,240,250]],metal:0.55,starC:'#cfe6f5',n:3,word:'RARE'},
 epic:{twill:'#1a2358',twill2:'#121842',rib:'#2338c4',rib2:'#15217e',edge:'#e8b04a',txt:'#f6cf72',iris:[[196,90,120],[235,190,110],[90,190,190],[150,110,215],[240,225,205],[80,120,210],[220,130,90]],metal:0.8,starC:'#f3cf7c',n:5,word:'EPIC'},
 legendary:{twill:'#1c1026',twill2:'#120a1a',rib:'#8e1230',rib2:'#560a1f',edge:'#ffcf62',txt:'#ffdf8a',iris:[[255,205,96],[255,240,190],[226,150,52],[255,222,130],[150,86,24],[255,196,110]],metal:1,starC:'#ffd564',n:7,word:'LEGENDARY'}};
const arcTop='M222 286 Q500 176 778 286',arcBot='M250 704 Q500 762 750 704';const BT='translate(500 42) scale(.88 1) translate(-500 0)';
const banner=(id,t,top)=>{const y=top?0:0;
 const main=top?'M184 178 Q500 62 816 178 L828 276 Q500 158 172 276 Z':'M232 640 Q500 700 768 640 L760 734 Q500 796 240 734 Z';
 const tl=top?'M172 276 L184 214 L96 246 L128 292 L86 336 L212 316 L206 264 Z':'M240 734 L234 676 L160 660 L186 706 L150 744 L262 766 L256 738 Z';
 const mir=`<g transform="translate(1000 0) scale(-1 1)">`;
 const G=s=>top?`<g transform="${BT}">${s}</g>`:s;
 return [
 {t:'fill',a:top?64:80,w:4.2,len:30,h:3,sheen:1.1,svg:G(`<path d="${tl}" fill="${t.rib2}"/>${mir}<path d="${tl}" fill="${t.rib2}"/></g>`)},
 {t:'cord',w:7,h:6,metal:t.metal,svg:G(`<g fill="none" stroke="${t.edge}" stroke-width="9" stroke-linejoin="round"><path d="${tl}"/>${mir}<path d="${tl}"/></g></g>`)},
 {t:'satin',w:4.4,h:8,puff:30,sheen:1.5,jit:.1,shadow:9,svg:G(`<path d="${main}" fill="${t.rib}"/>`)},
 {t:'cord',w:7,h:7,metal:t.metal,svg:G(`<path d="${main}" fill="none" stroke="${t.edge}" stroke-width="10" stroke-linejoin="round"/>`)}]};
const text=(t,top,s,size,ls=2)=>({t:'satin',w:4.2,h:11,puff:8,metal:t.metal,sheen:1.5,shadow:6,jit:.12,svg:`<path id="p${top?1:0}" d="${top?arcTop:arcBot}" fill="none"/><text font-family="Slab" font-size="${size}" letter-spacing="${ls}" fill="${t.txt}" text-anchor="middle"><textPath href="#p${top?1:0}" startOffset="50%">${s}</textPath></text>`});
const facet=(x,y,r,k,c)=>{let o='';const P=i=>{const a=-Math.PI/2+i*Math.PI/5,q=i%2?r*k:r;return[x+q*Math.cos(a),y+q*Math.sin(a)]};
 for(let i=0;i<10;i++){const[p,q]=[P(i),P(i+1)],m=-Math.PI/2+(i+.5)*Math.PI/5,s=(i%2?-1:1),n=m+s*.95,l=Math.max(0,Math.cos(n)*-.55+Math.sin(n)*-.83),v=.30+.95*Math.pow(l,.8);
  const mix=c.map((ch,z)=>Math.round(Math.min(255,ch*Math.min(1,v)+(v>.95?(v-.95)*420:0))));o+=`<path d="M${x} ${y}L${p[0]} ${p[1]}L${q[0]} ${q[1]}Z" fill="rgb(${mix})" stroke="rgb(${mix})" stroke-width=".8"/>`}return o};
const stars=(t)=>{const n=t.n,g=n>5?50:n>3?60:66,L=[];let a='',f='',gem='',gl='';
 for(let i=0;i<n;i++){const k=i-(n-1)/2,z=Math.abs(k),x=500+k*g,big=z===0,r=(big?39:31-z*1.4),y=(n>5?786:792)+(n>5?(3-z)*9:n>3?(2-z)*8:0);
  a+=`<path d="${star(x,y,r+6,.52)}"/>`;f+=facet(x,y,r,.44,n===7?[255,200,72]:n===5?[250,196,104]:n===3?[206,228,242]:[172,184,198]);
  gl+=`<circle cx="${x-r*.18}" cy="${y-r*.4}" r="${n>=5?3:1.8}"/>`;if(n>=5)gem+=`<circle cx="${x}" cy="${y}" r="${r*.25}" fill="${n===7?'#ff2b4e':'#8a62ff'}"/>`}
 const dk=n===7?'#d2902a':n===5?'#b9863c':n===3?'#8fb0c4':'#8693a3';
 L.push({t:'metal',h:9,bevel:6,shadow:11,svg:`<g fill="${dk}">${a}</g>`},{t:'plain',svg:f});
 if(gem)L.push({t:'gem',h:8,bevel:6,shadow:2,svg:gem});L.push({t:'glow',blur:n>=5?6:4,amp:n>=5?1.5:.8,svg:`<g fill="${n>=5?'#fff0c0':'#e6f4ff'}">${gl}</g>`});
 return L};
const word=t=>{const W=t.word.length*31+(t.n>=5?112:84),x=500-W/2,pl=`M${x} 876 L${x+22} 852 L${1000-x-22} 852 L${1000-x} 876 L${1000-x} 900 L${1000-x-22} 924 L${x+22} 924 L${x} 900Z`,en={1:'#1d2733',3:'#062f48',5:'#1c1259',7:'#4a0414'}[t.n],mt={1:'#aab4c0',3:'#dcebf5',5:'#ffd98a',7:'#ffd564'}[t.n];return[
 {t:'metal',h:13,bevel:9,shadow:12,svg:`<path d="${pl}" fill="${mt}"/>`},
 {t:'enamel',h:4,bevel:5,shadow:0,svg:`<path d="${pl}" fill="${en}" transform="translate(500 888) scale(${1-26/W} .66) translate(-500 -888)"/>`},
 {t:'metal',h:6,bevel:4,shadow:2,svg:`<text x="501.500" y="901" font-family="Slab" font-size="34" letter-spacing="3" text-anchor="middle" fill="${mt}">${t.word}</text>`},
 ...(t.n>=5?[{t:'gem',h:9,bevel:7,shadow:2,svg:`<circle cx="${x+22}" cy="888" r="9" fill="${t.n===7?'#ff2b4e':'#7a5cff'}"/><circle cx="${978-x}" cy="888" r="9" fill="${t.n===7?'#ff2b4e':'#7a5cff'}"/>`}]:[])]};
const border=t=>[
 {t:'cord',w:9,h:9,slant:1.1,metal:t.metal,shadow:10,svg:`<path d="${SH}" fill="none" stroke="${t.edge}" stroke-width="66" stroke-linejoin="round"/>`},
 {t:'merrow',w:7,h:15,slant:.3,metal:.3,sheen:1.3,jit:.26,shadow:4,iris:t.iris||undefined,svg:`<path d="${SH}" fill="none" stroke="${t.mer||'#c9a25a'}" stroke-width="44" stroke-linejoin="round"/>`}];
const WIN='M150 268 Q500 150 850 268 C885 300 880 420 862 520 C846 610 800 690 768 700 Q500 760 232 700 C200 690 154 610 138 520 C120 420 115 300 150 268Z';
const base=t=>[{t:'twill',a:58,w:5,len:20,h:4,sheen:.7,jit:.1,shadow:0,svg:`<path d="${SH}" fill="${t.twill}"/>`}];
const img=(n)=>`<clipPath id="w"><path d="${WIN}"/></clipPath><image href="${require('fs').existsSync('scn/'+n+'.png')?'data:image/png;base64,'+require('fs').readFileSync('scn/'+n+'.png').toString('base64'):''}" x="100" y="180" width="800" height="600" preserveAspectRatio="none" clip-path="url(#w)"/>`;
const scene=(t,n,o={})=>[{t:'photo',a:o.a||0,flow:o.flow??7,w:4.4,len:24,h:3,sheen:.55,jit:.1,shadow:2,svg:img(n)},
 {t:'cord',w:7,h:6,metal:t.metal,svg:`<path d="${WIN}" fill="none" stroke="${t.edge}" stroke-width="9"/>`}];
// champion parts
const r=R(7);
const feather=(x,y,a,l,w)=>`<path transform="translate(${x} ${y}) rotate(${a})" d="M0 0 C${l*.25} ${-w} ${l*.8} ${-w} ${l} 0 C${l*.8} ${w*.55} ${l*.25} ${w*.7} 0 0Z"/>`;
let w1='',w2='',w3='';
for(let i=9;i>=0;i--){const u=i/9,bx=672-u*44,by=440+u*150,a=-46+u*66;w1+=feather(bx,by,a,218-u*92,20-u*4);if(i<9)w2+=feather(bx-6,by+2,a-3,140-u*52,17-u*3);if(i<8)w3+=feather(bx-12,by+4,a-6,84-u*26,14-u*2)}
const both=s=>`${s}<g transform="translate(1000 0) scale(-1 1)">${s}</g>`;
const leaf=(x,y,a,l)=>feather(x,y,a,l,l*.27);
let laurel='',stem='<path d="M560 678 C660 668 748 600 792 470" fill="none" stroke-width="7"/>';
for(let i=0;i<9;i++){const u=i/8.5,x=575+Math.sin(u*1.5)*218,y=676-u*u*175-u*22,a=-18-u*62;laurel+=leaf(x,y,a-34,52)+leaf(x,y,a+38,46)}
let rays='';for(let i=0;i<34;i++){const a=i/34*Math.PI*2,l=620;rays+=`<path d="M500 470L${500+l*Math.cos(a-.024)} ${470+l*Math.sin(a-.024)}L${500+l*Math.cos(a+.024)} ${470+l*Math.sin(a+.024)}Z"/>`}
let nst='';for(let i=0;i<46;i++){const x=170+r()*660,y=215+r()*440,s=3+r()*r()*13;nst+=`<path d="M${x} ${y-s}L${x+s*.2} ${y-s*.2}L${x+s} ${y}L${x+s*.2} ${y+s*.2}L${x} ${y+s}L${x-s*.2} ${y+s*.2}L${x-s} ${y}L${x-s*.2} ${y-s*.2}Z" fill="${['#ffe7a8','#cfd9ff','#fff','#ffb35c'][i%4]}"/>`}
const crownBody='M352 590 Q500 636 648 590 L640 540 Q500 584 360 540Z';
const arches=['M364 545 C300 420 340 380 392 384 C440 390 488 420 498 396','M636 545 C700 420 660 380 608 384 C560 390 512 420 502 396','M430 562 C392 470 404 430 440 420 C470 414 492 410 500 398','M570 562 C608 470 596 430 560 420 C530 414 508 410 500 398','M500 566 L500 400'];
const cap='M372 540 C330 440 350 404 392 402 C440 404 470 424 500 420 C530 424 560 404 608 402 C650 404 670 440 628 540 Q500 580 372 540Z';
let pearls='';for(const [ax,ay,bx,by,cx,cy] of [[364,540,318,430,384,386],[636,540,682,430,616,386]])for(let i=0;i<=11;i++){const u=i/11,x=(1-u)*(1-u)*ax+2*u*(1-u)*bx+u*u*cx,y=(1-u)*(1-u)*ay+2*u*(1-u)*by+u*u*cy;pearls+=`<circle cx="${x}" cy="${y}" r="7"/>`}
for(let i=0;i<19;i++){const u=i/18,x=364+u*272,y=538+Math.sin(u*Math.PI)*28;pearls+=`<circle cx="${x}" cy="${y}" r="6.4"/>`}
const jewel=(x,y,c,s=1)=>`<path d="M${x} ${y-15*s}L${x+13*s} ${y}L${x} ${y+15*s}L${x-13*s} ${y}Z" fill="${c}"/>`;
const fl=(x,y,s=1)=>`<path transform="translate(${x} ${y}) scale(${s})" d="M0 -34C10 -20 9 -14 5 -8C12 -12 22 -14 26 -4C22 6 12 4 6 0L8 14L-8 14L-6 0C-12 4 -22 6 -26 -4C-22 -14 -12 -12 -5 -8C-9 -14 -10 -20 0 -34Z"/>`;
const CR=s=>`<g transform="translate(500 480) scale(.86) translate(-500 -462)">${s}</g>`;
const champ=t=>[...base(t),
 {t:'fill',a:20,w:4.4,len:24,h:3,shadow:0,sheen:.8,svg:`<path d="${WIN}" fill="url(#cg)"/>`},
 {t:'satin',w:4,h:3,metal:.5,shadow:0,svg:`<clipPath id="cw"><path d="${WIN}"/></clipPath><g clip-path="url(#cw)" fill="url(#rg)">${rays}</g>`},
 {t:'satin',w:3.4,h:3,sheen:1.6,shadow:2,svg:nst},
 {t:'cord',w:7,h:6,metal:1,svg:`<path d="${WIN}" fill="none" stroke="${t.edge}" stroke-width="9"/>`},
 {t:'satin',w:4.2,h:9,puff:9,metal:.75,shadow:9,svg:`<g fill="#d8962e">${both(w1)}</g>`},
 {t:'satin',w:4.2,h:9,puff:9,metal:.85,shadow:8,svg:`<g fill="#f0c25a">${both(w2)}</g>`},
 {t:'satin',w:4,h:9,puff:8,metal:.8,shadow:7,svg:`<g fill="#fff0c4">${both(w3)}</g>`},
 {t:'satin',w:4.4,h:14,puff:26,sheen:1.4,shadow:12,svg:CR(`<path d="${cap}" fill="url(#vel)"/>`)},
 {t:'metal',h:12,bevel:11,shadow:6,svg:CR(`<g fill="none" stroke="#f3bd4a" stroke-width="24" stroke-linecap="round">${arches.map(d=>`<path d="${d}"/>`).join('')}</g>`)},
 {t:'metal',h:16,bevel:16,shadow:9,svg:CR(`<path d="${crownBody}" fill="#f0b43e"/>`)},
 {t:'metal',h:8,bevel:6,shadow:4,svg:CR(`<g fill="#ffd166">${fl(500,520,1.25)}${fl(418,508,1)}${fl(582,508,1)}<circle cx="500" cy="382" r="21"/><path d="M493 362L486 322L468 330L468 306L486 312L492 288L508 288L514 312L532 306L532 330L514 322L507 362Z"/></g>`)},
 {t:'gem',h:9,bevel:7,shadow:3,svg:CR(`<g fill="#f4f1ea">${pearls}</g>`)},
 {t:'gem',h:12,bevel:9,shadow:3,svg:CR(`${jewel(500,586,'#ff1f45',1.35)}${jewel(440,580,'#2f6bff')}${jewel(560,580,'#2f6bff')}${jewel(392,568,'#19d38a',.85)}${jewel(608,568,'#19d38a',.85)}<circle cx="500" cy="382" r="11" fill="#b26bff"/><circle cx="500" cy="519" r="7" fill="#ff1f45"/><circle cx="418" cy="508" r="6" fill="#2f6bff"/><circle cx="582" cy="508" r="6" fill="#2f6bff"/><circle cx="500" cy="310" r="7" fill="#ff5a78"/>`)},
 {t:'glow',blur:9,amp:.9,svg:CR(`<g fill="#ffe9b0"><circle cx="372" cy="430" r="4"/><circle cx="606" cy="396" r="5"/><circle cx="500" cy="296" r="7"/></g>`)},
];
const D=`<radialGradient id="cg" cx="500" cy="450" r="430" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#7a1c6a"/><stop offset=".45" stop-color="#321463"/><stop offset="1" stop-color="#0d0a2c"/></radialGradient><radialGradient id="rg" cx="500" cy="470" r="410" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#ffdf8a"/><stop offset=".6" stop-color="#e0892e"/><stop offset="1" stop-color="#6a2a6e"/></radialGradient><linearGradient id="vel" x1="0" y1="400" x2="0" y2="570" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#d9204a"/><stop offset="1" stop-color="#6a0a26"/></linearGradient>`;
const suv=[
 {t:'satin',w:3.4,h:6,puff:8,sheen:1.2,shadow:9,svg:`<g transform="translate(596 560)"><path d="M-66 44 L-64 4 C-60 -6 -50 -10 -44 -12 L-34 -42 C-30 -50 -22 -52 -14 -52 L30 -52 C40 -52 46 -48 50 -40 L62 -10 C70 -6 74 0 74 8 L74 44 Z" fill="#27303d"/><path d="M-58 44h26v18h-26zM44 44h26v18h-26z" fill="#0c0f14"/></g>`},
 {t:'satin',w:3,h:3,puff:5,sheen:1.8,shadow:2,svg:`<g transform="translate(596 560)"><path d="M-28 -40 L38 -40 L50 -12 L-38 -12Z" fill="#6f8fb8"/><path d="M-22 14h50v16h-50z" fill="#d7dde6"/><path d="M-62 26h134v7h-134z" fill="#56657a"/></g>`},
 {t:'cord',w:4,h:3,metal:.6,shadow:2,svg:`<g transform="translate(596 560)" fill="none" stroke="#aab6c6" stroke-width="4"><path d="M-30 -60 L44 -60"/><path d="M-22 -60 L-22 -52"/><path d="M36 -60 L36 -52"/><path d="M24 -60 L30 -104"/><path d="M-10 -60 L-14 -92"/></g>`},
 {t:'gem',h:6,bevel:5,shadow:2,svg:`<g transform="translate(596 560)" fill="#ff2a3c"><path d="M-63 0h16v20h-16zM56 0h16v20h-16z"/></g>`},
 {t:'glow',blur:15,amp:1.5,svg:`<g transform="translate(596 560)" fill="#ff3148"><circle cx="-55" cy="10" r="10"/><circle cx="64" cy="10" r="10"/><rect x="-60" y="70" width="14" height="50"/><rect x="58" y="70" width="14" height="50"/></g>`}];
const boat=[];
const jobs=[
 {name:'c1_legend',defs:D,layers:[...champ(T.legendary),...banner('a',T.legendary,1),text(T.legendary,1,'CHAMPION',80,1),...banner('b',T.legendary,0),text(T.legendary,0,'OF THE STORM',50,1),...border(T.legendary),...stars(T.legendary),...word(T.legendary)]},
 ...[['c1_epic','epic','chaser','STORM','CHASER',88,72,{flow:9}],['c1_rare','rare','eye','TROPICS','WATCHER',78,64,{flow:12}],['c1_common','common','radar','FIRST','LOOK',88,72,{flow:14}]].map(([n,k,s,a,b,x,y,o])=>({name:n,layers:[...base(T[k]),...scene(T[k],s,o),...(k==='epic'?suv:k==='rare'?boat:[]),...banner('a',T[k],1),text(T[k],1,a,x),...banner('b',T[k],0),text(T[k],0,b,y),...border(T[k]),...stars(T[k]),...word(T[k])]}))];
const mini=(x,y,s)=>`<path d="${SH}" transform="translate(${x} ${y}) scale(${s}) translate(-500 -520)"/>`;
const slots=[[190,380],[397,380],[603,380],[810,380],[190,640],[397,640],[603,640],[810,640]];
jobs.push({name:'c1_board',vb:'0 0 1000 1000',layers:[
 {t:'twill',a:58,w:4.4,len:18,h:4,sheen:.55,jit:.1,shadow:0,svg:'<rect x="10" y="100" width="980" height="700" rx="34" fill="#262c38"/>'},
 {t:'fill',a:0,w:5,len:40,h:7,sheen:.5,shadow:7,svg:'<g fill="#1c212b"><rect x="40" y="245" width="920" height="26"/><rect x="40" y="775" width="920" height="1"/></g>'},
 {t:'satin',w:3,h:3,puff:3,sheen:.7,shadow:2,svg:`<g fill="none" stroke="#5a667a" stroke-width="5" stroke-dasharray="13 9">${slots.slice(4).map(([x,y])=>mini(x,y,.205)).join('')}</g>`},
 {t:'satin',w:4.2,h:7,puff:16,sheen:1.1,shadow:9,svg:'<g fill="#0f1420"><rect x="60" y="136" width="560" height="92" rx="8"/><rect x="650" y="136" width="290" height="92" rx="8"/></g>'},
 {t:'cord',w:7,h:6,metal:.9,shadow:4,svg:'<g fill="none" stroke="#e0aa48" stroke-width="8"><path d="M68 136H612Q620 136 620 144V220Q620 228 612 228H68Q60 228 60 220V144Q60 136 68 136Z"/><path d="M658 136H932Q940 136 940 144V220Q940 228 932 228H658Q650 228 650 220V144Q650 136 658 136Z"/></g>'},
 {t:'satin',w:3.8,h:9,puff:7,metal:.9,sheen:1.5,shadow:5,svg:'<g font-family="Slab" fill="#f3c766"><text x="340" y="203" font-size="58" letter-spacing="4" text-anchor="middle">JAY JEREMY</text></g>'},
 {t:'satin',w:3.2,h:6,puff:5,metal:.5,sheen:1.3,shadow:3,svg:'<g font-family="Slab" fill="#dfe8f2" text-anchor="middle" letter-spacing="2"><text x="795" y="176" font-size="27">MEMBER 000001</text><text x="795" y="212" font-size="23">4 OF 30 EARNED</text></g>'},
 {t:'merrow',w:7,h:14,slant:.3,metal:.3,sheen:1.1,jit:.2,shadow:0,svg:'<path d="M44 100H956A34 34 0 0 1 990 134V766A34 34 0 0 1 956 800H44A34 34 0 0 1 10 766V134A34 34 0 0 1 44 100Z" fill="none" stroke="#58657a" stroke-width="26"/>'}]});
const pick=process.argv[2];rast(pick?jobs.filter(j=>j.name.includes(pick)):jobs,+process.argv[3]||1.6);
