import * as T from "three";
import {MeshoptDecoder} from "three/addons/libs/meshopt_decoder.module.js";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {clone as cloneSkeleton} from "three/addons/utils/SkeletonUtils.js";

export type AssetProfile = "authored" | "prototype";
export type Motion = "idle" | "run" | "jump" | "dash" | "push" | "hit" | "fall" | "victory";
type Vec3 = [number, number, number];
export type ModelConfig = {
  id:string; label?:string; file:string; axis?:"Y"|"Z"; profile?:AssetProfile;
  yawDegrees?:number; scale?:number|Vec3; offset?:Vec3; ground?:boolean;
  vertexStyle?:"animated-v1"|null; limbs?:string[]; glow?:boolean; receiveShadow?:boolean; clips?:Partial<Record<Motion,string>>;
};
export type Placement = {position:Vec3; scale:number; yawDegrees?:number};
type Decor = ModelConfig & {placements:Placement[]; autoplay?:string};
type WithDefaults<T> = {defaults:Partial<ModelConfig>} & T;
type ArenaConfig = {models:Decor[];wall?:Placement & {model:string}};
export type LoadedModel = {scene:T.Group; animations:T.AnimationClip[]; config:ModelConfig};
export type ModelPart = {mesh:T.Mesh;matrix:T.Matrix4};
type PreparePrototype = (scene:T.Group, config:ModelConfig, kind:"character"|"tile"|"environment")=>void;

export function headsetEnabled(){
  try{return localStorage.getItem("last-one-headset")==="on";}catch{return false;}
}
export function displayHeadset(object:T.Object3D,show:boolean){
  const headset=object.getObjectByName("Headset");
  if(headset)headset.visible=show;
}
const loader=new GLTFLoader();
// Character models are meshopt-compressed (see pack-models.sh).
loader.setMeshoptDecoder(MeshoptDecoder);
const cache=new Map<string,ReturnType<GLTFLoader["loadAsync"]>>();
const motions: Motion[]=["idle","run","jump","dash","push","hit","fall","victory"];

async function readConfig<T>(name:string):Promise<T>{
  const response=await fetch("/assets/config/"+name+".json",{cache:"no-cache"});
  if(!response.ok) throw new Error("Не удалось загрузить конфигурацию "+name);
  return response.json();
}

