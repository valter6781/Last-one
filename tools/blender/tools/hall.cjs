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
    await p.screenshot({path:`/tmp/sil/after/hall_${id}.png`});
    const anim=await p.evaluate(id=>{const a=window.createArena3D?.(); const c=a?.art.characters.find(c=>c.config.id===id); return c?{anims:c.animations.map(x=>x.name).join(','),file:c.config.file}:null;},id);
    console.log(id, JSON.stringify(anim), net.join(' | '), errs.filter(e=>!/GPU stall|GL Driver|telegram/.test(e)).join(' || ')||'no errors');
    await ctx.close();
  }
  await b.close();
})();
