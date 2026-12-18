// World +Z is the model's forward direction. Keep view heading independent of
// network velocity: sideways motion, recoil and a dash must never steer the camera.
const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));
const shortest=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a));
const defaultPitch=.462, defaultDistance=292;

// Exact critically damped spring. Retain velocity on a second press so a
// reversal brakes first. Cap the spring extension on large half-turns.
class Spring {
  speed=0;
  step(value:number,target:number,dt:number,rate:number,limit=Infinity){
    const error=clamp(value-target,-limit,limit);
    const v=this.speed+rate*error;
    const decay=Math.exp(-rate*dt);
    this.speed=(this.speed-rate*v*dt)*decay;
    return value-error+(error+v*dt)*decay;
  }
}
export class ChaseCamera {
  private readonly pivot=new Spring();
  private readonly tilt=new Spring();
  private readonly boom=new Spring();
  private readonly followX=new Spring();
  private readonly followZ=new Spring();
  private readonly followY=new Spring();
  touchSpeed=1;
  active=false;
  yaw=Math.PI;
  pitch=defaultPitch;
  distance=defaultDistance;
  facing=Math.PI;
  private targetYaw=Math.PI;
  private course=Math.PI;
  private inputAngle?:number;
  private stickInput=false;
  private autoTurn=false;
  private targetPitch=defaultPitch;
  // Seconds since the player last turned the camera by hand, and whether they are running.
  private sinceManual=10;
  private moving=false;
  private turnSign=1;
  private steady=0;   // how long the thumb has held roughly the same direction
  private targetDistance=defaultDistance;
  private x=0;
  private y=0;
  private z=0;
  private readonly fingers=new Map<number,{x:number,y:number}>();
  private readonly keys=new Set<string>();
  private readonly controller=new AbortController();
  private canvas?:HTMLCanvasElement;

  start(x:number,z:number,heading?:number){
    this.active=true;
    this.yaw=this.targetYaw=this.facing=heading??(Math.hypot(x,z)>1?Math.atan2(-x,-z):Math.PI);
    this.pivot.speed=this.tilt.speed=this.boom.speed=0;
    this.followX.speed=this.followY.speed=this.followZ.speed=0;
    this.course=this.yaw;
    this.inputAngle=undefined;
    this.autoTurn=false;
    this.pitch=this.targetPitch;
    this.distance=this.targetDistance;
    this.x=x;
    this.z=z;
    this.canvas?.classList.add("chasing");
  }

  private release(){
    this.keys.clear();
    this.inputAngle=undefined;
    for(const id of this.fingers.keys()){
      if(this.canvas?.hasPointerCapture(id)) this.canvas.releasePointerCapture(id);
    }
    this.fingers.clear();
  }
  stop(){
    this.active=false;
    this.release();
    this.canvas?.classList.remove("chasing");
  }
  dispose(){this.stop();this.controller.abort();}

  reset(){
    const heading=this.inputAngle===undefined?this.facing:this.course;
    this.targetYaw=this.yaw+shortest(heading-this.yaw);
    this.autoTurn=true;
    this.targetDistance=defaultDistance;
    this.targetPitch=defaultPitch;
  }
  turn(dx:number,dy:number){
    if(dx) this.sinceManual=0;
    if(dx){
      if(this.autoTurn && this.inputAngle===undefined)this.targetYaw=this.yaw;
      this.autoTurn=false;
      this.targetYaw-=dx;
      if(this.inputAngle!==undefined)this.course=this.targetYaw;
    }
    this.targetPitch=clamp(this.targetPitch+dy,.29,1.24);
  }
  zoom(factor:number){
    this.targetDistance=clamp(this.targetDistance*factor,184,470);
  }

