const assert=require('node:assert/strict');
const host=process.argv[2]||'ws://127.0.0.1:39177';
const timeout=setTimeout(()=>{throw Error("No finish")},57000);
function session(race){
  const socket=new WebSocket(host+'/ws/4/'+(race?'run-':'')+'test'+Date.now());
  return new Promise((ok,fail)=>{
    let id,ready=false,jump=0,flip=false,layer=0,map,checkpoint=0;
    socket.onerror=e=>fail(Error(e.message));
    socket.onmessage=e=>{
      const f=JSON.parse(e.data);
      if(f.you)id=f.you;
      if(f.tiles){
        map=f;
        assert.equal(f.tiles.length,race?217:111);
        if(race)assert.equal(f.gates.length,6);
      }
      if(!f.fighters||f.starts_in)return;
      assert.equal(f.race,race);
      const p=f.fighters.find(p=>p.id===id);
      if(!race){
        if(f.tick>=1 && !jump)jump=1;
        if(p.air>0 && p.air<=16 && jump===1)jump=2;
        if(p.flip)flip=true;
        layer=Math.max(layer,p.layer);
        if(f.over||!p.alive||layer===2&&p.drop_ticks===0){
          assert.ok(flip && layer===2 && f.breaking.length);
          console.log('Verified flip, broken tiles, layer',layer+1);
          socket.close();ok();return;
        }
      }else{
        const d=-p.y;
        if(p.place){
          console.log('Finish',p.place,'checkpoint',checkpoint,'tick',f.tick);
          socket.close();ok();return;
        }
        if(f.over)throw Error('Race timed out at '+d);
        if(p.checkpoint>checkpoint){checkpoint=p.checkpoint;console.log('checkpoint',checkpoint);}
        if(!p.air && [220,441,675,830,1008,1220,1340,1449,1620].some(z=>z-d<79 && z-d>32))jump++;
      }
      socket.send(JSON.stringify({x:race?Math.max(-.3,Math.min(.3,-p.x*.025)):0,y:race?-1:0,jump,push:0}));
    };
  });
}
Promise.all([session(false),session(true)]).then(()=>clearTimeout(timeout));
