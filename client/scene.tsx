import * as T from "three";
import {MoveFx} from "./move-fx";
import {OrbitControls} from "three/addons/controls/OrbitControls.js";
import {createPortal} from "react-dom";
import {displayHeadset,headsetEnabled,cloneModel,loadArena,makeActions,parts,releaseAssets} from "./arena-assets";
import type {Motion,Placement} from "./arena-assets";
import {Course,type Gate,type Layout} from "./course";
import {ChaseCamera} from "./chase";
import {ChampionHall} from "./hall";
import {caldera,shelves,wallFocus} from "./caldera";
import {makeLava,preparePrototype} from "./render-materials";
import {useEffect,useState} from "react";
import {createRoot} from "react-dom/client";

type CameraMode = "chase" | "auto" | "wide" | "free";
type Quality = "low" | "medium" | "high";
type Tile = {layer?:number;x:number;y:number;falls_at:number;height?:number};
type Fighter = {shield?:number;flash?:number;skill?:number;layer?:number;drop_ticks?:number;place?:number;id:number;name?:string;flag?:string;x:number;y:number;alive:boolean;skin?:number;air?:number;flip?:boolean;lift?:number;elevation?:number;pulse?:number;dash_flash?:number;hit_flash?:number};
type Snapshot = {tick:number;tiles:Tile[];fighters:Fighter[];over?:boolean;winner?:number|null};
type Frame = {gateTick?:number;race?:boolean;gates?:Gate[];finish?:number;course?:Layout|null;capacity?:number;tiles:Tile[];tick:number;fighters:Fighter[];previous?:Snapshot|null;alpha:number;now:number;winner?:number|null;over?:boolean;you?:number};
type Joint = {node:T.Object3D;rest:T.Quaternion;kind:"arm"|"leg"|"head"|"spine";side:number;ax:number;az:number;vx:number;vz:number};
type Rag = {kind:"die"|"drop";t:number;px:number;py:number;pz:number;vx:number;vy:number;vz:number;rx:number;rz:number;wx:number;wz:number;sunk?:number};
type Actor = {fx?:T.Mesh;asset?:unknown;diveAt?:number;lastDash?:number;joints:Joint[];rag?:Rag;landed?:number;hitSeen?:number;tilt:[number,number];trail:T.Group;bubble:T.Mesh;root:T.Group;rig:T.Group;limbs:T.Group[];angle:number;fall?:number;seenAlive:boolean;wave:T.Mesh;skin:number;animation?:ReturnType<typeof makeActions>;motion?:Motion;action?:T.AnimationAction};
type ModelPart = {mesh:T.Mesh;matrix:T.Matrix4};
type TileBatch = {mesh:T.InstancedMesh;matrix:T.Matrix4};





function clonePart(part:ModelPart){
  const model=new T.Mesh(part.mesh.geometry,part.mesh.material);
  model.applyMatrix4(part.matrix);
  model.castShadow=true;
  model.receiveShadow=true;
  return model;
}

type ArenaAssets=Awaited<ReturnType<typeof loadArena>>;
const WHITE=new T.Color(1,1,1);
// Signature moves (same table as the server's MOVES / FIGHTER_MOVE): name, icon, colour, reach and cone.
export const MOVE_FX=[
  {name:"Толчок",icon:"💥",color:0xffc94d,reach:96,cone:0,info:"Толкает всех рядом"},
  {name:"Хлопок",icon:"👏",color:0xfff2a0,reach:125,cone:.55,info:"Мощный удар перед собой"},
  {name:"Невесомость",icon:"🪐",color:0x9fe8ff,reach:145,cone:0,info:"Отталкивает и замедляет всех вокруг"},
  {name:"Тень",icon:"🌀",color:0xa070ff,reach:72,cone:0,info:"Телепорт вперёд и удар"},
  {name:"Рёв",icon:"🦖",color:0x9dff6a,reach:160,cone:.4,info:"Широкий рёв, сдувает тех, кто впереди"},
  {name:"Ядро",icon:"💣",color:0xffa040,reach:250,cone:.93,info:"Самый дальний выстрел"},
  {name:"Щит-таран",icon:"🛡️",color:0xffd23a,reach:110,cone:.6,info:"Рывок под щитом — тебя не столкнуть"},
  {name:"Царапка",icon:"🐾",color:0xff4fa8,reach:72,cone:.2,info:"Очень сильно, но в упор"},
  {name:"Кожура",icon:"🍌",color:0xfff04a,reach:110,cone:0,info:"Всех рядом заносит и замедляет"},
  {name:"Прыть",icon:"🥕",color:0xff9a3a,reach:70,cone:0,info:"Толчок и ускорение на 2 секунды"},
  {name:"Паутина",icon:"🕸️",color:0xeef2ff,reach:230,cone:.9,info:"Очень далеко, замедляет вдвое"},
  {name:"Огонь",icon:"🔥",color:0xff5a14,reach:190,cone:.75,info:"Струя огня вперёд"},
  {name:"Разряд",icon:"⚡",color:0x39c6ff,reach:135,cone:0,info:"Электро-волна во все стороны"},
  {name:"Кря!",icon:"📢",color:0xfff7b0,reach:150,cone:0,info:"Оглушительное кря: толкает и тормозит"},
  {name:"Вой",icon:"🐺",color:0xb8c8ff,reach:150,cone:0,info:"Замедляет всех в большом радиусе"},
  {name:"Укус",icon:"🐍",color:0x7dff4a,reach:85,cone:.5,info:"Вблизи: толкает и замедляет"},
  {name:"Объятия",icon:"🐻",color:0xffb27a,reach:120,cone:.3,info:"Притягивает соперника к себе"},
  {name:"Вихрь",icon:"🍃",color:0x8dff9a,reach:95,cone:0,info:"Сильный вихрь и короткое ускорение"},
  {name:"Цунами",icon:"🌊",color:0x2e9bff,reach:200,cone:.6,info:"Большая волна вперёд"},
  {name:"Подкоп",icon:"⛏️",color:0xc8a070,reach:80,cone:0,info:"1,5 секунды неуязвим и толкает рядом"},
  {name:"Бросок",icon:"🌑",color:0xc070ff,reach:90,cone:.7,info:"Длинный прыжок-рывок с ударом"},
  {name:"Таран",icon:"🐂",color:0xff6a3a,reach:110,cone:.6,info:"Рывок вперёд, сносит всех на пути"},
  {name:"Хватка",icon:"🐊",color:0x5aff7a,reach:140,cone:.6,info:"Хватает и тянет к себе"},
];
export const FIGHTER_MOVE=MOVE_FX.map((_,i)=>i);
(window as any).lastOneMoves={fx:MOVE_FX,map:FIGHTER_MOVE};
const FALL_VIEW=1900;
// The next floor down is drawn darker so the floor you stand on reads clearly.
const BELOW=new T.Color(.34,.3,.42);
const tint=new T.Color();
// Warning colour for a tile about to fall: warm orange two seconds before, then a fast red blink.
function warnColor(left:number,now:number,dim:boolean){
  if(left>60) return dim?BELOW:WHITE;
  const k=1-Math.max(0,left)/60;
  const blink=left<24?(.5+.5*Math.sin(now*.03)):1;
  tint.setRGB(1+.9*k*blink,1-.55*k,1-.75*k);
  if(dim) tint.multiply(BELOW);
  return tint;
}
// Phones: render fewer pixels and skip the real-time shadow pass on low/medium (fighters keep their
// soft blob shadows). A phone screen at 3x density drawn at 2x was the biggest cost in busy rooms.
const touchDevice = typeof matchMedia==="function" && matchMedia("(pointer:coarse)").matches;
const tier = touchDevice
  ? {low:{dpr:1,embers:10,shadow:0},medium:{dpr:1.35,embers:20,shadow:0},high:{dpr:1.75,embers:40,shadow:1024}}
  : {low:{dpr:1.25,embers:18,shadow:0},medium:{dpr:1.75,embers:36,shadow:1024},high:{dpr:2.25,embers:70,shadow:2048}};
let cameraMode:CameraMode="chase";
let quality:Quality = "medium";
try {
  const saved = localStorage.getItem("last-one-quality-v3");
  // One camera for everyone: behind the fighter. Other modes are no longer offered.
  if (saved === "low" || saved === "medium" || saved === "high") quality = saved;
} catch { /* storage can be disabled in a WebView */ }


