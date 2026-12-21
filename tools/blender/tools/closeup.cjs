// node closeup.cjs ids out.png [dir=royale] [cell=260] [set]
// Needs /tmp/models-qa/server.cjs on :3400 and closeup.html copied to /tmp/models-qa/.
const {chromium}=require('/opt/npm-tools/node_modules/playwright-core');
(async()=>{const [ids,out,dir,cell,set]=process.argv.slice(2);const C=+(cell||260);const n=ids.split(',').length;
const nv=set==='menu'?2:set==='face'?4:6;
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const p=await b.newPage({viewport:{width:nv*C,height:n*C}});p.on('pageerror',e=>console.log(e.message));
await p.goto(`http://127.0.0.1:3400/qa/closeup.html?ids=${ids}&dir=${dir||'royale'}&cell=${C}&set=${set||''}`);await p.waitForFunction(()=>document.title==='done',{timeout:600000});
await p.screenshot({path:out});await b.close();})();