function prepareAnimatedPack(scene:T.Group){
  const body=new T.MeshStandardMaterial({vertexColors:true,roughness:.63,metalness:0});
  const face=new T.MeshStandardMaterial({vertexColors:true,roughness:.34,metalness:0});
  const eyes=new T.MeshStandardMaterial({vertexColors:true,roughness:.36,metalness:0,
    emissive:0xffaf35,emissiveIntensity:.24});
  scene.traverse(node=>{
    if(!(node instanceof T.Mesh)) return;
    if(!node.geometry.hasAttribute("normal")) node.geometry.computeVertexNormals();
    const color=node.geometry.getAttribute("color");
    if(color?.normalized){
      const linear=new Float32Array(color.count*3);
      const rgb=new T.Color();
      for(let i=0;i<color.count;i++){
        rgb.setRGB(color.getX(i),color.getY(i),color.getZ(i),T.SRGBColorSpace);
        rgb.toArray(linear,i*3);
      }
      node.geometry.setAttribute("color",new T.BufferAttribute(linear,3));
    }
    node.material=node.name.startsWith("eye_")?eyes:node.name==="face"?face:body;
  });
  // Accessory geometry is exported in bind pose as sibling nodes. Attach it
  // to the animated parts so gloves, shoes and facial details move with them.
  const groups={
    head:/^(face|eye_.*|ear_.*|ear_inner_.*|helmet_visor|plume|headband|mask|visor|antenna|antenna_tip|spike_.*|snout)$/,
    torso:/^(pocket|drawstring_.*|crown_badge|backpack|chest_panel|tail|armor_emblem|scarf_tail|robot_panel|shadow_symbol)$/,
    arm_L:/^glove_L$/,arm_R:/^glove_R$/,leg_L:/^shoe_L$/,leg_R:/^shoe_R$/,
  };
  for(const [name,pattern] of Object.entries(groups)){
    const parent=scene.getObjectByName(name);
    if(!parent) continue;
    const children:T.Object3D[]=[];
    scene.traverse(node=>{if(pattern.test(node.name)) children.push(node);});
    for(const child of children) parent.attach(child);
  }
}
// Loading progress for the start screen (models counted as they finish).
const progress={total:0,done:0};
const report=()=>window.dispatchEvent(new CustomEvent("last-one-loading",{detail:{...progress}}));
export async function loadModel(config:ModelConfig,kind:Parameters<PreparePrototype>[2],prepare:PreparePrototype):Promise<LoadedModel>{
  const url="/assets/models/"+config.file+(config.file.startsWith("royale/")?"?v=islands-19":"");
  let request=cache.get(url);
  if(!request){
    progress.total++;report();
    // A flaky phone connection (or a server waking up) must not break the game: retry twice.
    const attempt=async()=>{
      let last:unknown;
      for(let i=0;i<3;i++){
        try{return await loader.loadAsync(i?url+(url.includes("?")?"&":"?")+"retry="+i:url);}
        catch(error){last=error;console.warn("model",url,error);await new Promise(r=>setTimeout(r,600*(i+1)));}
      }
      // Some phones fail to unpack a compressed model: fall back to the plain (bigger) copy.
      if(url.includes("/royale/")){
        try{return await loader.loadAsync(url.replace("/royale/","/royale-raw/"));}catch(error){console.warn("raw model",error);}
      }
      throw last;
    };
    request=attempt().catch(error=>{cache.delete(url);throw error;});
    request.then(()=>{progress.done++;report();},()=>{});
    cache.set(url,request);
  }
  try{
    const gltf=await request;
    const object=cloneSkeleton(gltf.scene) as T.Group;
    if(config.profile==="prototype"){
      object.traverse(node=>{
        if(node instanceof T.Mesh) node.geometry=node.geometry.clone();
      });
      prepare(object,config,kind);
    }
    if(kind==="character" && config.file.startsWith("royale/")){
      if(config.id==="hoodie") displayHeadset(object,headsetEnabled());
      object.traverse(node=>{
        if(!(node instanceof T.Mesh)) return;
        const m=node.material;
        if(m instanceof T.MeshBasicMaterial){m.toneMapped=false; return;}
        if(!(m instanceof T.MeshStandardMaterial))return;
        const light=config.id;
        const color=light==="hoodie"?"vec3(1.,.22,.008)":light==="ninja"?"vec3(.002,.18,.52)":"vec3(0.)";
        m.customProgramCacheKey=()=>"royale-"+light;
        m.onBeforeCompile=shader=>{
          shader.vertexShader="varying vec3 xyz;\n"+shader.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\n xyz=position;");
          shader.fragmentShader="varying vec3 xyz;\n"+shader.fragmentShader.replace("#include <opaque_fragment>",`
            float rim=pow(1.-max(0.,dot(normal,normalize(vViewPosition))),3.);
            vec3 edge=mix(vec3(.67,.106,.27),vec3(.18,.46,.98),smoothstep(-.6,.6,normal.x));
            // Detail fades at game distance to avoid flickering on a moving silhouette.
            float detail=1.-smoothstep(.003,.009,length(fwidth(xyz)));
            vec3 thread=floor(xyz*455.);
            vec3 v=fract(thread*.1031);
            v+=dot(v,v.yzx+33.33);
            float weave=fract((v.x+v.y)*v.z)-.5;
            outgoingLight*=1.+.118*detail*weave;
            outgoingLight+=rim*edge*(.25+1.03*max(normal.y,0.));
            outgoingLight+=.095*diffuseColor.rgb*max(.1,normal.y+.27);
            // Reflections slide over the curved visor as the viewing angle changes.
            ${light==="astronaut" ? `if(xyz.z>.261){
              vec3 view=normalize(vViewPosition);
              vec3 refl=reflect(-view,normal);
              float stripe=exp(-pow(abs(refl.y-.14*refl.x-.34)*7.,2.));
              float arc=exp(-pow(abs(refl.y-.32*refl.x+.55)*12.,2.));
              outgoingLight*=.57;
              outgoingLight+=vec3(.023,.093,.31)*stripe*max(0.,refl.z)*smoothstep(-.75,.6,-refl.x)+vec3(.074,.01,.24)*arc*smoothstep(-.91,.66,refl.x);
              outgoingLight+=vec3(.06,.35,.65)*pow(1.-max(.0,dot(normal,view)),2.);
            }`:""}
            vec2 dist=vec2(abs(xyz.x)-.088,max(abs(xyz.y-.08)-.042,0.));
            outgoingLight+=${color}*.89*exp(-dot(dist,dist)*690.)*smoothstep(.215,.235,xyz.z);
            #include <opaque_fragment>`);
        };
      });
    }
    const axis=new T.Group();
    if(config.axis==="Z") axis.rotation.x=-Math.PI/2;
    axis.add(object);
    const oriented=new T.Group();
    oriented.rotation.y=T.MathUtils.degToRad(config.yawDegrees??0);
    oriented.add(axis);
    if(config.ground){
      const box=new T.Box3().setFromObject(oriented);
      if(!box.isEmpty()) oriented.position.y=-box.min.y;
    }
    if(config.vertexStyle==="animated-v1") prepareAnimatedPack(object);
    const scene=new T.Group();
    if(Array.isArray(config.scale)) scene.scale.fromArray(config.scale);
    else scene.scale.setScalar(config.scale??1);
    if(config.offset) scene.position.fromArray(config.offset);
    scene.add(oriented);
    scene.updateMatrixWorld(true);
    return {scene,animations:gltf.animations,config};
  } catch(error){
    throw new Error("Не удалось загрузить модель "+config.file,{cause:error});
  }
}

