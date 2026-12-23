// node rast.cjs spec.cjs name scale -> layers/<name>/NN.png + meta.json
const { chromium } = require('playwright'); const fs=require('fs'), path=require('path');
const F=n=>{const d='f/x';const p=fs.readdirSync(d).find(x=>x.includes(n+'-5'));const fd=path.join(d,p,'package/files');const f=fs.readdirSync(fd).filter(x=>/latin-(400|900)-normal.woff2/.test(x)&&!/ext/.test(x)).sort().pop();return fs.readFileSync(path.join(fd,f)).toString('base64')};
const fonts={Slab:'alfa-slab-one',Cinzel:'cinzel-decorative',Black:'archivo-black',Marker:'permanent-marker',Sedg:'sedgwick-ave-display',Wet:'rubik-wet-paint',Orb:'orbitron'};
const css=Object.entries(fonts).map(([k,v])=>`@font-face{font-family:${k};src:url(data:font/woff2;base64,${F(v)})}`).join('');
module.exports=async function(jobs,scale=2){
 const b=await chromium.launch();
 const q=[...jobs];
 const W=async()=>{const pg=await b.newPage({viewport:{width:1000,height:1000},deviceScaleFactor:scale});
 while(q.length){const j=q.shift();
  const dir='layers/'+j.name;fs.rmSync(dir,{recursive:true,force:true});fs.mkdirSync(dir,{recursive:true});
  await pg.setContent(`<style>${css}*{margin:0}svg{display:block}</style><span style="position:absolute;opacity:0;font-family:Slab">a</span><svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1000" viewBox="${j.vb||'-26 -4 1052 1052'}"><defs>${j.defs||''}</defs>${j.layers.map((l,i)=>`<g id="L${i}" style="display:none">${l.svg}</g>`).join('')}</svg>`);
  await pg.evaluate(async(f)=>{for(const k of f)await document.fonts.load('40px '+k);await document.fonts.ready},Object.keys(fonts));
  for(let i=0;i<j.layers.length;i++){await pg.evaluate(i=>{document.querySelectorAll('svg>g').forEach((g,k)=>g.style.display=k===i?'':'none')},i);
   await pg.screenshot({path:`${dir}/${String(i).padStart(2,'0')}.png`,omitBackground:true});
   if(['cord','merrow'].includes(j.layers[i].t))j.layers[i].pts=await pg.evaluate(i=>[...document.querySelectorAll('#L'+i+' path')].map(p=>{const L=p.getTotalLength(),m=p.getCTM(),o=[],n=Math.ceil(L/2);for(let k=0;k<=n;k++){const q=p.getPointAtLength(L*k/n).matrixTransform(m);o.push([+q.x.toFixed(2),+q.y.toFixed(2)])}return o}),i);}
  fs.writeFileSync(dir+'/meta.json',JSON.stringify(j.layers.map(({svg,...r})=>r)));
 }};
 await Promise.all([W(),W(),W()]);await b.close();
};