function createEmberTexture(){
  const size=32;
  const bytes=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++) for(let x=0;x<size;x++){
    const r=Math.hypot(x-15.5,y-15.5)/15.5;
    const index=(x+y*size)*4;
    bytes[index]=255;bytes[index+1]=226;bytes[index+2]=183;
    bytes[index+3]=Math.round(255*Math.pow(Math.max(0,1-r*r),3));
  }
  const map=new T.DataTexture(bytes,size,size);
  map.minFilter=T.LinearFilter;
  map.magFilter=T.LinearFilter;
  map.needsUpdate=true;
  return map;
}
class Arena3D {
  private readonly renderer:T.WebGLRenderer;
  private readonly scene=new T.Scene();
  private readonly moveFx=new MoveFx(this.scene);
  private lastPulse=new Map<number,number>();
  private readonly camera=new T.PerspectiveCamera(39,1,5,3300);
  private readonly hall:ChampionHall;
  private readonly skyMap=caldera(this.scene);
  private readonly scenery=new T.Group();
  private readonly course=new Course();
  private layer=0;
  private deathAt=0;
  private wallClamped=false;
  private watchingFall=false;
  private readonly keyOffset=new T.Vector3(-250,490,400);
  private readonly jointEuler=new T.Euler();
  private readonly jointTurn=new T.Quaternion();
  private readonly molten=new T.Mesh(new T.CircleGeometry(352,64),makeLava());
  private readonly uplight=new T.PointLight(0xff682b,62000,590,2);
  private readonly chase=new ChaseCamera();
  private readonly orbit:OrbitControls;
  private readonly orbitShift=new T.Vector3();
  private activeCameraMode?:CameraMode;
  private largeArena=false;

  private readonly viewCenter=new T.Vector3();
  private readonly focus=new T.Vector3(0,24,0);
  private readonly desiredFocus=new T.Vector3();
  private lastCameraFrame=0;
  private nextCameraFit=0;
  private lastRoundTick=0;
  private readonly goal=new T.Vector3();
  private readonly key=new T.DirectionalLight(0xffefde,2.35);
  
  private readonly collapseTimes=new Map<string,number>();
  private readonly tileBatches:TileBatch[][];
  private readonly tilePose=new T.Object3D();
  private readonly batchMatrix=new T.Matrix4();
  private readonly actors=new Map<number,Actor>();
  private readonly decorMixers:T.AnimationMixer[]=[];
  private lastRenderTime=0;


