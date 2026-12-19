import {hallSky,makeCup} from "./celebration";
import * as T from "three";
import {displayHeadset,cloneModel,makeActions} from "./arena-assets";
import type {LoadedModel} from "./arena-assets";

// The plinth in the painted hall is 71% from the top, independent of screen width.
export class ChampionHall {
  private sky=hallSky();
  private cup=makeCup();
  private celebrating=false;
  private world=new T.Scene();
  private camera=new T.OrthographicCamera(-60,60,80,-40,.1,450);
  private hero=new T.Group();
  private action?:ReturnType<typeof makeActions>;
  private current=-1;
  private shown?:LoadedModel;
  private switched=0;
  private drag?:number;
  private yaw=-.25;
  private shadow:T.Mesh;
  constructor(private canvas:HTMLCanvasElement, private cast:LoadedModel[], private ready:(i:number)=>boolean=()=>true, private need:(i:number)=>unknown=()=>{}, private failed:(i:number)=>boolean=()=>false){
    const sun=new T.DirectionalLight(0xffe3c2,2.38);
    sun.position.set(-5,7,4);
    const rim=new T.DirectionalLight(0x94dbff,5.1);
    rim.position.set(3,3,-4);
    const kicker=new T.DirectionalLight(0xff9470,3.7);
    kicker.position.set(-4,1,-5);
    this.world.add(this.cup,this.sky,this.hero,sun,rim,kicker,new T.HemisphereLight(0xf6edff,0xae83ff,1.18));
    const mat=new T.ShaderMaterial({transparent:true,depthWrite:false,
      vertexShader:`varying vec2 q; void main(){q=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec2 q; void main(){gl_FragColor=vec4(.026,.008,.078,.84*exp(-20.*dot(q,q)));}`
    });
    this.shadow=new T.Mesh(new T.PlaneGeometry(58,62),mat);
    this.shadow.rotation.x=-Math.PI*.5;
    this.shadow.position.set(0,-.45,0);
    this.world.add(this.shadow);
    this.camera.position.set(0,26,200);
    this.camera.lookAt(0,0,0);
    const stage=document.getElementById("hero-turn")!;
    const along=(e:PointerEvent)=>(window as any).lastOneRotated?.()?e.clientY:e.clientX;
    stage.onpointerdown=e=>{this.drag=along(e);stage.setPointerCapture(e.pointerId);};
    stage.onpointermove=e=>{
      if(this.drag===undefined)return;
      this.yaw+=(along(e)-this.drag)*.014;
      this.drag=along(e);
    };
    stage.onlostpointercapture=()=>{this.drag=undefined;};
  }
  draw(renderer:T.WebGLRenderer,index:number,time:number,dt:number,finish=false){
    // Never show another fighter under this one's name: wait (with a spinner) for the real model.
    const loaded=this.ready(index);
    const spinner=document.getElementById("hero-loading");
    spinner?.classList.toggle("on",!loaded);
    spinner?.classList.toggle("failed",!loaded&&this.failed(index));
    if(!loaded) this.need(index);
    const asset=loaded?this.cast[index]:undefined;
    if(this.current!==index || this.celebrating!==finish || this.shown!==asset){
      this.celebrating=finish;
      this.action?.mixer.stopAllAction();
      this.action=undefined;
      this.hero.clear();
      this.shown=asset;
      if(asset){
        const obj=cloneModel(asset);
        this.hero.add(obj);
        this.action=makeActions(asset,obj);
        (finish?this.action?.actions.victory:this.action?.actions.idle)?.play();
      }
      this.current=index;
      this.switched=time;
      this.yaw=-.32;
    }
    const aspect=this.canvas.clientWidth/Math.max(1,this.canvas.clientHeight);
    const size=Math.max(index===9?126:119,(finish?110:96)/aspect);
    const bottom=aspect<.81?.664:.71;
    this.camera.top=size*bottom;
    this.camera.bottom=-size*(1-bottom);
    this.camera.left=-size*aspect*.5;
    this.camera.right=size*aspect*.5;
    this.camera.updateProjectionMatrix();
    this.action?.mixer.update(dt);
    const arrive=Math.exp(-(time-this.switched)*.009);
    this.hero.rotation.set(0,this.yaw+Math.sin(time*.00083)*.13+.7*arrive,0);
    this.hero.scale.setScalar(1-.11*arrive);
    this.hero.position.y=.31+.28*Math.sin(time*.0027);
    this.sky.material.uniforms.clock.value=time*.001;
    this.sky.material.uniforms.aspect.value=aspect;
    this.sky.material.uniforms.burst.value=arrive;
    this.cup.visible=finish;
    this.hero.position.x=finish?-12:0;
    this.cup.position.set(20,7+1.5*Math.sin(time*.004),15);
    this.cup.rotation.y=.42*Math.sin(time*.003);
    this.cup.scale.setScalar(1.13-.5*arrive);
    this.shadow.position.x=this.hero.position.x;
    renderer.setClearColor(0,0);
    renderer.render(this.world,this.camera);
  }
  setHeadset(show:boolean){displayHeadset(this.hero,show);}
  dispose(){
    this.action?.mixer.stopAllAction();
    this.sky.material.dispose();this.sky.geometry.dispose();
    this.cup.traverse(o=>{if(o instanceof T.Mesh){o.geometry.dispose();o.material.dispose();}});
    this.shadow.geometry.dispose();
    (this.shadow.material as T.Material).dispose();
  }
}
