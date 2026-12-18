// Run an isolated release server with a disposable wallet. No production data is read.
const fs=require("node:fs"),path=require("node:path"),os=require("node:os"),assert=require("node:assert/strict");
const {spawn}=require("node:child_process");
const dir=fs.mkdtempSync(path.join(os.tmpdir(),"last-one-shop-")),guest="1".repeat(32);
const address="127.0.0.1:39181";
fs.mkdirSync(path.join(dir,"data"));
const file=path.join(dir,"data","season-1.json");
fs.writeFileSync(file,JSON.stringify({[guest]:{name:"Mock",wins:5,played:54000,coins:1500,xp:100}}));
const child=spawn(path.resolve("last-one.exe"),[],{cwd:dir,env:{...process.env,LAST_ONE_ADDR:address},windowsHide:true});
const timeout=setTimeout(()=>{child.kill();throw Error("Shop test timed out")},14000);
async function post(kind,index,expected=200){
  const res=await fetch("http://"+address+"/season",{headers:{"x-player":guest,"content-type":"application/json"},method:"POST",body:JSON.stringify({kind,index})});
  assert.equal(res.status,expected);
  if(expected===200)return (await res.json()).me;
}
child.on("error",err=>{throw err;});
child.stdout.once("data",async()=>{
  try{
    assert.equal((await post("goal",0)).coins,1750);
    await post("goal",0,409);
    assert.equal((await post("goal",1)).coins,2000);
    await post("pass",0,409);
    assert.equal((await post("buy",0)).coins,1000);
    await post("buy",0,409);
    assert.equal((await post("pass",0)).coins,1100);
    assert.equal((await post("buy",1)).coins,800);
    assert.equal((await post("buy",2)).coins,350);
    await post("buy",3,409);
    assert.equal((await post("equip",1)).equipped,1);
    await new Promise((resolve,reject)=>{
      const ws=new WebSocket("ws://"+address+"/ws/4/store?guest="+guest);
      let id;
      ws.onerror=reject;
      ws.onmessage=e=>{
        const data=JSON.parse(e.data);
        if(data.you)id=data.you;
        if(data.fighters){
          assert.equal(data.fighters.find(f=>f.id===id).skill,1);
          ws.close();resolve();
        }
      };
    });
    assert.equal(JSON.parse(fs.readFileSync(file))[guest].coins,350);
    console.log("Wallet, two 250 rewards, 1000 pass, purchases, saved balance and equipped ability OK");
  }finally{clearTimeout(timeout);child.kill();}
});
child.on("exit",code=>{if(code)process.exitCode=1;});
