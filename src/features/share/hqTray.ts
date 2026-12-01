/**
 * The high-quality share follows you (owner, Fix list #44 item 5: "I left the page and came back
 * and it wasn't loading anymore"). A plain inline script in the page shell, so it costs no
 * JavaScript bundle: while a map is being made (localStorage "sswx-hq-pending", written by the
 * share sheet), a small chip sits above the menu on every page, checks every 5 seconds, and
 * turns into "Ready, open it" when the file is done. Dismissing it clears the wait.
 */
export const hqTrayScript = `(function(){try{
var K="sswx-hq-pending",chip,t,stop=0;
function get(){try{var j=JSON.parse(localStorage.getItem(K)||"null");return j&&j.id&&Date.now()-j.at<864e5?j:null}catch(e){return null}}
function clear(){try{localStorage.removeItem(K)}catch(e){}if(chip){chip.remove();chip=null}clearInterval(t)}
function show(html,done){if(!chip){chip=document.createElement("div");chip.setAttribute("role","status");chip.style.cssText="position:fixed;left:max(12px,env(safe-area-inset-left,0px));bottom:calc(env(safe-area-inset-bottom,0px) + 92px);z-index:60;display:flex;align-items:center;gap:10px;max-width:calc(100vw - 24px);padding:10px 12px 10px 14px;border-radius:16px;border:1px solid var(--lit-line,#4a4030);background:color-mix(in srgb,var(--bg,#0b0c14) 90%,transparent);backdrop-filter:blur(10px);color:var(--text,#eee);font:600 13px/1.3 system-ui,sans-serif;box-shadow:0 8px 28px rgb(0 0 0 / .45),0 0 18px color-mix(in srgb,var(--accent,#d9b76f) 25%,transparent)";document.body.appendChild(chip)}
chip.innerHTML=html+'<button type="button" aria-label="Dismiss" style="all:unset;cursor:pointer;padding:2px 4px;opacity:.7;font-size:16px">\\u00d7</button>';
chip.lastChild.onclick=function(){clear()};if(done)clearInterval(t)}
function tick(){var j=get();if(!j){if(chip){chip.remove();chip=null}clearInterval(t);return}
fetch("/api/share/hq?id="+encodeURIComponent(j.id),{cache:"no-store"}).then(function(r){return r.ok?r.json():null}).then(function(d){if(!d||!get())return;
if(d.status==="done"&&d.url){show('<span style="width:10px;height:10px;border-radius:50%;background:#59e0a0;box-shadow:0 0 10px #59e0a0"></span><span>Your high-quality map is ready</span><a href="'+d.url+'" target="_blank" rel="noopener" style="color:var(--accent,#d9b76f);text-decoration:underline">Open</a>',1);try{localStorage.removeItem(K)}catch(e){}}
else if(d.status==="failed"){show('<span>The high-quality map couldn\\u2019t be made. Try again from Share.</span>',1);try{localStorage.removeItem(K)}catch(e){}}
else show('<span style="width:12px;height:12px;border-radius:50%;border:2px solid var(--accent,#d9b76f);border-right-color:transparent;animation:hqspin 0.9s linear infinite"></span><span>Making your high-quality map'+(d.status==="working"?'':' (queued)')+'\\u2026</span>')}).catch(function(){})}
var st=document.createElement("style");st.textContent="@keyframes hqspin{to{transform:rotate(360deg)}}";document.head.appendChild(st);
function start(){if(!get())return;tick();t=setInterval(tick,5000)}
addEventListener("storage",function(e){if(e.key===K&&e.newValue){clearInterval(t);start()}});
addEventListener("sswx-hq",function(){clearInterval(t);start()});
if(document.readyState==="complete")start();else addEventListener("load",start,{once:true});
}catch(e){}})()`;
