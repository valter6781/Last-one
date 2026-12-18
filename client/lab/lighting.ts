import * as T from "three";

export function lightLab(scene:T.Scene){

  scene.fog=new T.FogExp2(0x54268f,.0016);
  const key=new T.DirectionalLight(0xffebda,2.65);
  key.position.set(-69,121,154);
  key.castShadow=true;
  Object.assign(key.shadow.camera,{left:-125,right:125,top:125,bottom:-125,near:1,far:420});
  key.shadow.normalBias=.7;
  key.shadow.bias=-.0003;
  const fill=new T.DirectionalLight(0x70cfff,2.6);
  fill.position.set(75,80,-130);
  const lavaLight=new T.PointLight(0xff5d28,16500,300,2);
  lavaLight.position.set(25,-23,65);
  scene.add(key,fill,lavaLight,new T.HemisphereLight(0xffedff,0x9d6dfc,1.6));
  return key;
}
