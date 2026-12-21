// Menu hall check: loads the game with the fighter selected, saves a shot to $OUT/hall_<id>.png,
// prints the animations, network results, console errors and whether the idle animation moves.
// node hall2.cjs pirate,dino   (game server on :3000)
const {chromium}=require('/opt/npm-tools/node_modules/playwright-core');
(async()=>{
  const ids=process.argv[2].split(',');
  const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  for(const id of ids){
    const ctx=await b.newContext({viewport:{width:844,height:390}});
    await ctx.addInitScript(id=>{try{localStorage.setItem('last-one-skin',id);localStorage.setItem('last-one-tips','1');localStorage.setItem('last-one-camera-tip','1');}catch{}},id);
    const p=await ctx.newPage(); const errs=[]; const net=[];
    p.on('console',m=>{if(m.type()==='error'||m.type()==='warning')errs.push(m.type()+': '+m.text());});
    p.on('requestfailed',r=>net.push('FAILED '+r.url().slice(0,80)));p.on('pageerror',e=>errs.push('pageerror: '+e.message));
    p.on('response',r=>{const u=r.url(); if(u.includes('/royale/'+id+'.glb')||u.includes('portraits/'+id+'.webp')||r.status()>=400) net.push(r.status()+' '+u.replace('http://127.0.0.1:3000',''));});
    await p.goto('http://127.0.0.1:3000/');
    await p.waitForFunction(()=>!document.querySelector('#start-game')?.disabled,{timeout:120000}).catch(()=>errs.push('timeout start'));
    await p.addStyleTag({content:'.gift-card{display:none!important}'}); await p.waitForTimeout(2500);
    await p.screenshot({path:(process.env.OUT||"/tmp/fx/before")+`/hall_${id}.png`});
    // idle animation must move the fighter: compare two shots of the fighter area 0.8 s apart
    const clip={x:300,y:70,width:240,height:220};
    const s1=await p.screenshot({clip}); await p.waitForTimeout(800); const s2=await p.screenshot({clip});
    let moved=0; for(let i=0;i<Math.min(s1.length,s2.length);i++) if(s1[i]!==s2[i]) moved++;
    const anim=await p.evaluate(id=>{const a=window.createArena3D?.(); const c=a?.art.characters.find(c=>c.config.id===id); return c?{anims:c.animations.map(x=>x.name).join(','),file:c.config.file}:null;},id);
    console.log(id, JSON.stringify(anim), 'pngBytesChanged='+moved, net.join(' | '), errs.filter(e=>!/GPU stall|GL Driver|telegram/.test(e)).join(' || ')||'no errors');
    await ctx.close();
  }
  await b.close();
})();
