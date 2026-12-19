// LAST ONE sound: music and effects synthesised with Web Audio (no files to download).
// window.lastOneSound.play(name), .scene("menu"|"match"|"off"), .setMusic(0..1), .setSfx(0..1)
(()=>{
  const load=(k,d)=>{try{const v=localStorage.getItem(k);return v==null?d:Math.max(0,Math.min(1,Number(v)));}catch{return d;}};
  let musicLevel=load("last-one-music",.5), sfxLevel=load("last-one-sfx",.8);
  const last={};
  let hot=false;
  let ctx=null, master, musicBus, sfxBus, noiseBuf, scene="menu", nextNote=0, step=0, timer=null;

  function init(){
    if(ctx) return true;
    const AC=window.AudioContext||window.webkitAudioContext;
    if(!AC) return false;
    ctx=new AC();
    master=ctx.createDynamicsCompressor();master.connect(ctx.destination);
    musicBus=ctx.createGain();musicBus.gain.value=musicLevel*.32;musicBus.connect(master);
    sfxBus=ctx.createGain();sfxBus.gain.value=sfxLevel*.9;sfxBus.connect(master);
    noiseBuf=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate);
    const d=noiseBuf.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;
    return true;
  }
  // Browsers (and Telegram on iPhone) only allow sound after a touch.
  const unlock=()=>{ if(!init())return; if(ctx.state!=="running")ctx.resume(); startMusic(); };
  for(const ev of ["pointerdown","touchend","keydown"]) addEventListener(ev,unlock,{capture:true,passive:true});
  document.addEventListener("visibilitychange",()=>{ if(!ctx)return; document.hidden?ctx.suspend():ctx.resume(); });

  function tone(freq,dur,{type="square",vol=.3,to=null,at=0,bus=sfxBus,attack=.005}={}){
    const t=ctx.currentTime+at, o=ctx.createOscillator(), g=ctx.createGain();
    o.type=type;o.frequency.setValueAtTime(freq,t);
    if(to) o.frequency.exponentialRampToValueAtTime(to,t+dur);
    g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(vol,t+attack);
    g.gain.exponentialRampToValueAtTime(.0005,t+dur);
    o.connect(g);g.connect(bus);o.start(t);o.stop(t+dur+.02);
  }
  function noise(dur,{vol=.3,from=3000,to=300,at=0,q=1,bus=sfxBus,type="bandpass"}={}){
    const t=ctx.currentTime+at, s=ctx.createBufferSource(), f=ctx.createBiquadFilter(), g=ctx.createGain();
    s.buffer=noiseBuf;f.type=type;f.Q.value=q;
    f.frequency.setValueAtTime(from,t);f.frequency.exponentialRampToValueAtTime(to,t+dur);
    g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(.0005,t+dur);
    s.connect(f);f.connect(g);g.connect(bus);s.start(t);s.stop(t+dur+.02);
  }
  const SFX={
    click(){ tone(880,.05,{type:"triangle",vol:.18}); },
    select(){ tone(660,.06,{type:"triangle",vol:.2}); tone(990,.08,{type:"triangle",vol:.18,at:.05}); },
    jump(){ tone(320,.14,{to:640,vol:.16}); noise(.08,{vol:.08,from:2000,to:800}); },
    flip(){ tone(520,.16,{to:1200,vol:.16}); tone(780,.12,{to:1500,vol:.1,at:.06,type:"triangle"}); },
    land(){ tone(140,.1,{type:"sine",to:60,vol:.35}); noise(.06,{vol:.1,from:600,to:200}); },
    push(){ noise(.18,{vol:.3,from:900,to:3000}); tone(200,.12,{type:"sawtooth",to:90,vol:.15}); },
    dive(){ noise(.25,{vol:.25,from:400,to:2400,q:.7}); },
    hit(){ tone(180,.18,{type:"square",to:60,vol:.28}); noise(.12,{vol:.25,from:1500,to:200}); },
    crack(){ noise(.07,{vol:.18,from:4000,to:1500,q:4}); tone(1200,.04,{type:"triangle",vol:.06}); },
    drop(){ tone(300,.5,{type:"triangle",to:70,vol:.25}); noise(.4,{vol:.15,from:800,to:120}); },
    lava(){ tone(400,.7,{type:"sawtooth",to:50,vol:.22}); noise(.8,{vol:.3,from:1200,to:80,type:"lowpass"}); },
    respawn(){ tone(400,.1,{type:"triangle",vol:.15}); tone(600,.12,{type:"triangle",vol:.15,at:.08}); },
    beep(){ tone(660,.12,{type:"square",vol:.14}); },
    go(){ tone(990,.3,{type:"square",vol:.16}); },
    finish(){ [523,659,784,1047].forEach((f,i)=>tone(f,.22,{type:"square",vol:.13,at:i*.09})); },
    win(){ [523,659,784,1047,784,1047].forEach((f,i)=>tone(f,.26,{type:"square",vol:.13,at:i*.11})); tone(1568,.6,{type:"triangle",vol:.1,at:.66}); },
    lose(){ [392,330,262].forEach((f,i)=>tone(f,.3,{type:"triangle",vol:.15,at:i*.16})); },
  };

  // Music: a short looping groove, calm in the menu and faster in a match.
  const SONGS={
    menu:{bpm:96,bass:[48,48,55,55,53,53,52,55],chords:[[60,64,67],[57,60,64],[53,57,60],[55,59,62]],lead:[72,0,76,0,79,77,76,0,74,0,72,74,76,0,0,0],drums:false},
    match:{bpm:126,bass:[48,48,55,48,45,45,52,45],chords:[[60,64,67],[57,60,64],[53,57,60],[55,59,62]],lead:[72,74,76,79,76,74,72,0,74,76,77,76,74,72,71,0],drums:true},
  };
  const midi=n=>440*Math.pow(2,(n-69)/12);
  function schedule(){
    if(!ctx||scene==="off"||musicLevel<=0){ return; }
    const song=SONGS[scene]; const beat=60/(song.bpm*(hot&&scene==="match"?1.18:1))/2; // eighth notes
    // After a pause (volume at 0, hidden tab) skip the missed notes instead of playing them all at once.
    if(nextNote<ctx.currentTime-.1) nextNote=ctx.currentTime+.05;
    while(nextNote<ctx.currentTime+.25){
      const at=nextNote-ctx.currentTime, s=step%16, bar=Math.floor(step/16)%4;
      if(s%2===0) tone(midi(song.bass[(s/2)%8]-12),beat*1.8,{type:"triangle",vol:.5,at,bus:musicBus});
      if(s%4===0) for(const n of song.chords[bar]) tone(midi(n),beat*3.6,{type:"sine",vol:.09,at,bus:musicBus,attack:.03});
      const l=song.lead[s]; if(l && bar%2===1) tone(midi(l),beat*.9,{type:"triangle",vol:.09,at,bus:musicBus});
      if(song.drums){
        if(s%4===0) tone(110,.12,{type:"sine",to:40,vol:.6,at,bus:musicBus});
        if(s%4===2) noise(.05,{vol:.12,from:8000,to:6000,at,bus:musicBus,type:"highpass"});
        if(s%8===4) noise(.12,{vol:.25,from:2500,to:900,at,bus:musicBus});
      }
      nextNote+=beat; step++;
    }
  }
  function startMusic(){
    if(!ctx) return;
    if(nextNote<ctx.currentTime) nextNote=ctx.currentTime+.05;
    if(!timer) timer=setInterval(schedule,90);
  }

  window.lastOneSound={
    play(name){
      if(!ctx||sfxLevel<=0) return;
      const now=performance.now();
      // The same sound twice within 60 ms is one event.
      if(last[name] && now-last[name]<60) return; last[name]=now;
      const go=()=>{try{SFX[name]?.();}catch{}};
      if(ctx.state==="running") go(); else ctx.resume().then(go).catch(()=>{});
    },
    scene(next){ if(next===scene)return; scene=next; step=0; if(ctx) nextNote=ctx.currentTime+.1; },
    setMusic(v){ musicLevel=v; try{localStorage.setItem("last-one-music",String(v));}catch{} if(musicBus) musicBus.gain.setTargetAtTime(v*.32,ctx.currentTime,.05); },
    setSfx(v){ sfxLevel=v; try{localStorage.setItem("last-one-sfx",String(v));}catch{} if(sfxBus) sfxBus.gain.setTargetAtTime(v*.9,ctx.currentTime,.05); },
    get music(){return musicLevel;}, get sfx(){return sfxLevel;},
    // The last few players: faster music.
    intense(on){ hot=Boolean(on); },
  };
  // Every menu button clicks.
  document.addEventListener("click",e=>{ if(e.target instanceof Element && e.target.closest("button,select,.menu-card")) window.lastOneSound.play("click"); },true);
})();
