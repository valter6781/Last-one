// Render every character portrait once with the game's own renderer and save small WebP files.
const {chromium}=require(process.env.PLAYWRIGHT||'playwright-core');const fs=require('fs');
(async()=>{
  const b=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const p=await b.newPage({viewport:{width:844,height:390}});
  await p.goto('http://127.0.0.1:3000/?embed=1');
  await p.waitForFunction(()=>!document.querySelector('#start-game').disabled,{timeout:120000});
  const list=await p.evaluate(()=>window.createArena3D().portraits().map(x=>({id:x.id,data:x.canvas.toDataURL('image/webp',.9)})));
  for(const {id,data} of list){fs.writeFileSync(__dirname+`/public/art/portraits/${id}.webp`,Buffer.from(data.split(',')[1],'base64'));}
  console.log(list.length,'portraits');
  await b.close();
})();
