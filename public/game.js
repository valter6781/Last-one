"use strict";
// Long presses must never select text or open the copy / translate menu.
const editable = e => e.target.closest?.("input,textarea,[contenteditable=true]");
document.addEventListener("selectstart", e => { if (!editable(e)) e.preventDefault(); });
document.addEventListener("contextmenu", e => { if (!editable(e)) e.preventDefault(); });
// Stop the page from zooming on phones (double tap, pinch, focusing an input).
for (const name of ["gesturestart","gesturechange","gestureend"]) document.addEventListener(name, e => e.preventDefault(), {passive:false});
let lastTap = 0;
document.addEventListener("touchend", e => {
  const now = Date.now();
  if (now - lastTap < 320 && !e.target.closest?.("input,select,textarea")) e.preventDefault();
  lastTap = now;
}, {passive:false});
document.addEventListener("touchmove", e => { if (e.touches.length > 1 && !e.target.closest?.("#arena")) e.preventDefault(); }, {passive:false});

const byId = id => document.getElementById(id);
const canvas = byId("arena");
const arena3D = window.createArena3D?.(canvas);

const status = byId("status");
const capacity = byId("capacity");
const skill=byId("skill");
const push = byId("push");
const jump = byId("jump");
const dash = byId("dash");
const countdown = byId("countdown");
const matchStatus = byId("match-status");
let roomTiles = [], baseTimes = [], gates=[],finish=-1764,course=null;
const mode=byId("mode");
let leaving = false;
// Leave during a match: one tap on the door, then confirm (so a thumb can't quit by accident).
byId("leave-match").addEventListener("click",()=>{
  const go=()=>{ leaving=true; socket?.close(); };
  const text="Выйти из матча?";
  if(tg?.showConfirm) tg.showConfirm(text,ok=>{ if(ok) go(); }); else if(window.confirm(text)) go();
});
byId("match-invite").addEventListener("click",e=>shareInvite(e.currentTarget));
byId("leave-options").addEventListener("click",()=>{byId("options").close();leaving=true;socket?.close();});
const roundHud = byId("round-hud");
const aliveHud = byId("alive");
const clockHud = byId("round-clock");
const dangerHud = byId("tile-danger");
const skinPicker = byId("skin-picker");
const openSkins = byId("choose-skin");
byId("settings").addEventListener("click",()=>byId("options").showModal());
byId("avatar").addEventListener("click",()=>skinPicker.showModal());
openSkins.addEventListener("click", () => skinPicker.showModal());
const stick = byId("stick");
const knob = byId("knob");
const nickname=byId("nickname"), country=byId("country");
const flags={XX:"Без флага",UA:"Украина",PL:"Польша",JP:"Япония",DE:"Германия",FR:"Франция",IT:"Италия",NL:"Нидерланды",CA:"Канада",US:"США",GB:"Великобритания",BR:"Бразилия",ES:"Испания"};
for(const [key,name] of Object.entries(flags))country.add(new Option(name,key));
const firstVisit=!localStorage.getItem("last-one-nick");
// In Telegram start with the player's own first name, not "Игрок1234".
const tgName=(()=>{try{const w=window.parent!==window?window.parent:window;return (w.Telegram?.WebApp?.initDataUnsafe?.user?.first_name||"").replace(/[^\p{L}\p{N} _-]/gu,"").trim().slice(0,12);}catch{return "";}})();
const defaultNick=tgName||"Игрок"+Math.floor(1000+Math.random()*9000);
nickname.value=localStorage.getItem("last-one-nick")||defaultNick;
country.value=localStorage.getItem("last-one-country")||"XX";
// Same rule as the server: no swear words or fake staff names (look-alike letters don't help).
function rudeName(name){
  const map={a:"а",b:"в",c:"с",e:"е",h:"н",k:"к",m:"м",o:"о",0:"о",p:"р",t:"т",x:"х",y:"у",3:"з",u:"и",6:"б",ё:"е"};
  const low=name.toLowerCase();
  const plain=[...low].filter(c=>/[\p{L}\p{N}]/u.test(c)).map(c=>map[c]||c).join("");
  const latin=[...low].filter(c=>/[a-z0-9]/.test(c)).map(c=>({0:"o",1:"i",3:"e",4:"a",5:"s"})[c]||c).join("");
  const ru=["хуй","хуе","хуё","хуя","пизд","пезд","еба","ебл","ебу","ебн","бля","сука","суки","мудак","мудил","пидор","пидар","гандон","шлюх","залуп","дроч","админ","модер","поддержк","разработ"];
  const en=["fuck","fuk","shit","bitch","cunt","dick","pussy","nigg","fag","whore","slut","admin","moderator","support"];
  return ru.some(w=>plain.includes(w))||en.some(w=>latin.includes(w));
}
function profile(){
  let name=nickname.value.replace(/[^\p{L}\p{N} _-]/gu,"").replace(/\s+/g," ").trimStart().slice(0,12).trim()||defaultNick;
  if(rudeName(name)) name=defaultNick;
  const flag=country.value||"XX";
  byId("my-flag").className="flag "+flag;
  localStorage.setItem("last-one-nick",name);
  localStorage.setItem("last-one-country",flag);
  return {name,flag};
}
let identity=profile();
nickname.addEventListener("input",()=>{identity=profile()});
nickname.addEventListener("change",()=>{if(rudeName(nickname.value))toast("Такой ник нельзя",true);nickname.value=identity.name;});
country.addEventListener("change",()=>{identity=profile();country.blur();});
const params = new URLSearchParams(location.search);
// Telegram Mini App: full screen, landscape, no swipe-to-close, and rooms from ?startapp=.
const embedded = window.parent !== window;
const tgWindow = embedded ? window.parent : window;
const tg = tgWindow.Telegram?.WebApp?.initData ? tgWindow.Telegram.WebApp : null;
if (tg) {
  document.body.classList.add("telegram");
  tg.ready(); tg.expand();
  try { tg.disableVerticalSwipes?.(); } catch {}
  try { tg.requestFullscreen?.(); } catch {}
  // lockOrientation would pin whatever way the phone is held now (often upright), so leave rotation free.
  try { tg.unlockOrientation?.(); } catch {}
  tg.setHeaderColor?.("#140b2c"); tg.setBackgroundColor?.("#140b2c");
  // Keep the HUD below Telegram's own Close / menu buttons in full screen.
  const inset=()=>{
    // Inside the shell an upright (rotated) frame already sits below Telegram's buttons; a
    // landscape frame fills the screen, so the top buttons move down instead.
    let rotated=false;
    try{rotated=embedded && !!window.frameElement && window.frameElement.style.transform!=="none";}catch{}
    const top=rotated?0:(tg.safeAreaInset?.top||0)+(tg.contentSafeAreaInset?.top||0);
    document.documentElement.style.setProperty("--tg-top",top+"px");
    // Full screen in landscape: our top buttons sit in Telegram's own bar, between its
    // Close (left) and ⋯ (right) buttons, instead of below it.
    const bar=rotated?0:(tg.contentSafeAreaInset?.top||0);
    document.documentElement.classList.toggle("tg-bar",bar>=30);
    document.documentElement.style.setProperty("--tg-row",((tg.safeAreaInset?.top||0)+Math.max(3,(bar-36)/2))+"px");
  };
  window.lastOneInset=inset;
  inset();
  window.lastOneLayout?.();
  tg.onEvent?.("safeAreaChanged",()=>{inset();window.lastOneLayout?.();});tg.onEvent?.("contentSafeAreaChanged",inset);tg.onEvent?.("fullscreenChanged",inset);
  const start = tg.initDataUnsafe?.start_param || "";
  const [code, size, race] = start.split("_");
  if (/^f-[a-z0-9]{1,20}$/i.test(code || "") && !params.get("room")) {
    params.set("room", code);
    if (["4","8","20"].includes(size)) params.set("size", size);
    if (race === "race") params.set("mode", "race");
  }
}
mode.value=["race","survive","cup"].includes(params.get("mode"))?params.get("mode"):(()=>{try{const m=localStorage.getItem("last-one-mode");return m==="race"||m==="cup"?m:"survive";}catch{return "survive";}})();
const track=byId("track");
try{const t=localStorage.getItem("last-one-track");if(t!==null&&track.querySelector(`option[value="${t}"]`))track.value=t;}catch{}
track.addEventListener("change",()=>{try{localStorage.setItem("last-one-track",track.value);}catch{}});
// Room code prefix for a race on the chosen track: "run-" is track 1, "run2-"… the others.
// "🎲 Случайная" picks a track when you press Play.
function trackNow(){ const t=Number(track.value)||0; return t<0?Math.floor(Math.random()*5):t; }
function raceCode(){ const t=trackNow(); return t?"run"+(t+1)+"-":"run-"; }
const TRACK_NAMES=["Классика","Конвейеры","Мигающие плиты","Стены-толкачи","Хаос"];
function selectMode(){
  const race=mode.value==="race";
  byId("mode-name").textContent=mode.value==="cup"?"🏆 Турнир":race?"🏁 Забег":"🌋 Выживание";
  const t=Number(track.value)||0;
  byId("mode-sub").textContent=(race?(t<0?"🎲 Случайная трасса":TRACK_NAMES[t])+" · ":"")+capacity.value+" игроков · сменить ›";
  // The mode window mirrors the current choice.
  document.querySelectorAll("#mode-pick [data-mode]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.mode===mode.value)));
  document.querySelectorAll("#mode-pick [data-track]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.track===track.value)));
  document.querySelectorAll("#mode-pick [data-size]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.size===capacity.value)));
  byId("mode-pick").classList.toggle("race",race);
  byId("map-title").textContent=mode.value==="cup"?"Турнир · 3 раунда":race?"Полоса препятствий":"Три этажа";
  track.hidden=!race;
  document.querySelector(".mode").classList.toggle("race",race);
}
mode.addEventListener("change",()=>{try{localStorage.setItem("last-one-mode",mode.value);}catch{}selectMode();});
track.addEventListener("change",selectMode);
// Tap the mode card: one window with big buttons for mode, track and players.
document.querySelector("#lobby .mode").addEventListener("click",e=>{ if(e.target.closest("select"))return; window.lastOneSound?.play("click"); byId("mode-pick").showModal(); });
document.querySelectorAll("#mode-pick [data-mode]").forEach(b=>b.addEventListener("click",()=>{mode.value=b.dataset.mode;mode.dispatchEvent(new Event("change"));}));
document.querySelectorAll("#mode-pick [data-track]").forEach(b=>b.addEventListener("click",()=>{track.value=b.dataset.track;track.dispatchEvent(new Event("change"));}));
document.querySelectorAll("#mode-pick [data-size]").forEach(b=>b.addEventListener("click",()=>{capacity.value=b.dataset.size;capacity.dispatchEvent(new Event("change"));selectMode();}));
byId("mode-go").addEventListener("click",()=>{byId("mode-pick").close();byId("lobby").requestSubmit();});
selectMode();
const initialRoom = /^[a-zA-Z0-9-]{1,24}$/.test(params.get("room") || "") ?
  params.get("room") : "pub"; // "Играть" joins the shared public room with real players
if (["4", "8", "20"].includes(params.get("size"))) capacity.value = params.get("size");
let room = initialRoom;
const isFriends = () => room.startsWith("f-");
const randomCode = () => Array.from(crypto.getRandomValues(new Uint8Array(5)), n => n.toString(16).padStart(2, "0")).join("");
const coarse = matchMedia("(pointer:coarse)").matches || (navigator.maxTouchPoints>0 && Math.min(screen.width,screen.height)<900);

let socket;
let you;
let latest;
let previous;
let receivedAt = 0;
let skillCount=0;
let startCount=0;
let mapChoice=0, pendingMap=0;
let pushCount = 0;
let jumpCount = 0;
let dashCount = 0;
let pointer = null;
let touchX = 0;
let touchY = 0;
const keys = new Set();
const controls = new Set(["KeyX","KeyA", "KeyD", "KeyW", "KeyS", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space", "KeyE", "ShiftLeft", "ShiftRight"]);

// Screen-relative input, radial dead zone and immediate action delivery.
function movement() {
  const x = Number(keys.has("KeyD") || keys.has("ArrowRight")) - Number(keys.has("KeyA") || keys.has("ArrowLeft"));
  const y = Number(keys.has("KeyS") || keys.has("ArrowDown")) - Number(keys.has("KeyW") || keys.has("ArrowUp"));
  let dx = x || y ? x : touchX, dy = x || y ? y : touchY;
  const length = Math.max(1, Math.hypot(dx,dy));
  dx /= length; dy /= length;
  if (arena3D?.chase?.active) return arena3D.chase.move(dx,dy,!x && !y);
  // Three.js camera local right vector, projected onto the arena plane.
  const m = arena3D?.camera?.matrixWorld?.elements;
  if (m) {
    const n = Math.hypot(m[0],m[2]);
    if (n > 0.001) { const rx=m[0]/n, rz=m[2]/n; return [dx*rx-dy*rz,dx*rz+dy*rx]; }
  }
  return [dx,dy];
}
// ---- Local prediction: your own fighter reacts at once; the server only nudges it back. ----
let rtt = 160;
let lastPong = performance.now();
// ---- Smoothing buffer: draw the world a little in the past and glide between snapshots. ----
const TICK = 1000/30;
const shots = [];          // {tick, at, data}
const offsets = [];        // arrival time minus tick time, for the clock and the jitter
function remember(data){
  const now=performance.now();
  if(shots.length && data.tick<shots[shots.length-1].tick) shots.length=0, offsets.length=0; // new round
  if(!shots.length || data.tick>shots[shots.length-1].tick){
    shots.push({tick:data.tick,at:now,data});
    if(shots.length>40) shots.shift();
    offsets.push(now-data.tick*TICK);
    if(offsets.length>90) offsets.shift();
  }
}
function smoothed(now){
  if(shots.length<2) return null;
  const base=Math.min(...offsets), spread=Math.max(...offsets)-base;
  // Wait just long enough to cover this connection's jitter (70–350 ms).
  const delay=Math.min(350,Math.max(70,spread+40));
  const t=(now-base-delay)/TICK;
  let i=shots.length-2;
  while(i>0 && shots[i].tick>t) i--;
  const a=shots[i], b=shots[i+1];
  const alpha=Math.max(0,Math.min(1,(t-a.tick)/Math.max(1,b.tick-a.tick)));
  return {a:a.data,b:b.data,alpha};
}
const pred = {cx:0,cy:0,plift:0,dive:0,active:false,x:0,y:0,px:0,py:0,rx:0,ry:0,vx:0,vy:0,air:0,flip:false,origin:0,lift:0,fx:0,fy:-1,at:0,dash:0};
function predictionStep(x,y){
  const me = latest?.fighters?.find(f=>f.id===you);
  if(window.__noPred || !me || !me.alive || me.place || me.drop_ticks || latest.over || latest.starts_in>0 || latest.lobby){ pred.active=false; return; }
  if(!pred.active){ Object.assign(pred,{active:true,x:me.x,y:me.y,px:me.x,py:me.y,rx:0,ry:0,vx:0,vy:0,air:0}); }
  // Same movement rules as the server (5.45 on the ground, 6.85 in the air).
  const len=Math.hypot(x,y), dir=len>1?[x/len,y/len]:[x,y];
  // After a dive on the course you lie on your belly for a moment (same as the server).
  if(pred.dive>0){pred.dive--; if(latest?.race && pred.air===0){dir[0]*=.3;dir[1]*=.3;}}
  if(Math.hypot(dir[0],dir[1])>.12){const l=Math.hypot(dir[0],dir[1]);pred.fx=dir[0]/l;pred.fy=dir[1]/l;}
  const inAir=pred.air>0||(me.air||0)>0, idle=dir[0]===0&&dir[1]===0;
  const speed=(inAir?(latest?.race?5.6:6.85):5.45)*(me.slow>0?.5:me.haste>0?1.35:1), acc=inAir?(idle?.145:.35):(idle?.6:.43);
  pred.rx+=(dir[0]*speed-pred.rx)*acc; pred.ry+=(dir[1]*speed-pred.ry)*acc;
  pred.px=pred.x; pred.py=pred.y; pred.plift=pred.lift;
  // Fold server corrections in gradually instead of in visible steps.
  if(pred.cx||pred.cy){ const kx=pred.cx*.3, ky=pred.cy*.3; pred.x+=kx; pred.y+=ky; pred.cx-=kx; pred.cy-=ky; if(Math.abs(pred.cx)+Math.abs(pred.cy)<.05){pred.cx=pred.cy=0;} }
  pred.x+=pred.rx+pred.vx; pred.y+=pred.ry+pred.vy;
  // Conveyor belts carry you (the server does the same).
  if(latest?.race && pred.air===0) for(const g of gates) if(g.kind==="belt" && Math.abs(pred.x-(g.x||0))<=g.span && Math.abs(pred.y-g.z)<=g.height){ pred.x+=g.accel||0; pred.y+=g.speed; }
  // Rails on the course are solid: don't predict running through them.
  if(course) for(const w of course.walls){
    const hx=w.w/2+16, hy=w.d/2+16, dx=pred.x-w.x, dy=pred.y-w.y;
    if(Math.abs(dx)<hx && Math.abs(dy)<hy){ const px=hx-Math.abs(dx), py=hy-Math.abs(dy);
      if(px<py){pred.x+=px*Math.sign(dx);pred.vx=0;} else {pred.y+=py*Math.sign(dy);pred.vy=0;} }
  }
  pred.vx*=.87; pred.vy*=.87;
  if(pred.air>0) pred.air--;
  if(pred.air===0) pred.flip=false;
  pred.lift=pred.air<=0?0:pred.flip?Math.sin(Math.PI*pred.air/30)*74+pred.air/30*pred.origin:Math.sin(Math.PI*pred.air/24)*66;
  pred.at=performance.now();
}
function predictionCorrect(me,before){
  if(!pred.active||!me)return;
  // Where the server will have us "now": its last position pushed forward by half the round trip.
  const lag=Math.min(12,Math.max(1,rtt/2/33.3+1));
  const steps=before?Math.max(1,(latest?.tick??0)-(previous?.tick??0)):1;
  const vx=before?(me.x-before.x)/steps:0, vy=before?(me.y-before.y)/steps:0;
  const tx=me.x+vx*lag, ty=me.y+vy*lag;
  const ex=tx-pred.x, ey=ty-pred.y, err=Math.hypot(ex,ey);
  // Pushes, hits and falls come from the server; big gaps snap, small ones blend in.
  const hit=(me.hit_flash||0)>0;
  if(err>70){pred.x=tx;pred.y=ty;pred.px=tx;pred.py=ty;pred.vx=pred.vy=0;pred.cx=pred.cy=0;}
  else{const k=hit?.7:.35;pred.cx=ex*k;pred.cy=ey*k;}
}
setInterval(()=>{ if(socket?.readyState===WebSocket.OPEN) socket.send(JSON.stringify({ping:performance.now()})); },2000);
function sendInput() {
  if (socket?.readyState !== WebSocket.OPEN || socket.bufferedAmount > 1024) return;
  const [x,y] = movement();
  socket.send(JSON.stringify({x,y,skill:skillCount,push:pushCount,jump:jumpCount,dash:dashCount,start:startCount,map:mapChoice}));
}
const prefsKey="last-one-touch-v5";
const zone=byId("pad-zone");
// On phones the left half moves (joystick appears under the thumb), the right half turns the camera.
const defaults={mode:coarse?"float":"fixed",right:false,size:100,fade:5,speed:100};
let prefs={...defaults};
try{Object.assign(prefs,JSON.parse(localStorage.getItem(prefsKey)));}catch{}
let origin=null;
function configureTouch(){
  resetControls();
  for(const k of Object.keys(defaults)){
    const field=byId("pad-"+k);
    if(k==="right")field.checked=prefs[k];
    else field.value=prefs[k];
    if(field.type==="range"){
      prefs[k]=Number(field.value);
      field.parentElement.querySelector("output").textContent=field.value+"%";
    }
  }
  document.body.dataset.pad=prefs.mode;
  document.body.classList.toggle("right-hand",prefs.right);
  document.body.style.setProperty("--pad-size",prefs.size/100);
  document.body.style.setProperty("--pad-alpha",1-prefs.fade/100);
  if(arena3D?.chase)arena3D.chase.touchSpeed=prefs.speed/100;
  byId("pad-help").textContent=({fixed:"Веди джойстик от центра.",float:"Коснись нижней части экрана со стороны движения и веди палец.",arrows:"Удерживай стрелку. Между стрелками можно двигаться по диагонали."})[prefs.mode]+" На другой стороне веди пальцем для поворота камеры за спиной.";
  localStorage.setItem(prefsKey,JSON.stringify(prefs));
}
for(const k of Object.keys(defaults)){
  byId("pad-"+k).oninput=e=>{
    prefs[k]=k==="right"?e.target.checked:e.target.value;
    configureTouch();
  };
}
byId("pad-reset").onclick=()=>{prefs={...defaults};configureTouch();};
// How strongly the camera turns by itself when you run sideways (Roblox-style follow).
const followStrength=[0,.9,1.8];
const followSelect=byId("cam-follow");
// Stumble Guys style by default: the camera only turns when you swipe it.
const followKey="last-one-cam-follow-v2";
let followLevel=0;
try{const v=Number(localStorage.getItem(followKey));if([0,1,2].includes(v)&&localStorage.getItem(followKey)!==null)followLevel=v;}catch{}
followSelect.value=String(followLevel);
const applyFollow=()=>{if(arena3D?.chase)arena3D.chase.follow=followStrength[followLevel];};
applyFollow();
followSelect.addEventListener("change",()=>{followLevel=Number(followSelect.value);applyFollow();try{localStorage.setItem(followKey,String(followLevel));}catch{}});
// Ready-made control schemes: movement style, button size and camera in one tap.
const presets={
  stumble:{pad:{mode:"float",size:110,fade:5,speed:110},camera:"chase",follow:0},
  easy:{pad:{mode:"float",size:115,fade:5,speed:100},camera:"chase",follow:1},
  classic:{pad:{mode:"float",size:105,fade:5,speed:120},camera:"chase",follow:0},
  stick:{pad:{mode:"fixed",size:115,fade:0,speed:100},camera:"chase",follow:1},
  arrows:{pad:{mode:"arrows",size:115,fade:0,speed:100},camera:"chase",follow:1},
};
function applyPreset(name){
  const p=presets[name];if(!p)return;
  Object.assign(prefs,p.pad,{preset:name});
  if(p.follow!==undefined){followLevel=p.follow;followSelect.value=String(followLevel);applyFollow();try{localStorage.setItem(followKey,String(followLevel));}catch{}}
  configureTouch();
  window.dispatchEvent(new CustomEvent("last-one-camera",{detail:p.camera}));
  markPreset();
}
function markPreset(){
  document.querySelectorAll("#presets [data-preset]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.preset===prefs.preset)));
}
document.querySelectorAll("#presets [data-preset]").forEach(b=>b.addEventListener("click",()=>applyPreset(b.dataset.preset)));
// Phones start with the easy scheme: no camera swiping needed.
if(coarse && !prefs.preset) setTimeout(()=>applyPreset("stumble"),0); else markPreset();
byId("match-settings").onclick=()=>{resetControls();byId("options").showModal();byId("touch-panel").scrollIntoView({block:"nearest"});};
function updateTouch(event) {
  const rect=stick.getBoundingClientRect();
  const radius=Math.max(1,(rect.width-knob.offsetWidth)/2);
  const [x,y]=window.lastOneLocal?.(event.clientX-(origin?.x??(rect.left+rect.width/2)),event.clientY-(origin?.y??(rect.top+rect.height/2)))
    ??[event.clientX-(origin?.x??(rect.left+rect.width/2)),event.clientY-(origin?.y??(rect.top+rect.height/2))];
  const length=Math.hypot(x,y);
  if(prefs.mode==="arrows"){
    const angle=Math.round(Math.atan2(y,x)*4/Math.PI)*Math.PI/4;
    const active=length>radius*.18;
    touchX=active?Math.round(Math.cos(angle)):0;
    touchY=active?Math.round(Math.sin(angle)):0;
    [...byId("arrows").children].forEach((n,i)=>n.classList.toggle("lit",[-touchY,-touchX,touchX,touchY][i]>0));
  }else{
    const strength=Math.max(0,(Math.min(1,length/radius)-.12)/.88);
    touchX=length?x/length*strength:0;
    touchY=length?y/length*strength:0;
    knob.style.transform="translate("+touchX*radius+"px,"+touchY*radius+"px)";
  }
  sendInput();
}
function releaseStick(event){
  if(event && event.pointerId!==pointer)return;
  const old=pointer;pointer=null;origin=null;
  touchX=touchY=0;knob.style.transform="";stick.style.transform="";
  byId("arrows").querySelectorAll(".lit").forEach(n=>n.classList.remove("lit"));
  for(const el of [stick,zone])if(old!==null && el.hasPointerCapture(old))el.releasePointerCapture(old);
  sendInput();
}
const queued=new Map();
function resetControls(){queued.clear();keys.clear();releaseStick();}
for(const el of [stick,zone]){
  el.addEventListener("pointerdown",event=>{
    if(pointer!==null || event.button!==0)return;
    event.preventDefault();pointer=event.pointerId;
    el.setPointerCapture(pointer);
    if(prefs.mode==="float"){
      const r=stick.getBoundingClientRect();
      origin={x:event.clientX,y:event.clientY};
      const [ox,oy]=window.lastOneLocal?.(origin.x-r.left-r.width/2,origin.y-r.top-r.height/2)??[origin.x-r.left-r.width/2,origin.y-r.top-r.height/2];
      stick.style.transform="translate("+ox+"px,"+oy+"px)";
    }
    updateTouch(event);
  });
  el.addEventListener("pointermove",event=>{if(event.pointerId===pointer)updateTouch(event);});
  for(const name of ["pointerup","pointercancel","lostpointercapture"])el.addEventListener(name,releaseStick);
}
window.addEventListener("resize",resetControls);
configureTouch();
// Keep iOS from turning a second finger into a pinch/zoom gesture that cancels the stick.
for(const el of [stick,zone,...document.querySelectorAll(".match-controls .actions button")]){
  el.addEventListener("touchstart",e=>e.preventDefault(),{passive:false});
  el.addEventListener("touchmove",e=>e.preventDefault(),{passive:false});
}
function ability(button) {
  if(socket?.readyState !== WebSocket.OPEN || !latest || latest.over || latest.starts_in) return;
  if(button.disabled){
    if(button===skill)return;
    const me=latest.fighters.find(f=>f.id===you);
    const ticks=button===jump?me?.air:button===push?me?.cooldown:me?.dash_cooldown;
    if(button!==jump && me?.alive && ticks>0 && ticks<=4) queued.set(button,performance.now()+160);
    return;
  }
  if (button === skill) skillCount++;
  if (button === push) pushCount++;
  const sfx=window.lastOneSound;
  if (button === push) sfx?.play("push");
  if (button === dash && !(latest?.fighters?.find(f=>f.id===you)?.dash_cooldown>0)) sfx?.play("dive");
  if (button === jump) sfx?.play(pred.active && pred.air>0 && !pred.flip ? "flip" : "jump");
  if (button === jump) {
    jumpCount++;
    // Show the hop (and the second hop) at once instead of waiting for the server.
    if(pred.active && pred.air===0) { pred.air=24; pred.flip=false; }
    else if(pred.active && !pred.flip) { pred.flip=true; pred.air=30; pred.origin=pred.lift||0; }
  }
  if (button === push) { if(pred.active){ pred.vx+=pred.fx*2.5; pred.vy+=pred.fy*2.5; } }
  if (button === dash) {
    dashCount++;
    // Only predict the dive when the server will allow it (no cooldown), so you don't snap back.
    const me=latest?.fighters?.find(f=>f.id===you);
    if(pred.active && !(me?.dash_cooldown>0)){ pred.vx+=pred.fx*14; pred.vy+=pred.fy*14; pred.dive=14; }
  }
  sendInput();
}
for (const button of [push,jump,dash,skill]) {
  button.addEventListener("pointerdown",event=>{ if(event.button!==0)return; event.preventDefault(); ability(button); });
  button.addEventListener("click",event=>{ if(event.detail===0) ability(button); });
}
window.addEventListener("keydown", event => {
  if (byId("options").open || !controls.has(event.code) || event.target.closest?.("select, input, textarea, [contenteditable=true]") || !document.body.classList.contains("in-match")) return;
  event.preventDefault();
  if (event.repeat) return;
  if (event.code === "Space") ability(jump);
  else if (event.code === "KeyX") ability(skill);
  else if (event.code === "KeyE") ability(push);
  else if (event.code.startsWith("Shift")) ability(dash);
  else { keys.add(event.code); sendInput(); }
});
window.addEventListener("keyup", event => { if(keys.delete(event.code)) sendInput(); });
window.addEventListener("blur",resetControls);
window.addEventListener("pagehide",resetControls);
document.addEventListener("visibilitychange",()=>{if(document.hidden) resetControls();});
setInterval(()=>{ sendInput(); },1000/30);
// Your own runner is simulated in fixed 30 Hz steps from the frame loop (timers stutter in WebViews),
// and drawn smoothly between steps.
let predClock=0;
function stepPrediction(now){
  if(socket?.readyState!==WebSocket.OPEN){predClock=now;return 0;}
  if(!predClock||now-predClock>250)predClock=now-1000/30;
  let n=0;
  while(now-predClock>=1000/30 && n<6){ const [x,y]=movement(); predictionStep(x,y); predClock+=1000/30; n++; }
  return Math.max(0,Math.min(1,(now-predClock)/(1000/30)));
}

// Sound effects from what happened between two snapshots.
let lastBeep=-1,myTile=-1;
function sounds(data,me,was,prev){
  const sfx=window.lastOneSound; if(!sfx) return;
  sfx.scene(data.lobby?"menu":data.over?"results":data.race?"race"+((data.track||0)+1):"survive");
  const s=data.starts_in>0?Math.ceil(data.starts_in/30):0;
  if(s!==lastBeep){ if(s>0&&s<=3) sfx.play("beep"); else if(s===0&&lastBeep>0) sfx.play("go"); lastBeep=s; }
  if(!me||!was) return;
  const respawned=data.race && !(was.shield>0) && me.shield>=55;
  if((was.air||0)>0 && !(me.air>0) && me.alive && !respawned) sfx.play("land");
  if(!(was.hit_flash>0) && me.hit_flash>0 && !(me.shield>0)) sfx.play("hit");
  // Race: sinking into the lava, then the respawn chime.
  if(data.race && !((was.elevation||0)<0) && (me.elevation||0)<0) sfx.play("drop");
  if(respawned) sfx.play("respawn");
  if((me.layer||0)>(was.layer||0)) sfx.play("drop");
  if(was.alive && !me.alive && !data.over) sfx.play("lava");
  // Crossing the line: the fanfare is for first place only; others get a short chime.
  if(!was.place && me.place) sfx.play(me.place===1?"win":"finish");
  if(prev && !prev.over && data.over && !(data.race && me.place)) sfx.play(data.winner===you?"win":"lose");
  // Your own tile starting to crack.
  if(!data.race && me.alive && data.tiles){
    const i=data.tiles.findIndex(t=>(t.layer||0)===(me.layer||0) && t.falls_at>data.tick && t.falls_at-data.tick<=36 &&
      Math.abs(t.x-me.x)<36.4 && Math.abs(t.y-me.y)+Math.abs(t.x-me.x)/Math.sqrt(3)<=42);
    if(i>=0 && i!==myTile) sfx.play("crack");
    myTile=i;
  }
}
// First launch: three short tips (once).
(()=>{
  try{ if(localStorage.getItem("last-one-tips")) return; }catch{ return; }
  if(isFriends() && firstVisit) return; // the invite card comes first
  const tips=[
    ["🕹️","Как играть","Левый палец — бег (джойстик где коснёшься). Справа: «Прыжок» (два раза — сальто), «Нырок» и приём твоего бойца (у каждого свой: огонь, таран, паутина…)."],
    ["👆","Камера","Веди пальцем по правой половине экрана влево или вправо — камера повернётся. В забеге она сама встаёт за спину."],
    ["🔥","Выживание","Плитка под тобой загорается и падает. Не стой на месте, сталкивай соперников в лаву — последний на поле побеждает."],
    ["🏁","Забег и Турнир","В забеге прыгай через лаву и барьеры. Наступи на зелёную плиту «Сохранение» — после падения вернёшься на неё. Сорвался — жми прыжок, пока тонешь! В турнире 3 раунда: пройди квалификацию и выиграй финал."],
  ];
  let i=0;
  const wrap=document.createElement("div");wrap.className="tips";
  const card=document.createElement("div");card.className="tips-card";wrap.append(card);
  const show=()=>{
    const [icon,title,text]=tips[i];
    card.innerHTML="";
    const big=document.createElement("div");big.className="big";big.textContent=icon;
    const h=document.createElement("h2");h.textContent=title;
    const p=document.createElement("p");p.textContent=text;
    const dots=document.createElement("div");dots.className="tips-dots";dots.textContent=tips.map((_,k)=>k===i?"●":"○").join("");
    const b=document.createElement("button");b.type="button";b.textContent=i<tips.length-1?"Дальше":"Понятно!";
    b.onclick=()=>{ if(++i<tips.length) show(); else { wrap.remove(); try{localStorage.setItem("last-one-tips","1");}catch{} } };
    card.append(big,h,p,dots,b);
  };
  show();
  setTimeout(()=>document.body.append(wrap),400);
})();
// Kill feed ("Mochi столкнул Rin") and the final-three moment in survival.
const feedBox=document.createElement("div");feedBox.id="feed";document.body.append(feedBox);
let feedKey="",finalShown=false;
function feedAndFinal(data){
  const name=id=>data.fighters.find(f=>f.id===id)?.name||"Игрок";
  const items=(data.feed||[]).slice(-4);
  const key=items.map(e=>e.join(",")).join(";");
  if(key!==feedKey){
    feedKey=key;
    feedBox.replaceChildren(...items.map(([by,victim,lava])=>{
      const d=document.createElement("div");
      d.className=(by===you?"mine ":"")+(victim===you?"me ":"");
      d.textContent=(lava?"🔥 ":"👊 ")+name(by)+" столкнул "+name(victim);
      return d;
    }));
    const last=items[items.length-1];
    if(last && last[0]===you) window.lastOneSound?.play("knock");
  }
  feedBox.hidden=!document.body.classList.contains("in-match")||!items.length;
  if(data.tick<30) finalShown=false;
  const alive=data.fighters.filter(f=>f.alive).length;
  const final=!data.race && !data.over && !data.starts_in && alive<=3 && alive>1 && data.fighters.length>=4;
  if(final && !finalShown){ finalShown=true; toast("🔥 Осталось трое!"); window.lastOneSound?.play("go"); }
  window.lastOneSound?.intense?.(final);
}
// Results screen: places for everyone, your XP and coins for the round.
const deaths=new Map();let lastTick=0,shown=false,seasonBefore=null,seasonAsked=false;
const resultsBox=byId("results");
byId("results-ok").addEventListener("click",e=>{resultsBox.hidden=true;e.currentTarget.blur();});
async function seasonNow(){
  try{const r=await fetch("/season",{cache:"no-store",headers:{"x-player":localStorage.getItem("last-one-player")||""}});return r.ok?(await r.json()).me:null;}catch{return null;}
}
function results(data){
  if(data.tick<lastTick){deaths.clear();seasonAsked=false;}
  lastTick=data.tick;
  if(data.lobby) return;
  const live=!data.over && !(data.starts_in>0);
  if(live && !seasonAsked){seasonAsked=true;seasonNow().then(me=>{if(me)seasonBefore=me;});}
  for(const f of data.fighters) if(!f.alive && !deaths.has(f.id)) deaths.set(f.id,data.tick);
  if(live && shown && data.tick>15){resultsBox.hidden=true;shown=false;}
  if(!data.over || shown) return;
  shown=true;
  const list=[...data.fighters];
  if(data.race) list.sort((a,b)=>(a.place||99)-(b.place||99) || a.y-b.y);
  else list.sort((a,b)=>(b.id===data.winner)-(a.id===data.winner) || (b.alive-a.alive) || (deaths.get(b.id)??1e9)-(deaths.get(a.id)??1e9));
  const mine=list.findIndex(f=>f.id===you)+1;
  const meF=data.fighters.find(f=>f.id===you);
  byId("results-title").textContent=data.cup
    ? (data.cup_champion===you?"🏆 Ты чемпион турнира!":data.cup_champion!=null?"Турнир окончен · чемпион "+(data.fighters.find(f=>f.id===data.cup_champion)?.name||""):(data.cup_out||[]).includes(you)?"Ты выбыл из турнира":"✅ Ты прошёл в "+(data.cup_round===1?"полуфинал":"финал")+"!")
    : data.winner===you?"🏆 Победа!":data.race&&meF&&!meF.place?"Не финишировал":mine?("Место "+mine+" из "+list.length):"Раунд окончен";
  clearTimeout(results.timer); results.timer=setTimeout(()=>{resultsBox.hidden=true;},9000);
  const ol=byId("results-list");ol.replaceChildren();
  const top=list.slice(0,8);
  if(mine>8) top[7]=list[mine-1];
  top.forEach((f,j)=>{ const i=list.indexOf(f);
    const li=document.createElement("li");if(f.id===you)li.className="me";
    const flag=document.createElement("i");flag.className="flag "+(f.flag||"XX");
    const name=document.createElement("span");name.textContent=f.name||"Игрок";
    const tag=document.createElement("b");tag.textContent=i===0&&(data.winner===f.id||f.place===1)&&(!data.cup||data.cup_champion===f.id)?"🏆":data.race&&!f.place?"—":(i+1)+"";
    li.append(tag,flag,name);ol.append(li);
  });
  const reward=byId("results-reward");reward.textContent="";
  resultsBox.hidden=false;
  // The server writes this round into your history: show what it gave.
  const start=Date.now();
  const ask=()=>seasonNow().then(me=>{
    const row=me?.history?.[0];
    const fresh=row && me.rounds>(seasonBefore?.rounds??-1);
    if(!fresh){ if(Date.now()-start<6000) setTimeout(ask,700); return; }
    const t=row.time?(" · ⏱ "+Math.floor(row.time/1800)+":"+String(Math.floor(row.time/30)%60).padStart(2,"0")+"."+Math.floor(row.time%30/3)):"";
    const kn=data.fighters.find(f=>f.id===you)?.knocks||0;
    reward.textContent="+"+row.xp+" XP  ·  +"+((row.win?50:10)+5*kn)+" 🪙"+(kn?"  ·  👊 "+kn:"")+t+(row.record?"  🔥 Новый рекорд!":"");
    seasonBefore=me;
  });
  setTimeout(ask,500);
}
// Tap the dark area around a dialog to close it.
document.addEventListener("click",e=>{
  const d=e.target;
  if(!(d instanceof HTMLDialogElement) || !d.open) return;
  const r=d.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom) d.close();
});
function inviteUrl(){
  const url = new URL(location.href);
  url.search = new URLSearchParams({room, size: capacity.value,mode:latest?.race?"race":mode.value});
  return url.href;
}
async function shareInvite(button){
  const href=inviteUrl();
  if(tg){
    // Inside Telegram: share a link that opens the game straight in Telegram if the bot is known.
    // With the bot configured on the server, friends get a t.me link that opens the room in Telegram.
    const bot=await fetch("/telegram/info").then(r=>r.json()).then(d=>d.bot).catch(()=>null);
    const payload=[room,capacity.value,mode.value==="race"?"race":""].filter(Boolean).join("_");
    const link=bot ? `https://t.me/${bot}?start=${payload}` : href;
    const text="Заходи ко мне в LAST ONE!";
    if(!(embedded && window.parent.lastOneShare?.(link,text)))
      tg.openTelegramLink("https://t.me/share/url?url="+encodeURIComponent(link)+"&text="+encodeURIComponent(text));
    return;
  }
  if(navigator.share && coarse){
    try{await navigator.share({title:"LAST ONE",text:"Заходи ко мне в LAST ONE!",url:href});return;}
    catch(e){if(e?.name==="AbortError")return;}
  }
  try{
    await navigator.clipboard.writeText(href);
    const old=button.textContent;button.textContent="Ссылка скопирована";
    setTimeout(()=>button.textContent=old,1800);
  }catch{window.prompt("Ссылка для друзей",href);}
}
byId("friends-share").addEventListener("click",e=>shareInvite(e.currentTarget));
byId("friends-start").addEventListener("click",()=>{startCount++;sendInput();});
byId("friends-leave").addEventListener("click",()=>{leaving=true;socket?.close();});
document.querySelectorAll("#map-pick [data-map]").forEach(b=>b.addEventListener("click",()=>{mapChoice=Number(b.dataset.map);if(mapChoice>=2 && !b.closest("#track-pick"))mapChoice=2+(latest?.track||0);sendInput();}));
// "Друзья" in the menu opens a private room right away; the host presses Start when everyone is in.
byId("invite").addEventListener("click", () => {
  if(socket && socket.readyState < WebSocket.CLOSING) return;
  if(!isFriends()) room="f-"+randomCode();
  // Open the room on the map chosen in the menu (race + track, or the three floors).
  pendingMap=mode.value==="race"?2+trackNow():1;
  // Keep the room in the address, so a reload brings the host back into it.
  try{const u=new URL(location.href);u.searchParams.set("room",room);u.searchParams.set("size",capacity.value);history.replaceState(null,"",u);}catch{}
  byId("lobby").requestSubmit();
});
byId("lobby").addEventListener("submit", event => {
  event.preventDefault();
  if (socket && socket.readyState < WebSocket.CLOSING) return;
  document.activeElement?.blur();
  goLandscape();
  resetControls();
  latest = previous = undefined;

  you = undefined;
  skillCount = pushCount = jumpCount = dashCount = startCount = mapChoice = 0;
  seenFriends = 0;
  roomTiles = [];
  leaving = false;
  byId("alive").textContent = "";
  status.textContent = "Подключение…";
  mode.disabled=capacity.disabled=track.disabled = true;
  openSkins.disabled = true;
  byId("lobby").querySelector("button[type=submit]").disabled = true;
  const protocol = location.protocol === "https:" ? "wss:" : "ws:";
  const profileData=new URLSearchParams({...profile(),skin:String(skin),guest:localStorage.getItem("last-one-player")||""});
  socket = new WebSocket(`${protocol}//${location.host}/ws/${capacity.value}/${isFriends()?room:mode.value==="race"?raceCode()+room.slice(0,20):mode.value==="cup"?"cup-"+room.slice(0,20):room}?${profileData}`);
  lastPong = performance.now();
  let serverError = "";
  socket.addEventListener("message", event => {
    const data = JSON.parse(event.data);
    if (data.error) {
      serverError = data.error;
      status.textContent = serverError;
    } else if (data.pong !== undefined) {
      rtt = rtt*.7 + (performance.now()-data.pong)*.3;
      lastPong = performance.now();
    } else if (data.you !== undefined) {
      you = data.you;
    } else if (data.tiles && !data.fighters) {
      roomTiles = data.tiles;gates=data.gates||[];finish=data.finish??-1764;course=data.course||null;
      baseTimes = roomTiles.map(t=>t.falls_at);
    } else if (data.fighters) {
      // Rebuild every deadline from the map each frame: floor 0 is fixed, lower floors count
      // from the moment someone reached them, and armed tiles come from "breaking".
      // Nothing carries over from a previous round.
      for(const [i,t] of roomTiles.entries()){
        const layer=t.layer||0, begun=data.floors?.[layer];
        t.falls_at = !layer ? baseTimes[i] : begun==null ? Infinity : begun+(t.rel||0);
      }
      for(const [i,deadline] of data.breaking||[]) if(roomTiles[i])roomTiles[i].falls_at=deadline;
      data.tiles ??= roomTiles;
      document.body.classList.add("in-match");document.body.classList.toggle("race-match",Boolean(data.race));
      const before = latest?.fighters?.find(f => f.id === you);
      previous = latest && data.tick >= latest.tick ? latest : null;
      latest = data;
      receivedAt = performance.now();
      remember(data);
      predictionCorrect(data.fighters.find(f=>f.id===you), previous?.fighters?.find(f=>f.id===you));
      const player = data.fighters.find(fighter => fighter.id === you);
      if (player && before && !data.race) {
        if ((player.layer||0) > (before.layer||0)) toast("⬇ Этаж "+((player.layer||0)+1)+" · "+["Кристалл","Лёд","Магма"][player.layer||0]);
        else if (before.alive && !player.alive && !data.over) toast("🔥 Ты упал в лаву",true);
      }
      sounds(data,player,before,previous);
      feedAndFinal(data);
      results(data);
      updateRoundHud(data,player);
      if(player?.alive && !data.starts_in && !data.lobby && data.tick>20) cameraTip();
      if (player) showFighter(player.skin ?? skin);
      { const mv=window.lastOneMoves?.fx?.[window.lastOneMoves.map[player?.skin??skin]??0]; if(mv && push.dataset.icon!==mv.icon){ push.dataset.icon=mv.icon; push.classList.toggle("long",mv.name.length>7); } }
      const waiting = data.starts_in > 0;
      updateFriends(data);
      const finished=Boolean(player?.place);
      document.body.classList.toggle("finished",finished);
      // Out of the round (fell, or waiting for the next one): hide the controls while you watch.
      document.body.classList.toggle("spectating",Boolean(player && !player.alive && !data.over && !data.race));
      skill.hidden=!player?.skill;
      skill.disabled=!player?.skill || waiting || finished || !player?.alive || data.over || player.recharge>0 || player.drop_ticks>0;
      if(!skill.hidden){
        const title=["","Щит","Волна","Телепорт"][player.skill]+(player.recharge?" "+Math.ceil(player.recharge/30)+" с":"");
        if(skill.textContent!==title)skill.textContent=title;
      }
      const humans = data.fighters.filter(fighter => !fighter.bot).length;
      const seconds = Math.ceil(data.starts_in / 30);
      if ((data.over || finished || !player?.alive) && (keys.size || pointer !== null)) resetControls();
      countdown.hidden = !waiting || Boolean(data.lobby);
      if (waiting && countdown.textContent !== String(seconds)) countdown.textContent = seconds;
      const message = data.lobby
        ? (data.host===you ? `Друзей в комнате: ${humans}. Жми «Старт», когда все зайдут.` : `В комнате: ${humans}. Ждём, когда хост нажмёт «Старт».`)
        : waiting
        ? (data.public ? "Поиск игроков…" : `Ожидание старта · Игроки: ${humans} · Боты: ${data.fighters.length - humans}`)
        : finished ? "Финиш! Место "+player.place+" из "+(isFriends()?data.fighters.length:data.capacity)+(data.over?"":" · До конца "+Math.ceil((data.finish_at-data.tick)/30)+" с")
        : data.race && data.over ? "Забег окончен"
        : data.over
        ? (data.winner === you ? "Ты последний! Победа." : data.winner == null ? "Ничья." : "Матч завершён.")
        : player?.alive ? "Уходи с треснувших плиток. Выталкивай соперников в лаву." : isFriends() ? "Ждём, пока хост начнёт следующий раунд." : data.cup && (data.cup_out||[]).includes(you) ? "Ты выбыл из турнира — смотри, кто станет чемпионом." : "Ты выбыл — следующий раунд начнётся сам.";
      if (status.textContent !== message) status.textContent = message;
      matchStatus.hidden = !waiting && !finished && !data.over && Boolean(player?.alive);
      if (!matchStatus.hidden && matchStatus.textContent !== message) matchStatus.textContent = message;
      jump.disabled = waiting || finished || data.over || !player?.alive || Boolean(player.flip || player.drop_ticks);
      const extra=Boolean(player?.air && !player.flip && player.alive && !data.over);
      jump.classList.toggle("extra",extra);
      const jumpLabel=extra?"Сальто ×2":player?.flip?"В полёте":"Прыжок";
      if(jump.textContent!==jumpLabel)jump.textContent=jumpLabel;
      push.disabled = waiting || finished || data.over || !player?.alive || player.cooldown > 0;
      dash.disabled = waiting || finished || data.over || !player?.alive || player.dash_cooldown > 0;
      for(const [button,deadline] of queued){
        if(performance.now()>deadline || waiting || !player?.alive || data.over) queued.delete(button);
        else if(!button.disabled) {queued.delete(button); ability(button);}
      }
      for (const [button, label, ticks] of [[push, window.lastOneMoves?.fx?.[window.lastOneMoves.map[player?.skin??skin]??0]?.name||"Толчок", player?.cooldown], [dash, "Нырок", player?.dash_cooldown]]) {
        const title = ticks > 0 && !waiting && !data.over && player?.alive ? `${label} · ${Math.ceil(ticks / 30)} с` : label;
        if (button.textContent !== title) button.textContent = title;
      }
    }
  });
  socket.addEventListener("close", () => {
    resetControls();
    document.body.classList.remove("in-match","finished","friends-lobby");feedBox.hidden=true;feedKey="";byId("toast").hidden=true;window.lastOneSound?.scene("menu");byId("results").hidden=true;
    matchStatus.hidden = true;
    // A match toast (like the camera tip) must not linger over the menu.
    byId("toast").hidden = true;
    status.textContent = leaving ? "" : serverError || "Связь потеряна. Нажми «Играть», чтобы вернуться.";
    latest = previous = you = undefined;
    mode.disabled=capacity.disabled=track.disabled = false;
    window.dispatchEvent(new Event("lobby-return"));
    openSkins.disabled = false;
    byId("lobby").querySelector("button[type=submit]").disabled = false;
    countdown.hidden = true;
    roundHud.hidden = true;
    byId("friends-panel").hidden = true;
    pendingMap=0;
    if(isFriends() && leaving){ room="pub"; try{const u=new URL(location.href);u.searchParams.delete("room");history.replaceState(null,"",u);}catch{} }
    showFighter(skin);
    push.disabled = jump.disabled = dash.disabled = true;
  });
});


let seenFriends=0;
function toast(text,bad=false,ms=2600){
  const t=byId("toast");t.textContent=text;t.hidden=false;t.classList.toggle("bad",bad);
  clearTimeout(toast.timer);toast.timer=setTimeout(()=>t.hidden=true,ms);
}
// First match on a phone: explain the second-finger camera once.
let cameraTipShown=false;
function cameraTip(){
  if(cameraTipShown||!coarse)return;
  cameraTipShown=true;
  try{ if(localStorage.getItem("last-one-camera-tip"))return; localStorage.setItem("last-one-camera-tip","1"); }catch{}
  toast("👉 Веди вторым пальцем по правой части экрана — камера повернётся",false,5000);
}
function updateFriends(data){
  const panel=byId("friends-panel");
  // Public rooms show the same waiting screen while gathering players (until the last 2.5 s).
  const gathering=Boolean(data.public && data.starts_in>75 && !data.over);
  const open=Boolean(data.lobby)||gathering;
  panel.hidden=!open;
  panel.classList.toggle("public",gathering);
  document.body.classList.toggle("friends-lobby",open);
  const count=data.fighters.filter(f=>!f.bot).length;
  if(isFriends() && seenFriends && count>seenFriends) toast("Новый игрок в комнате 👋");
  seenFriends=count;
  if(!open)return;
  const host=data.host===you && !gathering;
  // The host just opened the room from the menu: switch it to the map picked there.
  if(host && data.lobby && pendingMap){ mapChoice=pendingMap; pendingMap=0; sendInput(); }
  const list=byId("friends-list");
  const people=data.fighters.filter(f=>!f.bot).sort((a,b)=>Number(b.id===data.host)-Number(a.id===data.host)||a.id-b.id);
  const names=people.map(f=>f.name);
  // One card per player with their fighter, plus empty seats that wait for friends.
  const seats=Math.min(data.capacity,Math.max(people.length+1,Math.min(data.capacity,6)));
  const text=people.map(f=>[f.id,f.name,f.skin,f.flag].join(":")).join("|")+"/"+seats+"/"+data.host;
  if(list.dataset.text!==text){
    list.dataset.text=text;
    const cards=people.map(f=>{
      const li=document.createElement("li");
      const pic=document.createElement("canvas");pic.width=pic.height=96;
      const portrait=portraits[f.skin??0]||portraits[0];
      if(portrait) pic.getContext("2d").drawImage(portrait.canvas,37,10,142,142,0,0,96,96);
      const name=document.createElement("b");name.textContent=f.name;
      const tag=document.createElement("small");
      tag.textContent=f.id===data.host?"👑 Хост":f.id===you?"Ты":"Готов";
      if(f.id===you) li.classList.add("me");
      li.append(pic,name,tag);
      return li;
    });
    for(let i=people.length;i<seats;i++){
      const li=document.createElement("li");li.className="empty";
      const dot=document.createElement("i");const b=document.createElement("b");b.textContent="Ждём…";
      li.append(dot,b);cards.push(li);
    }
    list.replaceChildren(...cards);
  }
  byId("friends-hint").textContent=gathering?"Подбираем соперников…":people.length<2?"Отправь ссылку друзьям. Как только кто-то зайдёт, он появится здесь.":"Ботов нет, играете только вы. Можно звать ещё.";
  // Map picker: the host chooses, everyone sees the current map.
  const race=Boolean(data.race);
  if(mode.value!==(race?"race":"survive")){mode.value=race?"race":"survive";selectMode();}
  byId("map-pick").hidden=gathering;
  byId("friends-share").hidden=gathering;
  byId("wr-title").textContent=gathering?"Поиск игроков":"Комната ожидания";
  document.querySelectorAll("#map-pick [data-map]").forEach(b=>{
    const inTracks=Boolean(b.closest("#track-pick"));
    b.setAttribute("aria-pressed",String(inTracks?race&&Number(b.dataset.map)===2+(data.track||0):(b.dataset.map==="2")===race));
    b.disabled=!host;
  });
  const start=byId("friends-start");
  start.hidden=!host;
  byId("friends-wait").hidden=host;
  byId("friends-wait").textContent=gathering?"Старт через "+Math.ceil(data.starts_in/30)+" с":"Ждём, когда хост нажмёт «Старт»…";
  byId("friends-list").hidden=gathering; // public rooms never reveal who is a real player
  byId("friends-title").textContent=gathering
    ? (data.race?"Полоса препятствий":"Три этажа")
    : "Игроков: "+names.length+" из "+data.capacity+(host?" · выбери карту и жми «Старт»":"");
}
// Phones: go full screen and lock landscape on the Play tap (Android). iOS ignores the lock,
// so a hint asks to rotate the phone.
function goLandscape(){
  // Inside the phone shell the shell already handles full screen and rotation; going full screen
  // from the frame would break the rotation (the menu stayed sideways after a match).
  if(!coarse || window.parent!==window)return;
  const el=document.documentElement;
  // Full screen only; the phone may be held either way (upright is the usual way).
  if(!document.fullscreenElement && el.requestFullscreen) el.requestFullscreen({navigationUI:"hide"}).catch(()=>{});
}
byId("rotate-go").addEventListener("click",goLandscape);
byId("rotate-skip").addEventListener("click",()=>document.body.classList.add("portrait-ok"));
function updateRoundHud(frame,player) {
  roundHud.hidden = false;
  const stage=byId("stage-label");
  const tracked=player?.alive?player:frame.fighters.find(f=>f.alive)??player;
  let label=frame.race ? "Финиш "+Math.max(0,Math.ceil(((tracked?.y??0)-finish)/10))+" м"
    : ["Этаж 1 · Кристалл","Этаж 2 · Лёд","Этаж 3 · Магма"][tracked?.layer??0];
  // Tournament: which round, and how many go through.
  if(frame.cup) label="🏆 Раунд "+(frame.cup_round||1)+"/3 · "+["","Квалификация","Полуфинал","Финал"][frame.cup_round||1]+(frame.cup_round<3&&!frame.starts_in&&frame.cup_quota?" · пройдут "+frame.cup_quota:"")+" · "+label;
  if(stage.textContent!==label)stage.textContent=label;
  // Friends rooms have no bots: count the people actually playing, not the room size.
  const seats = isFriends() ? frame.fighters.length : frame.capacity;
  const alive = frame.race ? "Финишировали "+frame.fighters.filter(f=>f.place).length+" / "+seats : `В игре ${frame.fighters.filter(fighter=>fighter.alive).length} / ${seats}`;
  if(aliveHud.textContent !== alive) aliveHud.textContent = alive;
  const seconds = frame.race?Math.max(0,Math.ceil((frame.finish_at-frame.tick)/30)):Math.floor(frame.tick / 30);
  const clock = `${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,"0")}`;
  if(clockHud.textContent !== clock) clockHud.textContent = clock;
  dangerHud.hidden = frame.race || !player?.alive || player.air>0 || player.drop_ticks>0 || frame.over || frame.starts_in > 0 ||
    !frame.tiles?.some(tile=>{
      const dx=Math.abs(tile.x-player.x), dy=Math.abs(tile.y-player.y);
      const remaining=tile.falls_at-frame.tick;
      return (tile.layer||0)===(player.layer||0) && remaining>0 && remaining<=40 && dx<36.4 && dy+dx/Math.sqrt(3)<=42;
    });
}
const portraits = arena3D.portraits();
const savedSkin = localStorage.getItem("last-one-skin");
let skin = Math.max(0, portraits.findIndex(item => item.id === savedSkin));
const selector = byId("skins");
let portraitSkin = -1;
function showFighter(index) {
  if (index === portraitSkin) return;
  const portrait = portraits[index] || portraits[0];
  const icon = byId("fighter-icon");
  const context = icon.getContext("2d");
  context.clearRect(0,0,icon.width,icon.height);
  context.drawImage(portrait.canvas,0,0,icon.width,icon.height);
  byId("fighter-name").textContent = portrait.label;
  // (the fighter studio link was removed from the menu)
  byId("fighter-card").hidden = false;
  const avatar=byId("avatar");
  const pen=avatar.getContext("2d");
  pen.clearRect(0,0,100,100);
  pen.drawImage(portrait.canvas,37,10,142,142,0,0,100,100);
  byId("champion").textContent=portrait.label;
  { const mv=window.lastOneMoves?.fx?.[index]; byId("champion-move").textContent=mv?mv.icon+" "+mv.name+" — "+mv.info:""; }
  byId("steps").replaceChildren(...portraits.map((_,i)=>{
    const dot=document.createElement("i");
    if(i===index)dot.className="current";
    return dot;
  }));
  portraitSkin = index;
}
// Which fighters you own: four are free, the rest cost coins or come from the pass.
const FREE_FIGHTERS=[0,1,7,9];
function ownsFighter(i){
  const d=window.lastOneSeasonData; const price=d?.fighter_prices?.[i];
  if(d?.beta_fighters) return true; // beta: everyone open
  if(price===undefined) return FREE_FIGHTERS.includes(i);
  return price===0 || (d.me?.fighters||[]).includes(i);
}
function priceLabel(i){
  const p=window.lastOneSeasonData?.fighter_prices?.[i];
  return p===-1?"🎟 Пропуск":p?("🔒 "+p.toLocaleString("ru-RU")+" 🪙"):"";
}
function updateLocks(){
  [...selector.children].forEach((b,i)=>{
    const owned=ownsFighter(i), lock=b.querySelector(".lock");
    b.classList.toggle("locked",!owned);
    b.classList.toggle("pass",window.lastOneSeasonData?.fighter_prices?.[i]===-1);
    lock.hidden=owned; lock.textContent=owned?"":priceLabel(i);
    // Same card look as the fighter shop: colour by rarity, a button line at the bottom.
    const pr=window.lastOneSeasonData?.fighter_prices?.[i];
    b.dataset.tier=pr===-1?"pass":pr>=6000?"legend":pr>=500?"epic":pr>=400?"rare":"common";
    const act=b.querySelector(".pick-act"); if(act) act.textContent=!owned?(pr===-1?"🎟 В ПАССЕ":"КУПИТЬ"):(i===skin?"✓ ВЫБРАН":"ВЫБРАТЬ");
    // Your fighters come first, together; then the shop from cheapest to the pass ones.
    const p=window.lastOneSeasonData?.fighter_prices?.[i];
    b.style.order=String(owned?i:p===-1?900+i:100+Math.round((p||0)/100)*30+i);
  });
  // A fighter you no longer own (or never bought) is swapped for Худи.
  if(window.lastOneSeasonData && !ownsFighter(skin)){ skin=0; localStorage.setItem("last-one-skin",portraits[0].id); portraitSkin=-1; showFighter(0);
    [...selector.children].forEach((entry,i)=>entry.setAttribute("aria-pressed",String(i===0))); }
}
window.addEventListener("season-data",updateLocks);
window.lastOneFighters=portraits.map(p=>({id:p.id,label:p.label}));
for (const [index, item] of portraits.entries()) {
  const button = document.createElement("button");
  button.type = "button";
  const mv=window.lastOneMoves?.fx?.[window.lastOneMoves.map[index]??0];
  const move=document.createElement("span");move.className="move";move.textContent=mv?mv.icon+" "+mv.name:"";move.title=mv?.info||"";
  const info=document.createElement("span");info.className="move-info";info.textContent=mv?.info||"";
  const lock=document.createElement("span");lock.className="lock";lock.hidden=true;
  const act=document.createElement("span");act.className="pick-act";
  const name=document.createElement("span");name.className="pick-name";name.textContent=item.label;
  button.append(name, item.canvas, move, info, act, lock);
  button.setAttribute("aria-pressed",String(skin === index));
  button.addEventListener("click",async()=>{
    if(!ownsFighter(index)){
      const d=window.lastOneSeasonData, price=d?.fighter_prices?.[index], coins=d?.me?.coins??0;
      const note=(t,bad)=>{const n=byId("skin-note");n.textContent=t;n.classList.toggle("bad",!!bad);n.hidden=false;clearTimeout(note.t);note.t=setTimeout(()=>n.hidden=true,4000);};
      if(price===-1){ note("🎟 Этот боец — награда пропуска сезона"); return; }
      if(!price) return;
      if(coins<price){ const pay=window.lastOneSeasonData?.pay||[50,10,5]; note("🔒 Нужно ещё "+(price-coins).toLocaleString("ru-RU")+" 🪙 — играй раунды: победа +"+pay[0]+", остальные +"+pay[1]+", подарок дня и задания тоже дают монеты",true); return; }
      const ask=(text)=>new Promise(ok=>tg?.showConfirm?tg.showConfirm(text,ok):ok(window.confirm(text)));
      if(!await ask("Купить бойца «"+item.label+"» за "+price.toLocaleString("ru-RU")+" серебра?")) return;
      await window.lastOneClaim?.("fighter",index);
      if(!ownsFighter(index)){ toast("Не получилось купить, попробуй ещё раз",true); return; }
      window.lastOneSound?.play("win");toast("🎉 Новый боец: "+item.label);
    }
    skin = index; setTimeout(updateLocks,0);
    localStorage.setItem("last-one-skin",item.id);
    showFighter(skin);
    [...selector.children].forEach((entry,i)=>entry.setAttribute("aria-pressed",String(i===skin)));
    skinPicker.close();
  });
  selector.append(button);
}
showFighter(skin);
updateLocks();
window.addEventListener("hoodie-headset",event=>{
  const updated=arena3D.setHeadset(event.detail);
  const index=portraits.findIndex(p=>p.id==="hoodie");
  if(!updated || index<0)return;
  const ctx=portraits[index].canvas.getContext("2d");
  ctx.clearRect(0,0,ctx.canvas.width,ctx.canvas.height);
  ctx.drawImage(updated.canvas,0,0);
  if(index===skin){portraitSkin=-1;showFighter(skin);}
});

for(const [id,delta] of [["prev",-1],["next",1]]){
  byId(id).addEventListener("click",()=>{
    // The arrows flip through your own fighters only.
    let next=skin;
    for(let n=0;n<portraits.length;n++){ next=(next+delta+portraits.length)%portraits.length; if(ownsFighter(next))break; }
    selector.children[next].click();
  });
}
window.addEventListener("keydown",event=>{
  if(latest || document.querySelector("dialog[open]") || event.target.closest?.("select,input"))return;
  if(event.code==="ArrowLeft"||event.code==="ArrowRight"){
    event.preventDefault();
    byId(event.code==="ArrowLeft"?"prev":"next").click();
  }
});
let lastDraw=0;
// Snapshots stopped arriving (bad network): say so instead of silently freezing.
const netWarning=document.createElement("div");
netWarning.id="net-warning";netWarning.hidden=true;netWarning.textContent="📶 Связь пропала — переподключаемся…";
document.body.append(netWarning);
function draw(now) {
  // No snapshots for 1.5 s, or no answer to our pings for 5 s: the connection is stuck.
  netWarning.hidden=!(latest && document.body.classList.contains("in-match") && byId("results").hidden && (now-receivedAt>1500 || (socket?.readyState===WebSocket.OPEN && now-lastPong>5000)));
  if(document.hidden || (!latest && (skinPicker.open || now-lastDraw<16))){
    requestAnimationFrame(draw);return;
  }
  lastDraw=now;
  if (arena3D) {
    if(!latest){
      arena3D.showHero(skin,now);
      requestAnimationFrame(draw);
      return;
    }
    const predAlpha=stepPrediction(now);
    // Everyone else is drawn from the smoothing buffer; countdowns and results use the newest state.
    const live=!latest.starts_in && !latest.over && !latest.lobby;
    const smooth=live?smoothed(now):null;
    let fighters=smooth?smooth.b.fighters:latest.fighters, prev=smooth?smooth.a:previous;
    const drawAlpha=smooth?smooth.alpha:Math.max(0, Math.min(1, (now - receivedAt) / (1000 / 30)));
    const drawTick=smooth?Math.round(smooth.a.tick+(smooth.b.tick-smooth.a.tick)*smooth.alpha):latest.tick;
    // Show your own fighter where the prediction says, keeping its speed so the run animation plays.
    if(pred.active && you!==undefined){
      const a=predAlpha;
      const dx=pred.x-pred.px, dy=pred.y-pred.py;
      const sx=pred.px+dx*a, sy=pred.py+dy*a;
      const alpha=drawAlpha;
      const localLift=pred.air>0||pred.plift>0?(pred.plift||0)+((pred.air>0?pred.lift:0)-(pred.plift||0))*a:0;
      // Your own jump is drawn from the prediction only (mixing in the late server arc made one jump look like two or three).
      const fix=(f,ox,oy)=>f.id===you?{...f,x:ox,y:oy,lift:localLift,air:pred.air,flip:Boolean(pred.flip&&pred.air>0)}:f;
      fighters=fighters.map(f=>fix(f,sx-dx*alpha+dx,sy-dy*alpha+dy));
      // Tiles light up under your feet at once (the server confirms a moment later).
      const me=latest.fighters.find(f=>f.id===you);
      if(!latest.race && me && pred.air===0 && latest.tick>=120 && latest.tiles){
        const L=me.layer||0, x=sx-dx*alpha+dx, y=sy-dy*alpha+dy;
        for(const tile of latest.tiles){
          if((tile.layer||0)!==L || tile.falls_at<=latest.tick+36) continue;
          const ax=Math.abs(x-tile.x), ay=Math.abs(y-tile.y);
          if(ax<=36.37 && ay+ax/Math.sqrt(3)<=42){tile.falls_at=latest.tick+36;break;}
        }
      }
      if(prev) prev={...prev,fighters:prev.fighters.map(f=>fix(f,sx-dx*alpha,sy-dy*alpha))};
    }
    // Traps are drawn where the server sees them when it handles *your* moves (your fighter is
    // predicted ahead), so a beam you see touching you really does hit you.
    const gateTick=latest.race&&pred.active?latest.tick+Math.min(14,(now-receivedAt)/33.3+rtt/2/33.3):undefined;
    arena3D.draw({
      tiles: latest.tiles,gates,finish,course,race:latest.race,capacity:latest.capacity,gateTick,
      fighters,
      tick: drawTick,
      winner: latest.winner,
      over: latest.over,
      previous: prev,
      you,
      alpha: drawAlpha,
      now
    });
    requestAnimationFrame(draw);
    return;
  }
}
requestAnimationFrame(draw);
// Someone opened a friends link: join that room straight away.
// A first-time friend picks a name first (one tap if the suggested one is fine).
if(isFriends()){
  if(!firstVisit) setTimeout(()=>byId("lobby").requestSubmit(),0);
  else{
    const wrap=document.createElement("div");wrap.className="tips";
    const card=document.createElement("div");card.className="tips-card";wrap.append(card);
    const h=document.createElement("h2");h.textContent="👋 Тебя позвали в LAST ONE";
    const p=document.createElement("p");p.textContent="Как тебя будут видеть друзья?";
    const input=document.createElement("input");input.className="join-name";input.maxLength=12;input.value=nickname.value;input.autocomplete="off";
    const go=document.createElement("button");go.type="button";go.textContent="Войти в комнату";
    go.onclick=()=>{ if(rudeName(input.value)){toast("Такой ник нельзя",true);return;} nickname.value=input.value;identity=profile();
      try{localStorage.setItem("last-one-tips","1");}catch{} document.querySelectorAll(".tips").forEach(x=>x.remove());byId("lobby").requestSubmit(); };
    input.addEventListener("keydown",e=>{if(e.key==="Enter")go.click();});
    card.append(h,p,input,go);document.body.append(wrap);
  }
}
// Telegram's top bar: purse, shop and profile sit in one row between Telegram's own buttons
// and never overlap, whatever the length of your name or your coin count.
function fitTopRow(){
  const html=document.documentElement;
  const purse=byId("purse"), store=byId("store"), prof=document.querySelector("header .profile"), gear=byId("settings");
  if(!prof) return;
  if(!html.classList.contains("tg-bar") || document.body.classList.contains("in-match")){ store.style.left=""; prof.style.maxWidth=""; return; }
  const p=purse.getBoundingClientRect();
  store.style.setProperty("left",(p.right+8)+"px","important");
  const s=store.getBoundingClientRect(), g=gear.getBoundingClientRect();
  const room=g.left-10-(s.right+10);
  prof.style.maxWidth=Math.max(120,room)+"px";
  // Not enough room: the shop shows just its bag icon.
  store.classList.toggle("icon-only",room<150);
}
new MutationObserver(fitTopRow).observe(byId("purse"),{childList:true,characterData:true,subtree:true});
window.addEventListener("resize",()=>setTimeout(fitTopRow,50));
setInterval(fitTopRow,1500);
fitTopRow();

// The menu is ready: fade the splash screen out.
window.lastOneSplashDone?.();

// Language buttons in settings.
document.querySelectorAll("[data-lang]").forEach(b=>{ b.setAttribute("aria-pressed",String(b.dataset.lang===(window.lastOneLang||"ru"))); b.addEventListener("click",()=>{ if(b.dataset.lang!==(window.lastOneLang||"ru")) window.lastOneSetLang?.(b.dataset.lang); }); });

// Connection and speed indicator in the match: ping (ms) and frames per second, so a lag can be
// told apart: slow network (ping high) or slow drawing (FPS low).
setInterval(()=>{
  const el=byId("netinfo"); if(!el) return;
  const on=document.body.classList.contains("in-match");
  el.hidden=!on; if(!on) return;
  const ping=Math.round(rtt||0), fps=window.lastOneFps||0;
  el.textContent="📶 "+ping+" мс · "+fps+" FPS";
  el.className=ping>250||fps&&fps<30?"bad":ping>150||fps&&fps<45?"meh":"";
},1000);
