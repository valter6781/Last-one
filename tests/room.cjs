const assert=require("node:assert/strict");
const base="ws://127.0.0.1:"+(process.argv[2]||3000)+"/ws/4/check"+Date.now();
const clients=[["Тест","UA",8],["Bunny","JP",9]].map(([name,flag,skin])=>{
  const ws=new WebSocket(base+"?"+new URLSearchParams({name,flag,skin}));
  const client={ws,frames:new Map()};
  ws.onmessage=e=>{
    const frame=JSON.parse(e.data);
    if(frame.you!==undefined)client.id=frame.you;
    if(frame.fighters && frame.tick>0)client.frames.set(frame.tick,frame);
  };
  return client;
});
const deadline=setTimeout(()=>{throw Error("no synchronized snapshots")},26000);
const timer=setInterval(()=>{
  const [a,b]=clients;
  for(const [tick,frame] of a.frames){
    const other=b.frames.get(tick);
    if(!other||tick<160||!frame.breaking.length)continue;
    assert.deepEqual(other,frame);
    for(const [client,name,flag,skin] of [[a,"Тест","UA",8],[b,"Bunny","JP",9]]){
      const f=frame.fighters.find(p=>p.id===client.id);
      assert.equal(f.name,name);assert.equal(f.flag,flag);assert.equal(f.skin,skin);
    }
    console.log("Both players see the same identities, skins and collapse deadlines",tick,frame.breaking);
    clearTimeout(deadline);clearInterval(timer);a.ws.close();b.ws.close();break;
  }
},200);
