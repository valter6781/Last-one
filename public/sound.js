// LAST ONE sound. Music: "Apple Cider Juiced!" by Zane Little Music (CC0, OpenGameArt).
// Effects: Kenney Interface and Impact Sounds (CC0). A few soft whooshes are synthesised.
// window.lastOneSound.play(name), .scene("menu"|"survive"|"race1".."race5"|"results"|"off"),
// .setMusic(0..1), .setSfx(0..1), .intense(bool)
(()=>{
  const load=(k,d)=>{try{const v=localStorage.getItem(k);return v==null?d:Math.max(0,Math.min(1,Number(v)));}catch{return d;}};
  let musicLevel=load("last-one-music",.5), sfxLevel=load("last-one-sfx",.8);
  let ctx=null, master, musicBus, sfxBus, noiseBuf, scene="menu", hot=false;
  const MUSIC={menu:"menu",survive:"survive",race1:"course1",race2:"course2",race3:"course3",race4:"course4",race5:"course5",results:"results"};
  const FILES={click:"sfx-click",beep:"sfx-beep",go:"sfx-go",respawn:"sfx-respawn",land:"sfx-land",push:"sfx-push",
    hit:"sfx-hit",crack:"sfx-crack",drop:"sfx-drop",lava:"sfx-lava",win:"victory",finish:"sfx-go",knock:"sfx-push",lose:"fail"};
  const buffers=new Map(), loading=new Map();
  const last={};
  let current=null; // {name, source, gain}

  function init(){
    if(ctx) return true;
    const AC=window.AudioContext||window.webkitAudioContext;
    if(!AC) return false;
    ctx=new AC();
    master=ctx.createDynamicsCompressor();master.connect(ctx.destination);
    musicBus=ctx.createGain();musicBus.gain.value=musicLevel*.55;musicBus.connect(master);
    sfxBus=ctx.createGain();sfxBus.gain.value=sfxLevel;sfxBus.connect(master);
    noiseBuf=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate);
    const d=noiseBuf.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;
    // Small effects load right away; music loads when it is needed.
    for(const f of new Set(Object.values(FILES))) if(f.startsWith("sfx-")) get(f);
    // The jingles and the survival music next, a little later, so the first win or match isn't silent.
    setTimeout(()=>{ get("victory").then(()=>get("fail")).then(()=>get("survive")).then(()=>get("results")); },2500);
    return true;
  }
  function get(file){
    if(buffers.has(file)) return Promise.resolve(buffers.get(file));
    if(!loading.has(file)){
      loading.set(file,fetch("/audio/"+file+".mp3?v=1").then(r=>r.arrayBuffer())
        .then(b=>new Promise((ok,bad)=>ctx.decodeAudioData(b,ok,bad)))
        .then(buf=>{buffers.set(file,buf);return buf;})
        .catch(()=>{loading.delete(file);return null;}));
    }
    return loading.get(file);
  }
  // Browsers (and Telegram on iPhone) only allow sound after a touch.
  const unlock=()=>{ if(!init())return; if(ctx.state!=="running")ctx.resume(); startMusic(); };
  for(const ev of ["pointerdown","touchend","keydown"]) addEventListener(ev,unlock,{capture:true,passive:true});
  document.addEventListener("visibilitychange",()=>{ if(!ctx)return; document.hidden?ctx.suspend():ctx.resume(); });

  function noise(dur,{vol=.3,from=3000,to=300,at=0,q=1,type="bandpass"}={}){
    const t=ctx.currentTime+at, s=ctx.createBufferSource(), f=ctx.createBiquadFilter(), g=ctx.createGain();
    s.buffer=noiseBuf;f.type=type;f.Q.value=q;
    f.frequency.setValueAtTime(from,t);f.frequency.exponentialRampToValueAtTime(to,t+dur);
    g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(vol,t+.02);g.gain.exponentialRampToValueAtTime(.0005,t+dur);
    s.connect(f);f.connect(g);g.connect(sfxBus);s.start(t);s.stop(t+dur+.02);
  }
  function soft(freq,dur,{to=null,vol=.12,at=0}={}){
    const t=ctx.currentTime+at,o=ctx.createOscillator(),g=ctx.createGain();
    o.type="sine";o.frequency.setValueAtTime(freq,t);if(to)o.frequency.exponentialRampToValueAtTime(to,t+dur);
    g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(vol,t+.015);g.gain.exponentialRampToValueAtTime(.0005,t+dur);
    o.connect(g);g.connect(sfxBus);o.start(t);o.stop(t+dur+.02);
  }
  // Soft synthesised effects (no beeps): air whooshes for jumps and dives.
  const SYNTH={
    jump(){ noise(.22,{vol:.22,from:500,to:1800,q:.8}); soft(300,.16,{to:520,vol:.06}); },
    flip(){ noise(.3,{vol:.24,from:700,to:2600,q:.8}); soft(420,.22,{to:820,vol:.06}); },
    dive(){ noise(.32,{vol:.28,from:2200,to:350,q:.6}); },
    select(){ soft(660,.08,{vol:.08}); soft(990,.1,{vol:.07,at:.05}); },
  };
  function playFile(file,{rate=1,vol=1}={}){
    const buf=buffers.get(file);
    if(!buf){ get(file); return; }
    const s=ctx.createBufferSource(),g=ctx.createGain();
    s.buffer=buf;s.playbackRate.value=rate;g.gain.value=vol;
    s.connect(g);g.connect(sfxBus);s.start();
  }

  // Music: one looping track per scene, crossfaded.
  async function startMusic(){
    if(!ctx) return;
    const want=musicLevel>0?MUSIC[scene]:null;
    if((current?.name??null)===want) return;
    const old=current; current=want?{name:want}:null;
    if(old?.source){ const t=ctx.currentTime; old.gain.gain.setTargetAtTime(0,t,.4); old.source.stop(t+2); }
    if(!want) return;
    const buf=await get(want);
    if(!buf || current?.name!==want || current.source) return;
    const s=ctx.createBufferSource(),g=ctx.createGain();
    s.buffer=buf;s.loop=want!=="results";
    // Skip the encoder's silence at both ends so the loop is seamless.
    s.loopStart=.05;s.loopEnd=Math.max(.1,buf.duration-.05);
    s.playbackRate.value=hot&&want!=="menu"&&want!=="results"?1.08:1;
    g.gain.value=0;g.gain.setTargetAtTime(1,ctx.currentTime,.3);
    s.connect(g);g.connect(musicBus);s.start(ctx.currentTime,.05);
    current.source=s;current.gain=g;
  }

  window.lastOneSound={
    play(name){
      if(!ctx||sfxLevel<=0) return;
      const now=performance.now();
      // The same sound twice within 60 ms is one event.
      if(last[name] && now-last[name]<60) return; last[name]=now;
      const go=()=>{try{
        if(SYNTH[name]) SYNTH[name]();
        else if(FILES[name]) playFile(FILES[name],{rate:name==="land"||name==="push"||name==="hit"?.92+Math.random()*.16:1,vol:name==="win"||name==="finish"||name==="lose"?.9:1});
      }catch{}};
      if(ctx.state==="running") go(); else ctx.resume().then(go).catch(()=>{});
    },
    scene(next){ if(next==="match") next="survive"; if(next===scene)return; scene=next; startMusic(); },
    setMusic(v){ musicLevel=v; try{localStorage.setItem("last-one-music",String(v));}catch{} if(musicBus) musicBus.gain.setTargetAtTime(v*.55,ctx.currentTime,.05); startMusic(); },
    setSfx(v){ sfxLevel=v; try{localStorage.setItem("last-one-sfx",String(v));}catch{} if(sfxBus) sfxBus.gain.setTargetAtTime(v,ctx.currentTime,.05); },
    get music(){return musicLevel;}, get sfx(){return sfxLevel;},
    // The last few players: the music speeds up a little.
    intense(on){ on=Boolean(on); if(on===hot)return; hot=on; if(current?.source&&current.name!=="menu"&&current.name!=="results") current.source.playbackRate.setTargetAtTime(hot?1.08:1,ctx.currentTime,.5); },
  };
  // Every menu button clicks.
  document.addEventListener("click",e=>{ if(e.target instanceof Element && e.target.closest("button,select,.menu-card")) window.lastOneSound.play("click"); },true);
})();