  bind(canvas:HTMLCanvasElement){
    this.canvas=canvas;
    const signal=this.controller.signal;
    const valid=()=>this.active && document.body.classList.contains("in-match");
    // iPhone: with a second finger down iOS may start its own pinch gesture and cancel pointer
    // events. Touches are therefore read directly (with the default action blocked); pointer
    // events stay for the mouse and pens.
    const touchKey=(id:number)=>1e6+id;
    canvas.addEventListener("touchstart",e=>{
      if(!valid())return;
      e.preventDefault();
      for(const t of Array.from(e.changedTouches)){
        if(this.fingers.size>=2)break;
        this.fingers.set(touchKey(t.identifier),{x:t.clientX,y:t.clientY});
      }
    },{signal,passive:false});
    canvas.addEventListener("touchmove",e=>{
      if(!valid())return;
      e.preventDefault();
      for(const t of Array.from(e.changedTouches)){
        const p=this.fingers.get(touchKey(t.identifier));
        if(!p)continue;
        const other=Array.from(this.fingers.values()).find(q=>p!==q);
        if(other){
          const before=Math.hypot(p.x-other.x,p.y-other.y);
          const after=Math.hypot(t.clientX-other.x,t.clientY-other.y);
          if(Math.min(before,after)>8) this.zoom(before/after);
        }else{
          const [dx,dy]=(window as any).lastOneLocal?.(t.clientX-p.x,t.clientY-p.y)??[t.clientX-p.x,t.clientY-p.y];
          const width=clamp(canvas.clientWidth,360,940)/this.touchSpeed;
          this.turn(dx*Math.PI*1.55/width,dy*1.5*this.touchSpeed/Math.max(canvas.clientHeight,330));
        }
        p.x=t.clientX;p.y=t.clientY;
      }
    },{signal,passive:false});
    for(const kind of ["touchend","touchcancel"] as const)
      canvas.addEventListener(kind,e=>{for(const t of Array.from(e.changedTouches))this.fingers.delete(touchKey(t.identifier));},{signal});
    canvas.addEventListener("pointerdown",e=>{
      if(e.pointerType==="touch")return; // handled by the touch listeners above
      if(!valid() || e.button!==0 || this.fingers.size>=2) return;
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      this.fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    },{signal});
    canvas.addEventListener("pointermove",e=>{
      if(e.pointerType==="touch")return;
      const p=this.fingers.get(e.pointerId);
      if(!p || !valid())return;
      const other=Array.from(this.fingers.values()).find(q=>p!==q);
      if(other){
        const before=Math.hypot(p.x-other.x,p.y-other.y);
        const after=Math.hypot(e.clientX-other.x,e.clientY-other.y);
        if(Math.min(before,after)>8) this.zoom(before/after);
      }else{
        const gain=e.pointerType==="touch"?this.touchSpeed:1;
        const width=clamp(canvas.clientWidth,360,940)/gain;
        const [dx,dy]=(window as any).lastOneLocal?.(e.clientX-p.x,e.clientY-p.y)??[e.clientX-p.x,e.clientY-p.y];
        this.turn(dx*Math.PI*1.55/width,dy*1.5*gain/Math.max(canvas.clientHeight,330));
      }
      p.x=e.clientX;p.y=e.clientY;
    },{signal});
    for(const kind of ["pointerup","pointercancel","lostpointercapture"] as const)
      canvas.addEventListener(kind,e=>this.fingers.delete(e.pointerId),{signal});
    canvas.addEventListener("wheel",e=>{
      if(!valid()||e.ctrlKey)return;
      e.preventDefault();
      this.zoom(Math.exp(clamp(e.deltaY*(e.deltaMode?16:1),-180,180)*.0013));
    },{signal,passive:false});
    canvas.addEventListener("dblclick",()=>{if(valid())this.reset();},{signal});
    window.addEventListener("keydown",e=>{
      if(!valid() || e.ctrlKey || e.metaKey || e.altKey ||
        (e.target instanceof Element && e.target.closest("input,select,textarea,[contenteditable=true]")))return;
      if(!["KeyQ","KeyF","KeyR"].includes(e.code))return;
      e.preventDefault();
      if(e.code==="KeyR"){if(!e.repeat)this.reset();}
      else this.keys.add(e.code);
    },{signal});
    window.addEventListener("keyup",e=>this.keys.delete(e.code),{signal});
    window.addEventListener("blur",()=>this.release(),{signal});
    document.addEventListener("visibilitychange",()=>{if(document.hidden)this.release();},{signal});
    document.getElementById("camera-home")?.addEventListener("click",()=>this.reset(),{signal});
  }

