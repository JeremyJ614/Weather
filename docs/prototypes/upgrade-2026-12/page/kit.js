const D={},RM=matchMedia('(prefers-reduced-motion: reduce)').matches;
const $h=(s)=>{const t=document.createElement('template');t.innerHTML=s.trim();return t.content};
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),lerp=(a,b,t)=>a+(b-a)*t,TAU=Math.PI*2;
const rng=s=>()=>(s=(s*16807)%2147483647)/2147483647;
const mixc=(a,b,t)=>{const p=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)),x=p(a),y=p(b);return`rgb(${x.map((v,i)=>Math.round(lerp(v,y[i],clamp(t)))).join(',')})`};
const ramp=(st,t)=>{t=clamp(t)*(st.length-1);const i=Math.min(st.length-2,Math.floor(t));return mixc(st[i],st[i+1],t-i)};
// canvas that keeps its size and pixel density
function cv(el,h){const c=document.createElement('canvas');c.className='cv';c.style.height=h+'px';el.append(c);const x=c.getContext('2d');const o={c,x,w:0,h,fit(){const w=Math.max(10,c.clientWidth||el.clientWidth),d=Math.min(2,devicePixelRatio||1);if(w!==o.w||c.width!==Math.round(w*d)){o.w=w;c.width=Math.round(w*d);c.height=Math.round(h*d);x.setTransform(d,0,0,d,0,0);return true}return false}};o.fit();return o}
// runs only while visible; one still frame when motion is reduced
function loop(el,fn){let id=0,vis=false,dead=false,t0=0,last=0;const step=t=>{if(dead)return;if(!t0)t0=t;const s=(t-t0)/1000;if(vis&&!document.hidden){fn(s,Math.min(.05,s-last))}last=s;if(vis)id=requestAnimationFrame(step)};
 const io=new IntersectionObserver(e=>{const v=e[e.length-1].isIntersecting;if(v&&!vis){vis=true;if(RM){fn(1.2,.016)}else id=requestAnimationFrame(step)}else if(!v){vis=false;cancelAnimationFrame(id)}});io.observe(el);
 return{poke(){if(RM&&!dead)for(let i=0;i<3;i++)fn(1.2+i*.016,.016)},stop(){dead=true;cancelAnimationFrame(id);io.disconnect()}}}
const pos=(e,el)=>{const r=el.getBoundingClientRect();return[(e.clientX-r.left),(e.clientY-r.top),r.width,r.height]};
function drag(el,fn,up){let on=false;el.style.touchAction='pan-y';const d=e=>{on=true;el.setPointerCapture?.(e.pointerId);fn(e,1)},m=e=>{if(on||e.pointerType==='mouse')fn(e,on?2:0)},u=e=>{if(on){on=false;up&&up(e)}};el.addEventListener('pointerdown',d);el.addEventListener('pointermove',m);el.addEventListener('pointerup',u);el.addEventListener('pointercancel',u)}
const rr=(x,a,b,w,h,r)=>{x.beginPath();x.roundRect(a,b,w,h,r)};
const roll=(v,cls='')=>`<span class="odo ${cls}" data-v="${v}" aria-label="${v}">${String(v).split('').map(ch=>/\d/.test(ch)?`<span class="od" aria-hidden="true"><i style="--n:${ch}">${[0,1,2,3,4,5,6,7,8,9].map(n=>`<b>${n}</b>`).join('')}</i></span>`:`<span class="oc" aria-hidden="true">${ch}</span>`).join('')}</span>`;
const setRoll=(o,v)=>{v=String(v);if(v.length!==o.dataset.v.length){o.outerHTML=roll(v,[...o.classList].slice(1).join(' '));return}o.dataset.v=v;o.setAttribute('aria-label',v);[...o.children].forEach((d,i)=>{if(d.className==='od')d.firstElementChild.style.setProperty('--n',v[i]);else d.textContent=v[i]})};