  private readonly localMarker=new T.Mesh(new T.RingGeometry(.87,1,40),new T.MeshBasicMaterial({
    color:0xffdd62,transparent:true,opacity:.9,depthWrite:false
  }));
  private readonly shadowMaterial=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:"varying vec2 point; void main(){point=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader:"varying vec2 point; void main(){float edge=1.-smoothstep(.07,1.,dot(point,point)); gl_FragColor=vec4(.046,.012,.075,edge*.5);}"
  });
  private readonly shadowShape=new T.CircleGeometry(22,20);
  private readonly shadows=new Map<number,T.Mesh>();
  private readonly waveShape=new T.RingGeometry(.87,1,40);
  private readonly emberTexture=createEmberTexture();
  private readonly sparkGeometry=new T.BufferGeometry();
  private readonly sparkPositions=new Float32Array(94*3);
  private readonly sparkSeeds=Array.from({length:70},(_,i)=>[Math.sin(i*2.39)*310,Math.cos(i*3.77)*280,(i*67)%193,i%7]);
  private readonly sparks:T.Points;
  private currentQuality?:Quality;
  private lastSize="";
  private fpsFrames=0;
  private fpsSince=0;
  private slowFrames=0;
  private fastFrames=0;
  private autoLowered=false;

  constructor(private readonly canvas:HTMLCanvasElement,private readonly art:ArenaAssets) {
    this.renderer=new T.WebGLRenderer({canvas,antialias:quality!=="low",alpha:true,powerPreference:"high-performance"});
    this.tileBatches=art.tiles.map(model=>parts(model.scene).map(part=>{
      const mesh=new T.InstancedMesh(part.mesh.geometry,part.mesh.material,1100);
      mesh.count=0;
      mesh.frustumCulled=false;
      mesh.castShadow=true;
      mesh.receiveShadow=true;
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      // Allocate per-instance colour before the first render so the floor below can be dimmed.
      mesh.setColorAt(0,WHITE);
      mesh.instanceColor!.setUsage(T.DynamicDrawUsage);
      this.scene.add(mesh);
      return {mesh,matrix:part.matrix};
    }));
    this.hall=new ChampionHall(canvas,art.characters,i=>art.ready?.(i)??true,i=>art.need?.(i),i=>art.failed?.(i)??false);
    this.renderer.outputColorSpace=T.SRGBColorSpace;
    this.renderer.toneMapping=T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure=1.10;
    this.renderer.shadowMap.type=T.PCFShadowMap;

    this.scene.fog=new T.Fog(0x25132f,1450,4200);
    this.scene.add(new T.HemisphereLight(0xfff5ff,0xbd73ff,1.69),new T.AmbientLight(0xffe7d1,.16));
    this.key.position.set(-250,490,400);
    const edge=new T.DirectionalLight(0x66baff,2.55);
    edge.position.set(290,90,-310);
    this.scene.add(edge);
    this.key.castShadow=true;
    Object.assign(this.key.shadow.camera,{left:-300,right:300,top:300,bottom:-300,near:15,far:1050});
    this.key.shadow.normalBias=1.5;
    this.key.shadow.bias=-.00035;
    this.scene.add(this.key);
    const uplight=this.uplight;
    uplight.position.set(24,-32,125);
    this.scene.add(uplight);
    this.camera.position.set(0,500,450);
    this.orbit=new OrbitControls(this.camera,canvas);
    this.chase.bind(canvas);
    this.orbit.enabled=false;
    this.orbit.enableDamping=true;
    this.orbit.enablePan=false;
    this.orbit.minDistance=130;
    this.orbit.maxDistance=1650;
    this.orbit.maxPolarAngle=Math.PI*.46;

    const molten=this.molten;
    molten.rotation.x=-Math.PI/2;
    molten.position.y=-26;
    this.scene.add(molten,this.course.root,this.key.target);
    this.buildWalls();
    this.localMarker.rotation.x=-Math.PI/2;
    this.localMarker.visible=false;
    this.scene.add(this.localMarker);
    this.scene.add(this.scenery);
    this.sparkGeometry.setAttribute("position",new T.BufferAttribute(this.sparkPositions,3).setUsage(T.DynamicDrawUsage));
    this.sparks=new T.Points(this.sparkGeometry,new T.PointsMaterial({
      color:0xff713f,map:this.emberTexture,size:8,transparent:true,opacity:.88,depthWrite:false,blending:T.AdditiveBlending
    }));
    this.sparks.frustumCulled=false;
    this.scene.add(this.sparks);
    window.addEventListener("pagehide",event=>{if (!event.persisted) this.dispose();},{once:true});
  }

  private buildWalls() {
    if(!this.art.wall) this.scenery.add(shelves());
    const place=(model:ArenaAssets["characters"][number],placement:Placement,autoplay?:string)=>{
      const holder=new T.Group();
      const object=cloneModel(model);
      holder.add(object);
      holder.position.fromArray(placement.position);
      holder.scale.setScalar(placement.scale);
      holder.rotation.y=T.MathUtils.degToRad(placement.yawDegrees??0);
      this.scenery.add(holder);
      const clip=autoplay&&model.animations.find(animation=>animation.name===autoplay);
      if(clip){
        const mixer=new T.AnimationMixer(object);
        mixer.clipAction(clip).play();
        this.decorMixers.push(mixer);
      }
    };
    for(const {model,config} of this.art.decor){
      for(const placement of config.placements) place(model,placement,config.autoplay);
    }
    if(this.art.wall && this.art.wallPlacement) place(this.art.wall,this.art.wallPlacement);
  }
  // Dash effect: a glowing cone stretched behind the fighter plus a few speed streaks.
  private readonly trailCone=new T.ConeGeometry(1,1,18,1,true).rotateX(-Math.PI/2).translate(0,0,.5);
  private readonly streak=new T.BoxGeometry(1,1,1);
  private makeTrail(){
    const group=new T.Group();
    const glow=new T.MeshBasicMaterial({color:0x6ff6ff,transparent:true,opacity:0,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide});
    const cone=new T.Mesh(this.trailCone,glow);cone.name="cone";group.add(cone);
    for(let i=0;i<5;i++){
      const line=new T.Mesh(this.streak,glow);
      line.position.set((i-2)*7,8+((i*7)%5)*7,0);line.userData.offset=i;group.add(line);
    }
    group.visible=false;
    this.scene.add(group);
    return group;
  }
  private newActor(skin:number):Actor {
    const root=new T.Group();
    const rig=new T.Group();
    root.add(rig);
    const limbs:T.Group[]=[];
    const asset=this.art.characters[skin]??this.art.characters[0];
    const authored=asset.config.profile!=="prototype" || asset.animations.length>0;
    const object=authored?cloneModel(asset):undefined;
    const animation=object?makeActions(asset,object):undefined;
    if(object){
      rig.add(object);
      for(const name of asset.config.limbs??[]){
        const limb=object.getObjectByName(name);
        if(limb instanceof T.Group) limbs.push(limb);
      }
    } else for(const part of parts(asset.scene)){
      const model=clonePart(part);
      if(asset.config.limbs?.includes(part.mesh.name)){
        model.updateMatrixWorld(true);
        const bounds=new T.Box3().setFromObject(model);
        const pivot=new T.Group();
        bounds.getCenter(pivot.position);
        pivot.position.y=bounds.max.y-2.16;
        model.position.sub(pivot.position);
        pivot.add(model);
        rig.add(pivot);
        limbs.push(pivot);
      } else rig.add(model);
    }
    this.scene.add(root);
    const contact=new T.Mesh(this.shadowShape,this.shadowMaterial);
    contact.rotation.x=-Math.PI/2;
    this.scene.add(contact);
    this.shadows.set(root.id,contact);
    const wave=new T.Mesh(this.waveShape,new T.MeshBasicMaterial({
      color:0xfed18b,transparent:true,depthWrite:false,opacity:.7
    }));
    wave.rotation.x=-Math.PI/2;
    this.scene.add(wave);

    const bubble=new T.Mesh(new T.SphereGeometry(42,20,12),new T.MeshBasicMaterial({color:0x42fdff,transparent:true,opacity:.14,depthWrite:false,blending:T.AdditiveBlending}));
    bubble.position.y=30;
    root.add(bubble);
    // Rigid body parts of the authored characters: these become the ragdoll's joints.
    const joints:Joint[]=[];
    if(object) for(const [name,kind,side] of [["ArmL","arm",1],["ArmR","arm",-1],["LegL","leg",1],["LegR","leg",-1],["Head","head",0],["Spine","spine",0]] as const){
      const node=object.getObjectByName(name);
      if(node) joints.push({node,rest:node.quaternion.clone(),kind,side,ax:0,az:0,vx:0,vz:0});
    }
    // Cone moves (fire, web, cannonball…) flash a fan in front of the fighter.
    const mv=MOVE_FX[FIGHTER_MOVE[skin]??0];
    let fx:T.Mesh|undefined;
    if(mv.cone>0){
      const half=Math.acos(mv.cone);
      const geo=new T.CircleGeometry(1,28,Math.PI/2-half,2*half);geo.rotateX(Math.PI/2);
      fx=new T.Mesh(geo,new T.MeshBasicMaterial({color:mv.color,transparent:true,opacity:0,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending}));
      fx.visible=false;this.scene.add(fx);
    }
    return {fx,joints,tilt:[0,0],trail:this.makeTrail(),root,rig,bubble,limbs,angle:0,seenAlive:false,wave,skin,animation};
  }

  setHeadset(show:boolean){
    for(const obj of this.art.characters)if(obj.config.id==="hoodie")displayHeadset(obj.scene,show);
    for(const actor of this.actors.values())displayHeadset(actor.root,show);
    this.hall.setHeadset(show);
    return this.portraits("hoodie")[0];
  }

  portraits(only?:string){
    if(!only) return this.art.portraits;
    const viewport=new T.Scene();
    const camera=new T.OrthographicCamera(-36,36,38,-38,1,280);
    camera.position.set(-57,52,154);
    camera.lookAt(0,30,0);
    const key=new T.DirectionalLight(0xffefe3,2.45);
    key.position.set(-4,8,6);
    const edge=new T.DirectionalLight(0x6ecbff,3.3);
    edge.position.set(3,3,-3);
    viewport.add(key,edge,new T.HemisphereLight(0xfffaff,0xc886ff,1.78));
    this.renderer.setSize(216,224,false);
    this.renderer.setClearColor(0,0);
    this.lastSize="";
    return this.art.characters.filter(a=>!only || a.config.id===only).map(asset=>{
      const model=cloneModel(asset);
      viewport.add(model);
      this.renderer.render(viewport,camera);
      const canvas=document.createElement("canvas");
      canvas.width=216;
      canvas.height=224;
      canvas.getContext("2d")!.drawImage(this.canvas,0,0);
      viewport.remove(model);
      return {id:asset.config.id,label:asset.config.label,canvas};
    });
  }

  private resize() {
    const q=tier[quality];
    if(this.currentQuality!==quality){
      this.currentQuality=quality;
      this.renderer.setPixelRatio(Math.min(devicePixelRatio||1,q.dpr));
      this.renderer.shadowMap.enabled=q.shadow>0;
      this.key.shadow.map?.dispose();
      this.key.shadow.map=null;
      this.key.shadow.mapSize.set(q.shadow||512,q.shadow||512);
      this.sparkGeometry.setDrawRange(0,q.embers);
      this.lastSize="";
    }
    const w=this.canvas.clientWidth,h=this.canvas.clientHeight;
    if(!w||!h||this.lastSize===w+"/"+h) return;
    this.lastSize=w+"/"+h;
    this.renderer.setSize(w,h,false);
    this.camera.aspect=w/h;
    // On an upright phone widen the view so the arena keeps about the same width as in landscape.
    const narrow=w/h<1.25;
    this.camera.fov=narrow?Math.min(66,2*Math.atan(Math.tan(39*Math.PI/360)*1.25/(w/h))*180/Math.PI):39;
    this.camera.updateProjectionMatrix();
  }

  showHero(index:number,now:number,finish=false) {
    this.resize();
    const dt=this.lastRenderTime?Math.min(.1,(now-this.lastRenderTime)*.001):0;
    this.lastRenderTime=now;
    if(!this.previewing){
      this.orbit.enabled=false;
      this.chase.stop();
      this.previewing=true;
      this.names.forEach(plate=>plate.remove());
      this.names.clear();
      this.collapseTimes.clear();
    }
    this.hall.draw(this.renderer,index,now,dt,finish);
  }
  lastFrame?:Frame;
  draw(frame:Frame) {
    this.lastFrame=frame;
    this.resize();
    const {now,tick}=frame;
    const finisher=frame.race && frame.fighters.find(f=>f.id===frame.you && f.place);
    if(finisher){this.showHero(finisher.skin??0,now,true);return;}
    // One arena size for every room: always frame it like the big arena.
    const large=!frame.race;
    const me=frame.fighters.find(f=>f.id===frame.you);
    if(me?.alive) this.deathAt=0;
    else if(me && !this.deathAt && this.actors.get(me.id)?.seenAlive) this.deathAt=now;
    // For a moment after your fall the camera stays with you, then switches to the survivors.
    this.watchingFall=Boolean(me && !me.alive && this.deathAt && now-this.deathAt<FALL_VIEW);
    const target=this.watchingFall?me:frame.fighters.find(f=>f.alive&&f.id===frame.you)??frame.fighters.find(f=>f.alive);
    // Floor 0 is left out of snapshots (zero fields are omitted), so a missing layer means 0.
    this.layer=target?(target.layer??0):this.layer;
    const floor=target?.elevation??-185*this.layer;
    this.course.root.visible=!!frame.race;
    this.scenery.visible=!frame.race;
    // The crater wall stays fixed; floors drop inside it.
    this.scenery.position.y=0;
    if(frame.race && frame.gates)this.course.update(frame.gates,frame.course,frame.gateTick??frame.tick-1+frame.alpha,this.camera);
    // On the long course the lava follows the runner.
    this.molten.position.set(0,frame.race?-137:-396,frame.race?(target?.y??0)-600:0);
    this.molten.scale.setScalar(frame.race?4.6:2.35);
    this.uplight.position.set(target?.x??0,floor-32,(target?.y??0)+125);
    this.key.target.position.set(target?.x??0,floor,target?.y??0);
    this.key.position.copy(this.key.target.position).add(this.keyOffset);
    if(frame.tick===0) this.collapseTimes.clear();
    if(this.largeArena!==large){
      this.largeArena=large;
      this.scenery.scale.set(large?1.8:1,1,large?1.8:1);
      this.collapseTimes.clear();
    }
    const t=now*.001;
    if(this.art.tiles[2].config.profile==="prototype"){
      const warningPulse=.78 + .54*(.5+.5*Math.sin(t*10.5));
      for(const {mesh} of this.tileBatches[2]){
        const material=mesh.material;
        if(material instanceof T.MeshStandardMaterial && material.emissive.getHex()!==0){
          material.emissiveIntensity=warningPulse;
        }
      }
    }
    const dt=this.lastRenderTime ? Math.min(.1,(now-this.lastRenderTime)/1000) : 0;
    this.lastRenderTime=now;
    for(const mixer of this.decorMixers) mixer.update(dt);
    this.skyMap.update(t,large,quality==="low");
    this.molten.material.uniforms.clock.value=t;
    let particleCount=tier[quality].embers;
    this.updateCamera(frame);
    wallFocus.value.copy(this.focus);
    for(const batch of this.tileBatches) for(const {mesh} of batch) mesh.count=0;
    for(const tile of frame.tiles){
      // Show the current floor and only the one directly beneath it.
      const depth=(tile.layer??0)-this.layer;
      if(depth<0 || depth>1) continue;
      // Long race track: draw only the stretch around the runner.
      if(frame.race && Math.abs(tile.y-(target?.y??0))>1100) continue;
      const key=tile.layer+"/"+Math.round(tile.x*10)+"/"+Math.round(tile.y*10);
      const left=tile.falls_at-tick;
      if(left>0) this.collapseTimes.delete(key);
      else if(!this.collapseTimes.has(key)) this.collapseTimes.set(key,now);
      const collapsed=this.collapseTimes.get(key);
      // Slower, longer fall (about 1.5 s) so you can watch the floor go.
      const age=collapsed===undefined?0:(now-collapsed)*.018;
      if(age>=28) continue;
      // A touched tile glows for its whole fuse (36 ticks), cracking in the last moments.
      const stage=left<=0?3:left<=36?2:left<=60?1:0;
      // Shake just before falling, then tip over while dropping.
      const shake=left>0&&left<24?Math.sin(now*.06+tile.x)*(24-left)*.06:0;
      this.tilePose.position.set(tile.x+shake,(tile.height??0)-age*age*.3,tile.y+shake*.6);
      this.tilePose.rotation.z=age===0?shake*.01:Math.sin(tile.x+tile.y)*age*.05;
      this.tilePose.rotation.x=age===0?0:Math.cos(tile.x-tile.y)*age*.03;
      this.tilePose.scale.setScalar(1-age*.012);
      this.tilePose.updateMatrix();
      for(const {mesh,matrix} of this.tileBatches[stage]){
        this.batchMatrix.multiplyMatrices(this.tilePose.matrix,matrix);
        mesh.setColorAt(mesh.count,warnColor(left,now,depth>0));
        mesh.setMatrixAt(mesh.count++,this.batchMatrix);
      }
      if(collapsed!==undefined && age<20 && !depth){
        const burst=quality==="low"?7:16;
        for(let i=0;i<burst && particleCount<94;i++){
          const angle=i*2.399;
          const travel=6+age*(1.3+i%4);
          const height=(tile.height??0)+2+age*(6+i%4)-age*age*.39;
          this.sparkPositions.set([tile.x+Math.cos(angle)*travel,height,tile.y+Math.sin(angle)*travel],particleCount++*3);
        }
      }
    }
    for(const batch of this.tileBatches) for(const {mesh} of batch){
      mesh.instanceMatrix.needsUpdate=true;
      if(mesh.instanceColor) mesh.instanceColor.needsUpdate=true;
    }
    const active=new Set(frame.fighters.map(f=>f.id));
    for(const [id,a] of this.actors) if(!active.has(id)){
      this.removeActor(id,a);
    }
    for(const fighter of frame.fighters) this.drawActor(fighter,frame,dt);
    // Big rooms and low graphics: lighter move effects.
    this.moveFx.camera=this.camera;
    this.moveFx.budget=(quality==="low"?.45:quality==="medium"?.75:1)*(frame.fighters.length>10?.6:1);
    this.moveFx.update(dt);
    const mine=frame.you===undefined?undefined:this.actors.get(frame.you);
    this.localMarker.visible=Boolean(mine?.root.visible && mine.fall===undefined);
    if(mine && this.localMarker.visible){
      const player=frame.fighters.find(f=>f.id===frame.you);
      this.localMarker.position.set(mine.root.position.x,(player?.elevation??0)+3.5,mine.root.position.z);
      this.localMarker.scale.setScalar(24);
      const air=player?.air??0;
      const before=frame.previous?.fighters.find(p=>p.id===frame.you);
      this.localMarker.material.color.setHex(0xffe485);
      if(player && before && air>0){
        // Estimate the landing from recent movement. Dash impulse decays with each tick.
        const weight=player.dash_flash?(1-Math.pow(.87,air))/.13:air;
        const x=player.x+(player.x-before.x)*weight;
        const z=player.y+(player.y-before.y)*weight;
        const dest=frame.tiles.find(tile=>{
          const dx=Math.abs(tile.x-x),dz=Math.abs(tile.y-z);
          return (tile.layer??0)===(player.layer??0) && dx<=36.374 && dz+dx/Math.sqrt(3)<=42 && tile.falls_at>frame.tick+air;
        });
        this.localMarker.position.set(x,(dest?.height??(-19-185*this.layer))+4,z);
        this.localMarker.scale.setScalar(17+Math.sin(air*.4)*2);
        this.localMarker.material.color.setHex(dest?0x54ffbf:0xff3852);
      }
    }
    for(let i=0;i<tier[quality].embers;i++){
      const [x,z,phase,speed]=this.sparkSeeds[i];
      this.sparkPositions.set([x+Math.sin(t+i)*8,((phase+t*(15+speed))%193)-38+floor,z+(frame.race?target?.y??0:0)],i*3);
    }
    this.sparkGeometry.setDrawRange(0,particleCount);
    this.sparkGeometry.attributes.position.needsUpdate=true;
    this.renderer.render(this.scene,this.camera);
    this.nameplates(frame);
    if(dt>=.1){
      this.fpsSince=now;
      this.fpsFrames=0;
    }
    this.fpsFrames++;
    if(now-this.fpsSince>1200){
      const fps=this.fpsSince?Math.round(this.fpsFrames*1000/(now-this.fpsSince)):0;
      (window as any).lastOneFps=fps;
      const meter=document.getElementById("render-meter");
      if(meter&&fps>0) meter.textContent=`${fps} FPS · ${this.renderer.info.render.calls} вызовов`;
      // Two slow seconds in a row: step the graphics down automatically.
      // Three slow seconds in a row: step the graphics down for now (not saved, so a hiccup
      // while loading doesn't make the game blurry for good). Steady 58+ FPS: step back up.
      this.slowFrames=fps>0&&fps<42?this.slowFrames+1:0;
      this.fastFrames=fps>=58?this.fastFrames+1:0;
      if(this.slowFrames>=3 && quality!=="low"){
        quality=quality==="high"?"medium":"low";
        this.slowFrames=0;this.fastFrames=0;this.autoLowered=true;
        window.dispatchEvent(new CustomEvent("last-one-quality",{detail:quality}));
      } else if(this.autoLowered && this.fastFrames>=8 && quality==="low"){
        quality="medium";this.fastFrames=0;this.autoLowered=false;
        window.dispatchEvent(new CustomEvent("last-one-quality",{detail:quality}));
      }
      this.fpsSince=now;
      this.fpsFrames=0;
    }
  }

  private readonly names=new Map<number,HTMLDivElement>();
  private readonly labelPoint=new T.Vector3();
  private nameplates(frame:Frame){
    const layer=document.getElementById("nameplates");
    if(!layer) return;
    const w=this.canvas.clientWidth,h=this.canvas.clientHeight;
    const seen=new Set<number>();
    const occupied:{x:number;y:number;size:number}[]=[];
    const fighters=frame.fighters.filter(f=>f.alive && (f.layer??0)===this.layer).sort((a,b)=>Number(b.id===frame.you)-Number(a.id===frame.you)||b.y-a.y);
    for(const f of fighters){
      const actor=this.actors.get(f.id);
      if(!actor || !f.name) continue;
      const self=f.id===frame.you;
      const p=this.labelPoint.copy(actor.root.position);
      p.y+=f.skin===9?72:65;
      p.project(this.camera);
      let x=Math.round((p.x+1)*w/2),y=Math.round((1-p.y)*h/2);
      if(p.z>1 || p.z< -1 || x<0 || x>w || y>h || y<0 || (!self && f.id>=0 && y<56 && (x<110 || x>w-125))) continue;
      const size=Math.min(66,19+f.name.length*3.55);
      x=T.MathUtils.clamp(x,size+3,w-size-3);
      y=Math.max(23,y-(self?10:2));
      let clashes=0;
      while(occupied.some(box=>Math.abs(box.x-x)<size+box.size && Math.abs(box.y-y)<21) && clashes<3){y-=22;clashes++;}
      if(y<20 || clashes>2) continue;
      occupied.push({x,y,size});
      seen.add(f.id);
      let label=this.names.get(f.id);
      if(!label){
        label=document.createElement("div");
        label.append(document.createElement("i"),document.createElement("span"));
        this.names.set(f.id,label);
        layer.append(label);
      }
      if(label.lastElementChild!.textContent!==f.name) label.lastElementChild!.textContent=f.name;
      const flag="flag "+(f.flag||"XX");
      if(label.firstElementChild!.className!==flag) label.firstElementChild!.className=flag;
      label.classList.toggle("mine",self);
      label.style.transform="translate("+x+"px,"+y+"px) translate(-50%,-100%)";
    }
    for(const [id,div] of this.names) if(!seen.has(id)){div.remove();this.names.delete(id);}
  }
  private previewing=false;
  private lastShield=0;
  private clampT=1;

  private updateCamera(frame:Frame){
    if(this.watchingFall && !this.previewing){
      // Hold the camera where it was and watch the fighter drop into the lava.
      const mine=frame.you===undefined?undefined:this.actors.get(frame.you);
      if(mine){
        this.focus.lerp(mine.root.position,.12);
        this.camera.lookAt(this.focus);
        this.lastCameraFrame=frame.now;
        return;
      }
    }
    const player=frame.fighters.find(f=>f.id===frame.you&&f.alive);
    if(this.previewing){
      this.camera.position.set(0,315,388);
      this.focus.set(0,28,0);
      this.activeCameraMode=undefined;
      this.lastCameraFrame=0;
      this.previewing=false;
    }
    if(this.activeCameraMode!==cameraMode){
      this.activeCameraMode=cameraMode;
      this.chase.stop();
      this.orbit.enabled=cameraMode==="free";
      this.nextCameraFit=0;
      if(this.orbit.enabled){
        this.orbit.target.copy(this.focus);
        this.orbit.update();
      }
    }
    if(cameraMode==="chase" && player){
      const before=frame.previous?.fighters.find(f=>f.id===player.id && f.alive);
      const old=before??player;
      const x=T.MathUtils.lerp(old.x,player.x,frame.alpha);
      const z=T.MathUtils.lerp(old.y,player.y,frame.alpha);
      const floor=T.MathUtils.lerp(old.elevation??0,player.elevation??0,frame.alpha);
      const jump=(f:Fighter)=>f.lift??0;
      const height=T.MathUtils.lerp(jump(old),jump(player),frame.alpha);
      const dt=T.MathUtils.clamp((frame.now-this.lastCameraFrame)*.001,0,.1);
      const start=!this.chase.active || (frame.tick===0 && this.lastRoundTick>0);
      this.lastRoundTick=frame.tick;
      if(start){
        const heading=before && frame.tick>0?this.actors.get(player.id)?.angle:undefined;
        this.chase.start(x,z,frame.race?Math.PI:heading);
      }
      // Back at a checkpoint after the lava: turn to face down the course again.
      const shieldNow=player.shield??0;
      if(frame.race && shieldNow>=55 && this.lastShield<55) this.chase.face(Math.PI);
      this.lastShield=shieldNow;
      const eye=this.chase.update(dt,x,z,floor,height,this.camera.aspect,start,Boolean(frame.race));
      if(!frame.race){
        // Keep the camera inside the crater: slide it towards the fighter rather than into the rock.
        // Keep the camera inside the crater, but don't yank it in when you turn: it eases in and
        // back out, and rises a little instead of crowding the fighter.
        const limit=this.largeArena?620:400;
        const ex=eye.x-x, ez=eye.z-z;
        let t=1;
        for(let i=0;i<12 && Math.hypot(x+ex*t,z+ez*t)>limit;i++) t*=.9;
        t=Math.max(t,.72);
        this.clampT+=(t-this.clampT)*Math.min(1,dt*4);
        const k=this.clampT;
        if(k<.999){eye.x=x+ex*k;eye.z=z+ez*k;eye.y+=(1-k)*90;}
        this.wallClamped=k<.999;
      }else this.wallClamped=false;
      this.camera.position.set(eye.x,eye.y,eye.z);
      this.camera.rotation.set(-eye.pitch,eye.yaw,0,"YXZ");
      this.focus.set(x,floor+29+height,z);
      if(this.wallClamped) this.camera.lookAt(this.focus);
      this.lastCameraFrame=frame.now;
      return;
    }
    if(this.chase.active){
      this.chase.stop();
      this.nextCameraFit=0;
    }
    if(this.orbit.enabled){
      if(player){
        const previous=frame.previous?.fighters.find(f=>f.id===player.id&&f.alive)??player;
        const height=(fighter:Fighter)=>(fighter.elevation??0)+(fighter.lift??0);
        this.focus.set(T.MathUtils.lerp(previous.x,player.x,frame.alpha),
          36+T.MathUtils.lerp(height(previous),height(player),frame.alpha),
          T.MathUtils.lerp(previous.y,player.y,frame.alpha));
        // Translate the orbit with the fighter while preserving the chosen angle and zoom.
        this.orbitShift.subVectors(this.focus,this.orbit.target);
        this.camera.position.add(this.orbitShift);
        this.orbit.target.copy(this.focus);
      }
      this.orbit.update();
      this.lastCameraFrame=frame.now;
      return;
    }
    if((this.largeArena || frame.race) && player && cameraMode==="auto"){
      const previous=frame.previous?.fighters.find(f=>f.id===player.id&&f.alive)??player;
      const x=T.MathUtils.lerp(previous.x,player.x,frame.alpha);
      const z=T.MathUtils.lerp(previous.y,player.y,frame.alpha);
      const elevation=T.MathUtils.lerp(previous.elevation??0,player.elevation??0,frame.alpha);
      const nearRim=T.MathUtils.smoothstep(Math.hypot(x,z),380,540);
      const narrow=T.MathUtils.clamp(1/Math.max(this.camera.aspect,.55)-1,0,.7);
      const boom=386+narrow*58+nearRim*18;
      // On the course look further ahead and a little higher, so your own fighter doesn't hide the next jump.
      const ahead=frame.race?95:24, lift=frame.race?40:0;
      this.desiredFocus.set(x,elevation+35,z-ahead);
      this.goal.set(x,elevation+266+lift+narrow*54+nearRim*42,z+boom);
      const radius=Math.hypot(this.goal.x,this.goal.z);
      // Keep the camera inside the crater on the arena; on the long race track it just follows the runner.
      if(radius>760 && !frame.race){
        this.goal.x*=760/radius;
        this.goal.z*=760/radius;
      }
      const dt=Math.max(0,Math.min(100,frame.now-this.lastCameraFrame));
      const blend=this.lastCameraFrame?1-Math.exp(-dt/175):1;
      this.lastCameraFrame=frame.now;
      this.focus.lerp(this.desiredFocus,blend);
      this.camera.position.lerp(this.goal,blend);
      this.camera.lookAt(this.focus);
      return;
    }
    if(frame.now>=this.nextCameraFit){
    this.nextCameraFit=frame.now+100;
    const visible=frame.tiles.filter(tile=>(tile.layer??0)===this.layer && tile.falls_at>frame.tick-16);
    const fighters=frame.fighters.filter(f=>f.alive && (f.layer??0)===this.layer);
    const tracked=cameraMode==="auto"||frame.race?player:undefined;
    const local=tracked?visible.filter(tile=>Math.hypot(tile.x-tracked.x,tile.y-tracked.y)<=185):visible;
    const subjects=local.length ? local : fighters;
    if(!subjects.length) return;
    let minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity;
    for(const {x,y} of subjects){
      minX=Math.min(minX,x);maxX=Math.max(maxX,x);
      minZ=Math.min(minZ,y);maxZ=Math.max(maxZ,y);
    }
    const nearby=tracked?fighters.filter(f=>Math.hypot(f.x-tracked.x,f.y-tracked.y)<=170):fighters;
    for(const {x,y} of nearby){
      minX=Math.min(minX,x);maxX=Math.max(maxX,x);
      minZ=Math.min(minZ,y);maxZ=Math.max(maxZ,y);
    }
    const centerX=(minX+maxX)/2,centerZ=(minZ+maxZ)/2;
    this.desiredFocus.set(tracked?T.MathUtils.lerp(centerX,tracked.x,.68):centerX,21-this.layer*185,
      tracked?T.MathUtils.lerp(centerZ,tracked.y,.68):centerZ);
    const slope=(cameraMode==="wide"?43:37)*Math.PI/180;
    const sin=Math.sin(slope),cos=Math.cos(slope);
    const tangent=Math.tan(this.camera.fov*Math.PI/360);
    const margin=cameraMode==="wide"?48:36;
    const aspect=Math.max(this.camera.aspect,.15);
    const halfWidth=tangent*aspect*(cameraMode==="wide"?.84:.97);
    const halfHeight=tangent*(cameraMode==="wide"?.84:.95);
    let distance=315+fighters.length*9;
    for(const {x,y} of subjects){
      const dx=Math.abs(x-this.desiredFocus.x)+margin;
      const dz=y-this.desiredFocus.z;
      for(const edge of [dz-margin,dz+margin]){
        for(const height of [-20,49]){
          const dy=height-21;
          const along=edge*cos+dy*sin;
          const up=dy*cos-edge*sin;
          distance=Math.max(distance,along+dx/halfWidth,along+Math.abs(up)/halfHeight);
        }
      }
    }

    for(const {x,y} of nearby){
      const dy=69,dz=y-this.desiredFocus.z;
      const along=dz*cos+dy*sin;
      distance=Math.max(distance,along+(Math.abs(x-this.desiredFocus.x)+19)/halfWidth,
        along+Math.abs(dy*cos-dz*sin)/halfHeight);
    }
    this.goal.set(this.desiredFocus.x,this.desiredFocus.y+sin*distance,this.desiredFocus.z+cos*distance);
    }
    const dt=Math.max(0,Math.min(100,frame.now-this.lastCameraFrame));
    const smooth=this.lastCameraFrame ? 1-Math.exp(-dt/310) : 1;
    this.lastCameraFrame=frame.now;
    this.focus.lerp(this.desiredFocus,smooth);
    this.camera.position.lerp(this.goal,smooth);
    this.camera.lookAt(this.focus);
  }
  private removeActor(id:number,actor:Actor){
    actor.animation?.mixer.stopAllAction();
    if(actor.animation) actor.animation.mixer.uncacheRoot(actor.animation.mixer.getRoot());
    this.scene.remove(actor.root,actor.wave,actor.trail);
    this.moveFx.remove(id);
    if(actor.fx){this.scene.remove(actor.fx);actor.fx.geometry.dispose();(actor.fx.material as T.Material).dispose();}
    ((actor.trail.children[0] as T.Mesh).material as T.Material).dispose();
    actor.bubble.geometry.dispose();
    (actor.bubble.material as T.Material).dispose();
    (actor.wave.material as T.Material).dispose();
    const shadow=this.shadows.get(actor.root.id);
    if(shadow) this.scene.remove(shadow);
    this.shadows.delete(actor.root.id);
    this.actors.delete(id);
  }

  // Procedural ragdoll. Each body part hangs on a soft spring, so it lags, swings and flops
  // when the body is shoved, tumbles or falls. Full ragdoll while dropping or falling out;
  // a short partial one (on top of the animation) when you are hit.
  private ragdoll(a:Actor,f:Fighter,frame:Frame,dt:number,rag:Rag|undefined,dx:number,dz:number){
    const now=frame.now;
    if(rag){
      const p=rag.kind==="drop"?T.MathUtils.clamp(1-(f.drop_ticks??0)/30,0,1):0;
      if(rag.kind==="die"){ rag.rx+=rag.wx*dt; rag.rz+=rag.wz*dt; rag.wx*=Math.exp(-.25*dt); }
      else { rag.rx=1.15*Math.sin(Math.PI*p)*(rag.wx>0?1:-1); rag.rz=.55*Math.sin(Math.PI*p)*Math.sign(rag.wz||1); }
      const pivot=28;
      a.rig.rotation.set(rag.rx,0,rag.rz);
      a.rig.position.set(0,pivot*(1-Math.cos(rag.rx)*Math.cos(rag.rz)),-pivot*Math.sin(rag.rx));
      a.rig.position.x+=pivot*Math.sin(rag.rz);
    } else if(a.landed && now-a.landed<260){
      // Land with a squash, then stand back up.
      const k=1-(now-a.landed)/260, sq=Math.sin(Math.PI*k)*.22;
      a.rig.scale.set(1+sq*.6,1-sq,1+sq*.6);
    }
    // Hit: lean back away from the push and fling the limbs.
    const hit=f.alive&&!rag?(f.hit_flash??0):0;
    if(hit>0 && a.hitSeen!==hit && hit>=12){
      for(const j of a.joints){ j.vx+=j.kind==="arm"?-14:j.kind==="leg"?6:-5; j.vz+=j.side*9; }
    }
    a.hitSeen=hit;
    const hk=hit/14;
    if(hk>0){ a.rig.rotation.x-=.5*Math.sin(Math.PI*Math.min(1,hk*1.2)); }
    // Body sway from sudden speed changes drives the springs too (stops, turns, landings).
    const ax=(dx-a.tilt[0]), az=(dz-a.tilt[1]);a.tilt=[dx,dz];
    const turn=Math.hypot(ax,az)>.3&&!rag?Math.min(3,Math.hypot(ax,az))*.8:0;
    const limp=rag?1:hk;
    for(const j of a.joints){
      // Target: limp spread-eagle while falling, flailing in the air; rest pose otherwise.
      let tx=0,tz=0;
      if(rag){
        const flail=rag.kind==="die"?1:.8, w=now*.001;
        const n1=Math.sin(w*(9+j.side*1.3)+f.id+j.side*2.1), n2=Math.sin(w*(13.7-j.side)+f.id*2.3);
        if(j.kind==="arm"){ tx=-1.6+.9*n1*flail; tz=j.side*(1.1+.45*n2*flail); }
        else if(j.kind==="leg"){ tx=.35+.6*n1*flail; tz=j.side*(.35+.25*n2); }
        else if(j.kind==="head"){ tx=-.35+.25*n2; tz=.25*n1; }
        else { tx=.15*n1; tz=.12*n2; }
      }
      const stiff=rag?38:60, damp=rag?5:9;
      j.vx+=((tx-j.ax)*stiff-j.vx*damp)*dt + (j.kind==="arm"?turn:turn*.3)*Math.sin(now*.01+j.side);
      j.vz+=((tz-j.az)*stiff-j.vz*damp)*dt;
      j.ax=T.MathUtils.clamp(j.ax+j.vx*dt,-2.8,2.8);
      j.az=T.MathUtils.clamp(j.az+j.vz*dt,-1.8,1.8);
      const weight=rag?1:Math.max(limp,Math.min(1,Math.hypot(j.ax,j.az)*1.5));
      if(weight<.01) continue;
      this.jointEuler.set(j.ax,0,j.az);
      this.jointTurn.setFromEuler(this.jointEuler);
      if(rag) j.node.quaternion.copy(j.rest).multiply(this.jointTurn);
      else j.node.quaternion.multiply(this.jointTurn);
    }
  }
  private drawActor(f:Fighter,frame:Frame,dt:number){
    if(!f.alive&&!this.actors.has(f.id)) return;
    let actor=this.actors.get(f.id);
    const skin=f.skin??0;
    // Rebuild when the skin changes or its real model has just finished loading.
    if(actor && (actor.skin!==skin || actor.asset!==(this.art.characters[skin]??this.art.characters[0]))){
      this.removeActor(f.id,actor);
      actor=undefined;
    }
    if(!actor){
      actor=this.newActor(skin);
      actor.asset=this.art.characters[skin]??this.art.characters[0];
      this.actors.set(f.id,actor);
    }
    const a=actor;
    if((f.layer??0)<this.layer){
      a.root.visible=a.wave.visible=false;
      const contact=this.shadows.get(a.root.id);
      if(contact)contact.visible=false;
      return;
    }
    if(frame.race && frame.tick===0)a.angle=Math.PI;
    const old=frame.previous?.fighters.find(other=>other.id===f.id&&other.alive)??f;
    const dx=f.x-old.x,dz=f.y-old.y;
    const speed=Math.hypot(dx,dz);
    const moving=speed>.6;
    if(f.alive) {a.fall=undefined;a.seenAlive=true;}
    else if(a.seenAlive&&a.fall===undefined) a.fall=frame.now;
    const step_dt=Math.min(.05,Math.max(0,dt));
    // Ragdoll: the body goes limp when it drops to the floor below or falls out for good.
    const dropping=f.alive && (f.drop_ticks??0)>0;
    const dead=!f.alive && a.seenAlive;
    if((dead && a.rag?.kind!=="die") || (dropping && !a.rag)){
      const hx=dx*30,hz=dz*30,hs=Math.hypot(hx,hz),cap=dead?240:0;
      const k=hs>cap?cap/hs:1;
      const shove=f.hit_flash?1:0;
      a.rag={kind:dead?"die":"drop",t:frame.now,px:a.root.position.x,py:a.root.position.y,pz:a.root.position.z,
        vx:hx*k,vy:dead?40+shove*110:0,vz:hz*k,rx:a.rag?.rx??0,rz:a.rag?.rz??0,
        wx:(2.6+((f.id*7)%5)*.35+hs*.006)*(dead?1:.8),wz:((f.id%3)-1)*1.4+.5};
      for(const j of a.joints){ j.vx+=(Math.sin(f.id*3.1+j.side*2+j.ax)*9)+(j.kind==="arm"?-8:4); j.vz+=j.side*7; }
      a.animation?.mixer.stopAllAction(); a.motion=undefined; a.action=undefined;
    }
    if(a.rag?.kind==="drop" && !dropping){ a.rag=undefined; a.landed=frame.now; }
    if(f.alive && a.rag?.kind==="die") a.rag=undefined;
    const rag=a.rag;
    const falling=rag?.kind==="die"?(frame.now-rag.t)/1000:0;
    a.root.visible=f.alive||(a.seenAlive&&rag!==undefined&&(rag.sunk===undefined||frame.now-rag.sunk<700)&&falling<4);
    const air=f.air??0;
    const airFrame=(old.air??0)>=air ? T.MathUtils.lerp(old.air??0,air,frame.alpha):air;
    const jump=T.MathUtils.lerp(old.lift??0,f.lift??0,frame.alpha);
    const push=(f.pulse??0)/10;
    const thrust=push>0?Math.sin(Math.PI*Math.pow(1-push,.44)):.0;
    const win=frame.over&&frame.winner===f.id;
    // A hit throws you back (flailing, like a jump), it doesn't knock you flat.
    const motion:Motion|undefined=rag?undefined:!f.alive || f.drop_ticks?"fall":win?"victory":f.hit_flash?"jump":f.dash_flash?"dash":push?"push":air?"jump":moving?"run":"idle";
    const next=motion?a.animation?.actions[motion]:undefined;
    if(motion && a.motion!==motion){
      if(next){
        if(a.action && a.action!==next) a.action.fadeOut(.12);
        next.reset().fadeIn(.12).play();
      } else a.animation?.mixer.stopAllAction();
      a.motion=motion;
      a.action=next;
    }
    if(!rag) a.animation?.mixer.update(dt);
    const chasing=this.chase.active && f.id===frame.you && f.alive;
    if(a.action && motion==="run") a.action.timeScale=T.MathUtils.clamp(speed/5.45,.75,1.32);
    const step=frame.now*(moving?.022:.006)+f.id;
    const bounce=win?Math.abs(Math.sin(step*2))*15:air?0:moving?Math.abs(Math.sin(step))*7:Math.sin(step)*1.3;
    const floor=T.MathUtils.lerp(old.elevation??0,f.elevation??0,frame.alpha);
    if(rag?.kind==="die"){
      // Keep the momentum it had, fall with gravity and splash into the lava.
      const lava=this.molten.position.y;
      if(rag.sunk===undefined){
        rag.vy-=360*step_dt;
        const drag=Math.exp(-.9*step_dt);rag.vx*=drag;rag.vz*=drag;
        rag.px+=rag.vx*step_dt;rag.py+=rag.vy*step_dt;rag.pz+=rag.vz*step_dt;
        if(rag.py<lava+6){ rag.sunk=frame.now; rag.py=lava+6; }
      } else {
        rag.py-=55*step_dt; rag.vx=rag.vz=0; rag.wx*=.9; rag.wz*=.9;
      }
      a.root.position.set(rag.px,rag.py,rag.pz);
    } else
    a.root.position.set(old.x+dx*frame.alpha,floor+1+jump+(next?(motion==="run"?Math.abs(Math.sin((a.action?.time??0)*2*Math.PI/.43))*4.5:win?bounce:0):bounce),old.y+dz*frame.alpha);
    if(f.id<0) a.angle=-f.x*.002+.13*Math.sin(step*.23);
    if(chasing) a.angle=this.chase.facing;
    else if(moving&&f.alive){
      const target=Math.atan2(dx,dz);
      a.angle+=Math.atan2(Math.sin(target-a.angle),Math.cos(target-a.angle))*(1-Math.exp(-dt*17));
    }
    a.root.rotation.set(0,a.angle,0);
    if(a.root.scale.x!==1) a.root.scale.setScalar(1);
    if(next){
      a.rig.rotation.set(0,0,0);
      a.rig.scale.setScalar(1);
    } else {
    a.rig.rotation.x=f.dash_flash?.55:f.hit_flash?-.18:push>0?.52*thrust:air?-.17+(.25*(1-air/24)):moving?.22:0;
    const stretch=air?1+.13*Math.sin(air/24*Math.PI):1;
    a.rig.scale.set(1/Math.sqrt(stretch),stretch,1/Math.sqrt(stretch));
    a.rig.rotation.z=win?Math.sin(step*2)*.16:moving?Math.sin(step)*.055:0;
    a.limbs.forEach((limb,i)=>{
      const swing=moving?Math.sin(step+i*Math.PI+(i<2?Math.PI:0))*.86:0;
      limb.rotation.x=win&&i<2?2.35:push>0&&i<2?-1.75*thrust:air?i<2?-1.28:(i===2?.39:-.62):swing;
      limb.rotation.z=push>0&&i<2?(i===0?-.36:.36)*thrust:0;

    });
    }
    // Pitch the whole rig around its centre of mass. The camera and
    // collision root remain upright. Complete both turns before touchdown.
    a.rig.position.set(0,0,0);
    if(f.flip && air>0 && f.alive){
      const phase=T.MathUtils.clamp((30-airFrame)/28,0,1);
      const angle=4*Math.PI*(phase-Math.sin(phase*2*Math.PI)*.066);
      const pivot=28, tuck=Math.sin(Math.PI*phase);
      a.rig.rotation.x=angle;
      a.rig.scale.set(1+.035*tuck,1-.14*tuck,1+.06*tuck);
      a.rig.position.set(0,pivot*(1-a.rig.scale.y*Math.cos(angle)),-pivot*a.rig.scale.y*Math.sin(angle));
    }
    this.ragdoll(a,f,frame,step_dt,rag,dx,dz);
    // Dash: lean into the move, stretch a little, and leave a cyan trail behind.
    const dashing=(f.dash_flash??0)/9;
    if(dashing>0 && f.alive){
      const fade=Math.min(1,dashing*1.25);
      a.rig.rotation.x+=.45*fade;
      a.rig.scale.z*=1+.22*fade;a.rig.scale.y*=1-.08*fade;
      const t=a.trail;t.visible=true;
      t.position.set(a.root.position.x,a.root.position.y+24,a.root.position.z);
      t.rotation.set(0,a.angle+Math.PI,0);
      const cone=t.children[0] as T.Mesh;
      cone.scale.set(13+6*fade,15+6*fade,70*fade+10);
      (cone.material as T.MeshBasicMaterial).opacity=.55*dashing;
      for(const line of t.children.slice(1)){
        const k=line.userData.offset as number;
        line.scale.set(1.6,1.6,40+50*fade);
        line.position.z=20+((frame.now*.25+k*37)%40);
      }
    } else a.trail.visible=false;
    // Stumble-style dive on the course: throw yourself forward onto your belly, then get up.
    const dashNow=f.dash_flash??0;
    if(frame.race && dashNow>(a.lastDash??0) && dashNow>=8) a.diveAt=frame.now;
    a.lastDash=dashNow;
    if(frame.race && a.diveAt!==undefined && f.alive && !rag){
      const t=(frame.now-a.diveAt)/1000;
      const k=t<.1?t/.1:t<.6?1:t<.85?1-(t-.6)/.25:0;
      if(k<=0) a.diveAt=undefined;
      else{
        const e=k*k*(3-2*k), angle=1.45*e, pivot=28;
        a.rig.rotation.x=angle;
        a.rig.position.set(0,pivot*(1-Math.cos(angle))-14*e,-pivot*Math.sin(angle));
        for(const j of a.joints) if(j.kind==="arm"){ j.vx-=6*e; }
      }
    }
    a.bubble.visible=!!f.shield;
    const pulse=f.pulse??0;
    const splashing=rag?.sunk!==undefined && frame.now-rag.sunk<650;
    a.wave.visible=splashing||f.alive&&((pulse>0&&!(f.skin??0)) || !!f.flash || Boolean(f.dash_flash) || Boolean(f.hit_flash));
    if(splashing){
      const s=(frame.now-rag!.sunk!)/650, wave=a.wave.material as T.MeshBasicMaterial;
      a.wave.position.set(rag!.px,this.molten.position.y+3,rag!.pz);
      a.wave.scale.setScalar(22+90*Math.sqrt(s));
      wave.color.setHex(0xff8a2a);wave.opacity=.85*(1-s);
    } else if(a.wave.visible){
      a.wave.position.set(a.root.position.x,floor+5,a.root.position.z);
      const hit=f.hit_flash??0,dash=f.dash_flash??0;
      const wave=a.wave.material as T.MeshBasicMaterial;
      const mv=MOVE_FX[FIGHTER_MOVE[f.skin??0]??0];
      wave.color.setHex(pulse?mv.color:dash?0x39faff:0xff554d);
      a.wave.scale.setScalar(pulse?(mv.cone>0?40:mv.reach)*(1-pulse*.065):dash?39-dash*2:33-hit*1.1);
      wave.opacity=pulse?pulse*.082:dash?dash*.08:hit*.051;
      if(f.flash){
        wave.color.setHex(f.skill===2?0xffb31f:0x57ffff);
        a.wave.scale.setScalar(f.skill===2?155-f.flash*10:28+f.flash*2);
        wave.opacity=f.flash*.071;
      }
    }
    // Signature move effects: lightning, fire, water, a real shield… (see move-fx.ts)
    { const p=f.alive?(f.pulse??0):0, prev=this.lastPulse.get(f.id)??0;
      if(p>prev && p>=8){ const mv=MOVE_FX[f.skin??0]??MOVE_FX[0]; this.moveFx.spawn(f.skin??0,a.root.position.x,floor,a.root.position.z,a.angle,mv.reach); }
      this.lastPulse.set(f.id,p);
      this.moveFx.status(f.id,f.skin??0,f.alive?(f.shield??0):0,f.alive?((f as {haste?:number}).haste??0):0,a.root.position.x,floor,a.root.position.z,a.angle); }
    if(a.fx){
      const p=0, mv=MOVE_FX[FIGHTER_MOVE[f.skin??0]??0];
      a.fx.visible=p>0;
      if(p>0){
        a.fx.position.set(a.root.position.x,floor+14,a.root.position.z);
        a.fx.rotation.set(0,a.angle,0);
        a.fx.scale.setScalar(mv.reach*(1.08-p*.05));
        (a.fx.material as T.MeshBasicMaterial).opacity=Math.min(.55,p*.07);
      }
    }
    const shadow=this.shadows.get(a.root.id);
    if(shadow){
      shadow.visible=f.alive && !f.drop_ticks;
      shadow.position.set(a.root.position.x,floor+3.2,a.root.position.z);
      shadow.scale.setScalar(1-jump*.006);
    }
  }

  private dispose(){
    const geometries=new Set<T.BufferGeometry>();
    const materials=new Set<T.Material>();
    this.scene.traverse(o=>{
      if(o instanceof T.Mesh||o instanceof T.LineSegments||o instanceof T.Points){
        geometries.add(o.geometry);
        for(const m of Array.isArray(o.material)?o.material:[o.material]) materials.add(m);
      }
    });
    for(const part of this.art.characters.flatMap(model=>parts(model.scene))){
      geometries.add(part.mesh.geometry);
      for(const material of Array.isArray(part.mesh.material)?part.mesh.material:[part.mesh.material]) materials.add(material);
    }
    for(const batch of this.tileBatches) for(const {mesh} of batch) mesh.dispose();
    materials.add(this.shadowMaterial);
    geometries.add(this.shadowShape);
    geometries.add(this.waveShape);
    for(const mixer of this.decorMixers){
      mixer.stopAllAction();
      mixer.uncacheRoot(mixer.getRoot());
    }
    releaseAssets();
    geometries.forEach(g=>g.dispose());
    materials.forEach(m=>m.dispose());
    this.key.shadow.dispose();
    this.emberTexture.dispose();
    this.skyMap.dispose();
    this.hall.dispose();
    if(this.scene.background instanceof T.Texture) this.scene.background.dispose();
    this.chase.dispose();
    this.orbit.dispose();
    this.renderer.dispose();
  }
}