export function parts(model:T.Group){
  const result:ModelPart[]=[];
  model.traverse(node=>{
    if(node instanceof T.Mesh) result.push({mesh:node,matrix:node.matrixWorld.clone()});
  });
  return result;
}

// Small pre-rendered portraits for the menus (public/art/portraits), so menus don't need the 3D models.
export type Portrait={id:string;label:string;canvas:HTMLCanvasElement};
function loadPortraits(configs:ModelConfig[]):Promise<Portrait[]>{
  return Promise.all(configs.map(config=>new Promise<Portrait>(resolve=>{
    const canvas=document.createElement("canvas");canvas.width=216;canvas.height=224;
    const img=new Image();
    img.onload=()=>{canvas.getContext("2d")!.drawImage(img,0,0,216,224);resolve({id:config.id,label:config.label??config.id,canvas});};
    img.onerror=()=>resolve({id:config.id,label:config.label??config.id,canvas});
    img.src="/art/portraits/"+config.id+".webp?v=4";
  })));
}
// Only your own character (and the tiles) are needed to start; the others stream in afterwards.
export async function loadArena(prepare:PreparePrototype,firstSkin?:string|null){
  const [skinConfig,tileConfig,env]=await Promise.all([
    readConfig<WithDefaults<{characters:ModelConfig[]}>>("characters"),
    readConfig<WithDefaults<{states:ModelConfig[]}>>("tiles"),
    readConfig<ArenaConfig>("environment"),
  ]);
  const names=skinConfig.characters.map(entry=>entry.id);
  const states=["intact","cracked","warning","falling"];
  const get=(models:ModelConfig[],id:string)=>{
    const config=models.find(entry=>entry.id===id);
    if(!config) throw new Error("В конфигурации отсутствует модель "+id);
    return config;
  };
  const configs=names.map(id=>({...skinConfig.defaults,...get(skinConfig.characters,id)}));
  const firstIndex=Math.max(0,names.indexOf(firstSkin??""));
  // If your saved fighter can't be loaded, start with the default one instead of failing.
  const loadFirst=()=>loadModel(configs[firstIndex],"character",prepare).catch(error=>{
    if(firstIndex===0) throw error;
    console.warn(error);
    return loadModel(configs[0],"character",prepare);
  });
  const [first,portraits,tiles,decor,wall]=await Promise.all([
    loadFirst(),
    loadPortraits(configs),
    Promise.all(states.map(id=>loadModel({...tileConfig.defaults,...get(tileConfig.states,id)},"tile",prepare))),
    Promise.all(env.models.map(async config=>({model:await loadModel(config,"environment",prepare),config}))),
    env.wall?.model?loadModel({id:"wall",file:env.wall.model},"environment",prepare):undefined
  ]);
  // Until a character's model arrives it is shown with yours; "last-one-model" says when to swap.
  const characters:LoadedModel[]=configs.map(()=>first);
  const ready=(i:number)=>characters[i]?.config.id===configs[i].id;
  const pending=new Map<number,Promise<void>>();
  const failedAt=new Map<number,number>();
  // Fetch one fighter now (the one on screen jumps the queue); failures are retried on the next ask.
  const need=(i:number)=>{
    if(ready(i)||!configs[i]) return Promise.resolve();
    let job=pending.get(i);
    if(!job && performance.now()<(failedAt.get(i)??-1e9)+4000) return Promise.resolve();
    if(!job){
      job=loadModel(configs[i],"character",prepare)
        .then(model=>{characters[i]=model;window.dispatchEvent(new CustomEvent("last-one-model",{detail:i}));})
        .catch(error=>{failedAt.set(i,performance.now());console.warn(error);})
        .finally(()=>{pending.delete(i);});
      pending.set(i,job);
    }
    return job;
  };
  // Call once the game is up: fetch the rest, three at a time, so they never slow the start.
  const streamRest=async()=>{
    const queue=configs.map((_,i)=>i).filter(i=>!ready(i));
    const worker=async()=>{for(let i=queue.shift();i!==undefined;i=queue.shift()) await need(i);};
    await Promise.all([worker(),worker(),worker()]);
  };
  return {characters,portraits,streamRest,need,ready,failed:(i:number)=>failedAt.has(i)&&!ready(i),tiles,decor,wall,wallPlacement:env.wall};
}

