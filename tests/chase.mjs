// Run with Node 24 from the project directory.
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import {runInNewContext} from "node:vm";
import {ChaseCamera} from "../client/chase.ts";
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-5, a+" vs "+b);
const source=readFileSync("public/game.js","utf8");
const movement=source.slice(source.indexOf("function movement()"),source.indexOf("function sendInput()"));
const chase=new ChaseCamera();
const state={arena3D:{chase},keys:new Set(),touchX:0,touchY:0};
const move=runInNewContext(movement+"; movement",state);
const step=(jump=0)=>chase.update(1/60,0,30,0,jump,1.5);
for(const [key,x,z] of [["KeyW",0,-1],["KeyS",0,1],["KeyD",1,0],["KeyA",-1,0],
    ["ArrowDown",0,1],["ArrowLeft",-1,0],["ArrowRight",1,0]]){
  chase.start(0,30);
  state.keys.add(key);
  let camera;
  for(let i=0;i<140;i++){
    const [mx,mz]=move();
    near(mx,x);near(mz,z);
    camera=step();
  }
  near(Math.sin(chase.facing),x);
  near(Math.cos(chase.facing),z);
  near(Math.sin(chase.yaw),x);
  near(Math.cos(chase.yaw),z);
  assert.ok(camera.x*x+(camera.z-30)*z < -150);
  state.keys.clear();
  move();
}
state.keys.add("KeyS");
near(move()[0],-1);
state.keys.clear();
move();chase.stop();chase.start(0,30);
state.touchX=.5;state.touchY=0;
near(move()[0],.5);
for(let i=0;i<120;i++)step();
near(move()[0],.5);
state.touchX=0;state.touchY=-.6;
near(move()[1],-.6);
chase.turn(Math.PI/2,5);
near(move()[0],.6);
chase.zoom(.01);
for(let i=0;i<120;i++)step();
near(chase.distance,184);near(chase.pitch,1.24);
chase.reset();
for(let i=0;i<120;i++)step();
near(chase.distance,292);
const floor=step().y;
for(let i=0;i<50;i++)step(66);
assert.ok(step(66).y-floor<29 && step(66).y-floor>25);
console.log("Camera: turns, reverse, sustained movement, stick, drag, pitch, zoom and jump OK");
// A tap must ease into rotation, stay bounded and settle without overshooting.
for(const fps of [30,60,120]){
  const c=new ChaseCamera();
  c.start(0,30);
  c.move(1,0);
  c.move(0,0);
  const tick=()=>c.update(1/fps,0,30,0,0,1.5);
  let prev=c.yaw, top=0;
  for(let i=0;i<2*fps;i++){
    tick();
    const velocity=(prev-c.yaw)*fps;
    assert.ok(velocity>=-1e-5 && velocity<5.65);
    if(i===0)assert.ok(velocity<1.85);
    top=Math.max(top,velocity);
    prev=c.yaw;
  }
  assert.ok(top>3);
  near(Math.sin(c.yaw),1);
  near(Math.cos(c.yaw),0);
  c.move(-1,0);
  for(let i=0;i<fps*.1;i++)tick();
  c.move(1,0);
  const start=c.yaw;
  tick();
  assert.ok(c.yaw>=start,"reversal must brake before turning");
}
console.log("Easing and mid-turn reversals at 30, 60, 120 FPS OK");
const dir="public/assets/models/royale/";
const files=readdirSync(dir).filter(x=>x.endsWith(".glb"));
assert.equal(files.length,10);
for(const file of files){
  const b=readFileSync(dir+file);
  assert.equal(b.readUInt32LE(8),b.length);
  const g=JSON.parse(b.toString("utf8",20,20+b.readUInt32LE(12)));
  assert.equal(g.animations.length,8);
  assert.ok(g.animations.every(a=>a.channels.length===6));
  if(file==="hoodie.glb"){
    const shell=g.nodes.find(n=>n.name==="Headset_m");
    assert.ok(g.nodes.find(n=>n.name==="Headset"));
    assert.ok(g.accessors[g.meshes[shell.mesh].primitives[0].attributes.POSITION].max[0]>.4);
  }
}
console.log("10 animated GLB characters and Hoodie headset OK");