function RenderSettings() {
  const [selected,setSelected]=useState(quality);
  useEffect(()=>{
    const sync=(e:Event)=>setSelected((e as CustomEvent).detail as Quality);
    window.addEventListener("last-one-quality",sync);
    return ()=>window.removeEventListener("last-one-quality",sync);
  },[]);
  const [camera,setCamera]=useState(cameraMode);
  const [music,setMusic]=useState(()=>Math.round(((window as any).lastOneSound?.music??.5)*100));
  const [sfx,setSfx]=useState(()=>Math.round(((window as any).lastOneSound?.sfx??.8)*100));
  // Control presets in game.js switch the camera through this event.
  useEffect(()=>{
    const apply=(e:Event)=>{
      const next=(e as CustomEvent).detail as CameraMode;
      if(next!=="chase")return; // only the behind-the-back camera exists now
      cameraMode=next;setCamera(next);
      try{localStorage.setItem("last-one-camera-v3",next);}catch{/* optional */}
    };
    window.addEventListener("last-one-camera",apply);
    return ()=>window.removeEventListener("last-one-camera",apply);
  },[]);

  return <div className="render-settings">
    <label>Графика <select value={selected} onChange={event=>{
      const next=event.target.value as Quality;
      quality=next;
      setSelected(next);
      try { localStorage.setItem("last-one-quality-v3",next); } catch { /* optional preference */ }
    }}><option value="low">Низкая</option><option value="medium">Средняя</option><option value="high">Высокая</option></select></label>
    <label>Музыка <input type="range" min="0" max="100" value={music} onChange={e=>{const v=Number(e.currentTarget.value);setMusic(v);(window as any).lastOneSound?.setMusic(v/100);}}/> <small>{music}%</small></label>
    <label>Звуки <input type="range" min="0" max="100" value={sfx} onChange={e=>{const v=Number(e.currentTarget.value);setSfx(v);(window as any).lastOneSound?.setSfx(v/100);}} onPointerUp={()=>(window as any).lastOneSound?.play("jump")}/> <small>{sfx}%</small></label>
    <output id="render-meter" aria-label="Частота кадров и вызовы рендера"/>
  </div>;
}