  update(dt:number,x:number,z:number,floor:number,jump:number,aspect:number,snap=false){
    this.turn((Number(this.keys.has("KeyF"))-Number(this.keys.has("KeyQ")))*dt*2.45,0);
    this.sinceManual+=dt;
    // Gentle follow: while you keep running roughly away from the camera, it slowly settles
    // behind you. It never swings when you run sideways or towards it, and waits after a swipe.
    if(this.moving) this.steady+=dt; else this.steady=0;
    // Follow only once the thumb settles on a direction (wobbles don't move the view).
    if(this.stickInput && this.moving && this.steady>.18 && this.sinceManual>.6 && !this.autoTurn){
      // Swing behind the runner smoothly, a full turn in about a second; when running straight
      // at the camera, keep turning the same way instead of flipping between left and right.
      let diff=shortest(this.course-this.targetYaw);
      if(Math.abs(diff)>2.8) diff=this.turnSign*Math.abs(diff); else if(Math.abs(diff)>.05) this.turnSign=Math.sign(diff);
      // Ease in, but never faster than ~240° a second.
      this.targetYaw+=clamp(diff*Math.min(1,dt*3.4),-dt*4.2,dt*4.2);
    }
    // Choose the short arc once, when the target changes. A per-frame wrap
    // near 180 degrees can reverse the turn while inertia is still decaying.
    this.yaw=this.autoTurn?this.pivot.step(this.yaw,this.targetYaw,dt,10.8,1.03)
                          :this.pivot.step(this.yaw,this.targetYaw,dt,25);
    if(Math.abs(this.targetYaw-this.yaw)<.001 && Math.abs(this.pivot.speed)<.01)this.autoTurn=false;
    this.facing+=shortest(this.course-this.facing)*(1-Math.exp(-dt*17));
    this.pitch=this.tilt.step(this.pitch,this.targetPitch,dt,21);
    this.distance=this.boom.step(this.distance,this.targetDistance,dt,16);
    this.x=this.followX.step(this.x,x,dt,14);
    this.z=this.followZ.step(this.z,z,dt,14);
    const height=floor+jump*.42;
    this.y=snap?height:this.followY.step(this.y,height,dt,17);
    const portrait=clamp(1/Math.max(.4,aspect)-1,0,1);
    const radius=this.distance*(1+.14*portrait);
    const pitch=this.pitch+portrait*.065;
    const reach=radius*Math.cos(pitch);
    return {x:this.x-Math.sin(this.yaw)*reach,y:this.y+29+Math.sin(pitch)*radius,
      z:this.z-Math.cos(this.yaw)*reach,pitch:pitch-.098,yaw:this.yaw+Math.PI};
  }

  // Capture the view direction at the start of a turn. Basing held input on
  // every new camera matrix would keep rotating the world beneath the player.
  move(dx:number,dy:number,stick=false):[number,number] {
    const speed=Math.min(1,Math.hypot(dx,dy));
    if(speed<.001){
      this.inputAngle=undefined;
      this.moving=false;
      return [0,0];
    }
    const angle=Math.atan2(-dx,-dy);
    if(stick){
      // The stick picks a direction on screen when you first touch it; while you hold it, the
      // direction stays put in the world (thumb movements add to it), so the camera can turn
      // behind you without the fighter running in circles.
      if(this.inputAngle===undefined || !this.stickInput){ this.course=this.yaw+angle; this.steady=0; }
      else{
        const change=shortest(angle-this.inputAngle);
        this.course+=change;
        if(Math.abs(change)>.05) this.steady=0;
      }
      this.inputAngle=angle;this.stickInput=stick;this.moving=true;
      return [Math.sin(this.course)*speed,Math.cos(this.course)*speed];
    }
    if(this.inputAngle===undefined || stick!==this.stickInput){
      const base=this.autoTurn && Math.abs(angle)<.001?this.targetYaw:this.yaw;
      this.course=base+angle;
    }else{
      const diff=shortest(angle-this.inputAngle);
      if(stick || (Math.abs(diff)<.8 && Math.abs(this.inputAngle)<.01)){
        this.course+=diff;
      }else if(Math.abs(diff)>.001 && Math.abs(angle)>.001){
        this.course=this.yaw+angle;
      }
    }
    if(this.inputAngle!==angle || stick!==this.stickInput){
      this.targetYaw=this.yaw+shortest(this.course-this.yaw);
      this.autoTurn=true;
    }
    this.inputAngle=angle;
    this.stickInput=stick;
    return [Math.sin(this.course)*speed,Math.cos(this.course)*speed];
  }
}
