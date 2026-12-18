const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const s=fs.readFileSync('public/game.js','utf8');
const c={keys:new Set(),touchX:0,touchY:0,arena3D:null,Math};vm.createContext(c);vm.runInContext(s.slice(s.indexOf('function movement()'),s.indexOf('function sendInput()')),c);
const move=()=>Array.from(vm.runInContext('movement()',c));
assert.deepEqual(move(),[0,0]);c.keys.add('KeyW');assert.deepEqual(move(),[0,-1]);c.keys.add('KeyD');assert.ok(Math.abs(Math.hypot(...move())-1)<1e-9);c.keys.clear();c.touchX=.3;c.touchY=.4;assert.deepEqual(move(),[.3,.4]);c.keys.add('KeyW');c.arena3D={camera:{matrixWorld:{elements:[0,0,-1]}}};assert.ok(move()[0]===-1 && move()[1]===0);console.log('5 movement checks passed');