export function cloneModel(model:LoadedModel){
  const root=cloneSkeleton(model.scene);
  root.traverse(node=>{
    if(node instanceof T.Mesh){node.castShadow=true;node.receiveShadow=model.config.receiveShadow??true;}
  });
  return root;
}

export function makeActions(model:LoadedModel,root:T.Object3D){
  if(!model.animations.length) return undefined;
  const mixer=new T.AnimationMixer(root);
  const actions:Partial<Record<Motion,T.AnimationAction>>={};
  for(const motion of motions){
    const name=model.config.clips?.[motion]??motion;
    const clip=model.animations.find(candidate=>candidate.name.toLowerCase()===name.toLowerCase());
    if(!clip) continue;
    const action=mixer.clipAction(clip);
    if(model.config.vertexStyle==="animated-v1"){
      const duration={jump:.5,push:10/30,dash:9/30,fall:.59} as const;
      if(motion==="jump"||motion==="push"||motion==="dash"||motion==="fall") action.setDuration(duration[motion]);
    }
    if(!["idle","run"].includes(motion)){
      action.setLoop(T.LoopOnce,1);
      action.clampWhenFinished=true;
    }
    actions[motion]=action;
  }
  return {mixer,actions};
}

export function releaseAssets(){
  const geometry=new Set<T.BufferGeometry>();
  const materials=new Set<T.Material>();
  const textures=new Set<T.Texture>();
  for(const pending of cache.values()) void pending.then(model=>{
    model.scene.traverse(node=>{
      if(!(node instanceof T.Mesh)) return;
      if(!geometry.has(node.geometry)){
        geometry.add(node.geometry);
        node.geometry.dispose();
      }
      for(const material of Array.isArray(node.material)?node.material:[node.material]){
        if(materials.has(material)) continue;
        materials.add(material);
        for(const value of Object.values(material)){
          if(value instanceof T.Texture&&!textures.has(value)){
            textures.add(value);value.dispose();
          }
        }
        material.dispose();
      }
    });
  }).catch(()=>{});
  cache.clear();
}




