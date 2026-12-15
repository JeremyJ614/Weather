import { SNAP_KEY } from "./snapshot";

/**
 * Runs in the page itself, with no app code, because this page is shown when there is no network and
 * the app's scripts may not have been saved. It reads the short summary the app kept for the saved
 * place (features/offline/snapshot.ts) and writes it out as text, each part with how old it is.
 * Nothing from the saved copy is ever put in as HTML.
 */
export const READER = `(function(){
var box=document.getElementById("snap");if(!box)return;
var s;try{s=JSON.parse(localStorage.getItem(${JSON.stringify(SNAP_KEY)})||"")}catch(e){}
function el(t,txt,st){var n=document.createElement(t);if(txt!=null)n.textContent=txt;if(st)n.setAttribute("style",st);return n}
function ago(ms){var m=Math.max(1,Math.round((Date.now()-ms)/60000));if(m<60)return m+" minute"+(m===1?"":"s")+" ago";var h=Math.round(m/60);if(h<48)return h+" hour"+(h===1?"":"s")+" ago";return Math.round(h/24)+" days ago"}
function when(iso,tz){try{return new Date(iso).toLocaleTimeString("en-US",{hour:"numeric",timeZone:tz||undefined})}catch(e){return new Date(iso).toLocaleTimeString("en-US",{hour:"numeric"})}}
var card="border:1px solid var(--line,#2a2f3a);border-radius:16px;padding:14px;text-align:left;display:grid;gap:8px";
var mute="color:var(--muted,#9aa3b2);font-size:13px";
if(!s||(!s.weather&&!s.alerts)){box.appendChild(el("p","Nothing has been saved on this device yet. Open the app with a connection and your place's forecast and alerts are kept here for next time.",mute));return}
box.appendChild(el("p","Last seen for "+s.place.label,"font-weight:700;color:var(--accent,#f5c451)"));
if(s.alerts){var c=el("section",null,card);c.appendChild(el("p","Alerts, saved "+ago(s.alerts.at),"font-weight:700"));
if(s.alerts.list.length){s.alerts.list.forEach(function(a){c.appendChild(el("p",a.headline,"font-size:14px"))});c.appendChild(el("p","These were in effect when saved and may have ended or changed. Do not rely on them; use a weather radio or your phone's emergency alerts.",mute))}
else c.appendChild(el("p","None were in effect for your place when saved.",mute));box.appendChild(c)}
if(s.weather){var f=el("section",null,card);f.appendChild(el("p","Forecast, saved "+ago(s.weather.at),"font-weight:700"));
var row=el("div",null,"display:flex;gap:12px;overflow-x:auto");
s.weather.hours.forEach(function(h){var d=el("div",null,"flex:none;text-align:center;min-width:52px");d.appendChild(el("p",when(h.t,s.place.tz),mute));d.appendChild(el("p",Math.round(h.temp)+"°","font-weight:700;font-size:18px"));if(h.pop!=null&&h.pop>=20)d.appendChild(el("p",h.pop+"%",mute));row.appendChild(d)});f.appendChild(row);
s.weather.days.forEach(function(d){f.appendChild(el("p",d.name+": "+Math.round(d.temp)+"° · "+d.short+(d.pop!=null&&d.pop>=20?" · "+d.pop+"% rain":""),"font-size:14px"))});box.appendChild(f)}
})();`;
