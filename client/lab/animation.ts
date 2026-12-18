import * as T from "three";
import {cloneModel,loadModel,makeActions} from "../arena-assets";
import type {Motion} from "../arena-assets";
import {preparePrototype} from "../render-materials";

export async function makeFighter(){
  const config=await fetch("/assets/config/characters.json",{cache:"no-cache"}).then(r=>{
    if(!r.ok) throw Error("Конфигурация бойцов недоступна.");
    return r.json();
  });
  const picker=document.querySelector<HTMLSelectElement>("#lab-fighter")!;
  for(const character of config.characters) picker.add(new Option(character.label,character.id));
  const selected=new URLSearchParams(location.search).get("fighter");
  const entry=config.characters.find((character:{id:string})=>character.id===selected)??config.characters[0];
  if(!entry) throw Error("Модель бойца отсутствует.");
  picker.value=entry.id;
  picker.onchange=()=>location.search="?fighter="+encodeURIComponent(picker.value)+"&v=islands-12";
  const asset=await loadModel({...config.defaults,...entry},"character",preparePrototype);
  const model=cloneModel(asset);
  const root=new T.Group();
  const rig=new T.Group();
  root.add(rig);
  const animator=makeActions(asset,model);
  const joints:T.Group[]=[];
  if(asset.config.profile==="prototype" && !asset.animations.length){
    model.updateMatrixWorld(true);
    const source:T.Mesh[]=[];
    model.traverse(node=>{if(node instanceof T.Mesh) source.push(node);});
    for(const part of source){
      const mesh=new T.Mesh(part.geometry,part.material);
      mesh.applyMatrix4(part.matrixWorld);
      mesh.castShadow=true;
      mesh.receiveShadow=true;
      if(asset.config.limbs?.includes(part.name)){
        const box=new T.Box3().setFromObject(mesh);
        const pivot=new T.Group();
        box.getCenter(pivot.position);
        pivot.position.y=box.max.y-2.1;
        mesh.position.sub(pivot.position);
        pivot.add(mesh);
        rig.add(pivot);
        joints.push(pivot);
      }else rig.add(mesh);
    }
  }else rig.add(model);

  let action:T.AnimationAction|undefined;
  let motion:Motion="idle";
  let age=0;
  function select(next:Motion){
    motion=next;
    age=0;
    const selected=animator?.actions[motion];
    if(selected){
      if(action && action!==selected) action.fadeOut(.12);
      selected.reset().fadeIn(.12).play();
    } else animator?.mixer.stopAllAction();
    action=selected;
  }
  select("idle");
  return {root,profile:asset.config.profile,select,update(dt:number){
    age+=dt;
    animator?.mixer.update(dt);
    const phase=age*10;
    const jump=motion==="jump"?Math.max(0,Math.sin(Math.PI*Math.min(1,age/.8))):0;
    const push=motion==="push"?Math.sin(Math.PI*Math.min(1,age/.64)):0;
    const dash=motion==="dash"?Math.sin(Math.PI*Math.min(1,age/.52)):0;
    const fall=motion==="fall"?Math.min(1,age/.8):0;
    const win=motion==="victory"?Math.abs(Math.sin(age*6)):0;
    root.position.set(dash*29,1+jump*66-fall*fall*83,fall*52);
    root.rotation.set(0,.16+Math.sin(age*1.5)*.06,fall*2.35);
    if(action){rig.rotation.set(0,0,0);rig.position.y=motion==="run"?Math.abs(Math.sin(age*2*Math.PI/.43))*4.4:win*8;rig.scale.setScalar(1);return;}
    const running=motion==="run";
    rig.position.y=running?Math.abs(Math.sin(phase))*6:win*14;
    rig.rotation.set(running?.24:push*.47-jump*.18+dash*.57,0,running?Math.sin(phase)*.07:0);
    const stretch=1+jump*.11+Math.sin(age*3)*.022;
    rig.scale.set(1/Math.sqrt(stretch),stretch,1/Math.sqrt(stretch));
    joints.forEach((joint,i)=>{
      const sign=i%2===0?1:-1;
      joint.rotation.x=running?Math.sin(phase)*sign*(i<2?.96:-.84):
        win&&i<2?-2.55:push&&i<2?-1.7*push:jump?(i<2?-1.2:sign*.42):dash&&i<2?.62:0;
      joint.rotation.z=win&&i<2?sign*.2:0;
    });
  }};
}