declare global {
  interface Window { createArena3D:(canvas:HTMLCanvasElement)=>Arena3D|null }
}
const settings=document.getElementById("render-settings");
if(settings) createRoot(settings).render(<RenderSettings/>);

async function start(){
  const lobby=document.querySelector<HTMLButtonElement>("#lobby button[type=submit]");
  const status=document.getElementById("status");
  const canvas=document.querySelector<HTMLCanvasElement>("#arena");
  if(lobby) lobby.disabled=true;
  if(status) status.textContent="Загрузка… 0%";
  const onProgress=(e:Event)=>{
    const {done,total}=(e as CustomEvent).detail as {done:number;total:number};
    if(status && total) status.textContent="Загрузка… "+Math.round(done*100/total)+"%";
  };
  window.addEventListener("last-one-loading",onProgress);
  try {
    if(!canvas) throw new Error("Игровая сцена недоступна.");
    let saved:string|null=null;
    try{saved=localStorage.getItem("last-one-skin");}catch{/* storage may be off */}
    const art=await loadArena(preparePrototype,saved);
    const arena=new Arena3D(canvas,art);
    window.createArena3D=()=>arena;
    const runtime=document.createElement("script");
    runtime.src="game.js?v=land-74";
    runtime.addEventListener("load",()=>{
      window.removeEventListener("last-one-loading",onProgress);
      if(lobby) lobby.disabled=false;
      if(status) status.textContent="";
      // Everyone else's characters load in the background now.
      setTimeout(()=>{void art.streamRest();},300);
    });
    runtime.addEventListener("error",()=>{
      if(status) status.textContent="Не удалось запустить клиент. Обнови страницу.";
    });
    document.body.append(runtime);
  } catch(error) {
    console.error(error);
    if(status) status.textContent=(error instanceof Error?error.message:"Ошибка 3D-сцены.")+" Обнови страницу.";
  }
}
void start();



















