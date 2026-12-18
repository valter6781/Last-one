import * as T from "three";
import {OrbitControls} from "three/addons/controls/OrbitControls.js";

export type View="cinematic"|"gameplay"|"close";
export function makeCamera(canvas:HTMLCanvasElement){
  const camera=new T.PerspectiveCamera(39,1,2,2750);
  const orbit=new OrbitControls(camera,canvas);
  orbit.enableDamping=true;
  orbit.minDistance=68;
  orbit.maxDistance=500;
  orbit.maxPolarAngle=Math.PI*.49;
  const focus=new T.Vector3();
  const position=new T.Vector3();
  const presets={cinematic:{target:[0,22,0],eye:[105,148,207]},gameplay:{target:[0,16,-8],eye:[0,238,245]},
    close:{target:[0,31,0],eye:[-21,48,106]}} as const;
  let transition=false;
  function view(mode:View,instant=false){
    const entry=presets[mode];
    focus.set(entry.target[0],entry.target[1],entry.target[2]);
    position.set(entry.eye[0],entry.eye[1],entry.eye[2]);
    if(camera.aspect<.85) position.sub(focus).multiplyScalar(.85/camera.aspect).add(focus);
    if(instant){camera.position.copy(position);orbit.target.copy(focus);orbit.update();}
    transition=!instant;
  }
  orbit.addEventListener("start",()=>{transition=false;});
  return {camera,orbit,view,update(dt:number){
    if(transition){
      const blend=1-Math.exp(-dt*9);
      camera.position.lerp(position,blend);
      orbit.target.lerp(focus,blend);
      if(camera.position.distanceToSquared(position)<.03) transition=false;
    }
    orbit.update();
  }};
}

