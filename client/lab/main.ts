import * as T from "three";
import {cloneModel,loadModel,releaseAssets} from "../arena-assets";
import type {Motion} from "../arena-assets";
import {makeLava,preparePrototype} from "../render-materials";
import {makeFighter} from "./animation";
import {makeCamera} from "./camera";
import type {View} from "./camera";
import {effects} from "./effects";
import {caldera,shelves} from "../caldera";
import {lightLab} from "./lighting";
import {configure,profiles} from "./quality";
import type {Quality} from "./quality";

function element<K extends HTMLElement>(id:string):K{
  const result=document.getElementById(id);
  if(!result) throw Error("Элемент лаборатории недоступен: "+id);
  return result as K;
}

async function start(){
  const status=element("lab-status");
  const canvas=element<HTMLCanvasElement>("lab-canvas");
  const viewInput=element<HTMLSelectElement>("lab-camera");
  const qualityInput=element<HTMLSelectElement>("lab-quality");
  const motionInput=element<HTMLSelectElement>("lab-motion");
  const tileButton=element<HTMLButtonElement>("lab-tile");
  const capture=element<HTMLButtonElement>("lab-capture");
  const scene=new T.Scene();
  const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:"high-performance"});
  renderer.outputColorSpace=T.SRGBColorSpace;
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.09;
  renderer.shadowMap.type=T.PCFShadowMap;
  const rig=makeCamera(canvas);
  const skyMap=caldera(scene,true);
  scene.add(shelves());
  const key=lightLab(scene);
  const fx=effects(scene);
  const lava=makeLava();
  const lake=new T.Mesh(new T.CircleGeometry(350,72),lava);
  lake.rotation.x=-Math.PI/2;
  lake.position.y=-16;
  scene.add(lake);
  const model=(id:string,file:string,kind:"tile"|"environment",scale:number|[number,number,number],glow=false)=>
    loadModel({id,file,axis:"Z",profile:"prototype",scale,glow,
      offset:kind==="tile"?[0,-15,0]:[0,0,0]},kind,preparePrototype);
  const [fighter,variants]=await Promise.all([
    makeFighter(),
    Promise.all(["intact","cracked","warning","falling"].map((name,i)=>
      model(name,"environment/hex_"+name+".glb","tile",[38.5,50,38.5],i>=2))),
  ]);
  scene.add(fighter.root);
  const coordinates=[[0,0],[-34,59],[-136,-236],[-68,-236],[0,-236],[68,-236],[136,-236],[-170,-177],[-102,-177],[-34,-177],[34,-177],[102,-177],[170,-177],[-204,-118],[-136,-118],[-68,-118],[0,-118],[68,-118],[136,-118],[204,-118],[-238,-59],[-170,-59],[-102,-59],[-34,-59],[34,-59],[102,-59],[170,-59],[238,-59],[-272,0],[-204,0],[-136,0],[-68,0],[68,0],[136,0],[204,0],[272,0],[-238,59],[-170,59],[-102,59],[34,59],[102,59],[170,59],[238,59],[-204,118],[-136,118],[-68,118],[0,118],[68,118],[136,118],[204,118],[-170,177],[-102,177],[-34,177],[34,177],[102,177],[170,177],[-136,236],[-68,236],[0,236],[68,236],[136,236]];
  const tiles=coordinates.map(([x,z])=>{
    const root=new T.Group();
    root.position.set(x,0,z);
    const shapes=variants.map(cloneModel);
    const accent=0;
    shapes.forEach((shape,stage)=>{shape.visible=stage===accent;root.add(shape);});
    scene.add(root);
    return {root,shapes};
  });
  const testTile=tiles[1];
  let currentQuality:Quality=matchMedia("(pointer:coarse)").matches?"low":"medium";
  let view:View="close";
  let last=0,raf=0,width=0,height=0;
  let crackSince=-1,captureNext=false;
  configure(renderer,key,currentQuality);
  qualityInput.value=currentQuality;
  viewInput.value=view;
  function fit(){
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(w===width&&h===height) return;
    width=w;height=h;
    renderer.setSize(w,h,false);
    rig.camera.aspect=w/Math.max(1,h);
    rig.camera.updateProjectionMatrix();
    rig.view(view,true);
  }
  status.textContent=fighter.profile==="prototype"?"Техническая сцена · Hoodie из стартер-пака":"Сцена готова";
  viewInput.addEventListener("change",()=>{
    view=viewInput.value as View;
    rig.view(view);
  });
  motionInput.addEventListener("change",()=>fighter.select(motionInput.value as Motion));
  qualityInput.addEventListener("change",()=>{
    currentQuality=qualityInput.value as Quality;
    configure(renderer,key,currentQuality);
    renderer.setSize(width,height,false);
  });
  tileButton.addEventListener("click",()=>{crackSince=performance.now();});
  capture.addEventListener("click",()=>{captureNext=true;});
  function frame(now:number){
    fit();
    const dt=last?Math.min(.07,(now-last)/1000):0;
    last=now;
    fighter.update(dt);
    const tileAge=crackSince<0?0:(now-crackSince)/1000;
    const state=crackSince<0||tileAge>=3.5?0:tileAge<.55?1:tileAge<1.2?2:3;
    testTile.shapes.forEach((shape,index)=>{shape.visible=index===state;});
    const fall=state===3?tileAge-1.2:0;
    testTile.root.visible=fall<.8;
    testTile.root.position.y=state===2?Math.sin(now*.037)*1.5:-fall*fall*135;
    testTile.root.rotation.z=fall*.55;
    fx.update(now*.001,profiles[currentQuality].sparks,fighter.root,fall>0&&fall<.8?fall/.8:0);
    skyMap.update(now*.001,false,currentQuality==="low");
    lava.uniforms.clock.value=now*.001;
    rig.update(dt);
    renderer.render(scene,rig.camera);
    if(captureNext){
      captureNext=false;
      const shot=view;
      canvas.toBlob(blob=>{
        if(!blob) return;
        const url=URL.createObjectURL(blob);
        const link=document.createElement("a");
        link.href=url;
        link.download="last-one-"+shot+".png";
        link.click();
        setTimeout(()=>URL.revokeObjectURL(url),1000);
      },"image/png");
    }
    raf=requestAnimationFrame(frame);
  }
  raf=requestAnimationFrame(frame);
  window.addEventListener("pagehide",event=>{
    if(event.persisted) return;
    cancelAnimationFrame(raf);
    rig.orbit.dispose();
    const geometry=new Set<T.BufferGeometry>();
    const materials=new Set<T.Material>();
    scene.traverse(node=>{
      if(node instanceof T.Mesh||node instanceof T.Points){
        geometry.add(node.geometry);
        for(const part of Array.isArray(node.material)?node.material:[node.material]) materials.add(part);
      }
    });
    geometry.forEach(item=>item.dispose());
    materials.forEach(item=>item.dispose());
    key.shadow.dispose();
    if(scene.background instanceof T.Texture) scene.background.dispose();
    skyMap.dispose();
    renderer.dispose();
    releaseAssets();
  });
}
void start().catch(error=>{
  console.error(error);
  element("lab-status").textContent=error instanceof Error?error.message:"Не удалось загрузить сцену.";
});
