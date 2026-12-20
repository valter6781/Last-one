// Render every character portrait once with the game's own renderer and save small WebP files.
const {chromium}=require(process.env.PLAYWRIGHT||'playwright-core');const fs=require('fs');
(async()=>{
  const b=await chromium.launch({executablePath:process.env.CHROME,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const p=await b.newPage({viewport:{width:844,height:390}});
  await p.goto('http://127.0.0.1:3000/?embed=1');
  await p.waitForFunction(()=>!document.querySelector('#start-game').disabled,{timeout:120000});
  // Models stream in after the start: wait for all of them, then render each one from its 3D model.
  await p.waitForFunction(()=>{const a=window.createArena3D();return new Set(a.art.characters.map(c=>c.config.id)).size===a.art.characters.length;},{timeout:180000});
  const only=process.argv[2];
  const list=await p.evaluate((only)=>{const a=window.createArena3D();return a.art.characters.map(c=>c.config.id).filter(id=>!only||only.split(',').includes(id)).map(id=>({id,data:a.portraits(id)[0].canvas.toDataURL('image/webp',.9)}));},only);
  for(const {id,data} of list){fs.writeFileSync('/home/claude/last-one'+`/public/art/portraits/${id}.webp`,Buffer.from(data.split(',')[1],'base64'));}
  console.log(list.length,'portraits');
  await b.close();
})();
