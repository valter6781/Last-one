import * as T from "three";
import {mergeGeometries} from "three/examples/jsm/utils/BufferGeometryUtils.js";
export type Gate={kind:"bar"|"slide"|"spin"|"hammer"|"punch"|"bumper"|"wall"|"pin"|"ball"|"belt"|"blink",x?:number,z:number,speed:number,span:number,height:number,phase?:number,accel?:number};
export type Piece={kind:"poly"|"disc",pts:[number,number][],x:number,y:number,r:number,color:string,top:number};
export type Block={x:number,y:number,w:number,d:number,h:number};
export type Layout={pieces:Piece[],walls:Block[],finish:number,arch:number,pads?:[number,number,number][]};

// Same formulas as the server (src/course.rs), so traps are where the server thinks they are.
const PIVOT=232, BUMPER_X=[-150,0,150];
export function hammerAngle(g:Gate,t:number){ return g.height*Math.sin(g.speed*t+(g.phase??0)); }
export function bumperX(g:Gate,t:number,i:number){ return (g.x??0)+BUMPER_X[i]+g.span*Math.sin(g.speed*t+(g.phase??0)+i*.6); }
export function pinOut(g:Gate,t:number){
  const u=(((t+(g.accel??0))%g.speed)+g.speed)%g.speed/g.speed;
  return u<.1?u/.1:u<.3?1:u<.55?1-(u-.3)/.25:0;
}
export function ballX(g:Gate,t:number){ return (g.x??0)+g.span*Math.sin(g.speed*t+(g.phase??0)); }
// Blinking tile phase 0..1 (up while < BLINK_UP) and sliding wall position: same as the server.
export const BLINK_UP=0.66;
export function blinkPhase(g:Gate,t:number){ return (((t+(g.accel??0))%g.speed)+g.speed)%g.speed/g.speed; }
export function slideX(g:Gate,t:number){ return (g.x??0)+145*Math.sin((g.phase??0)+g.speed*t+(g.accel??0)*t*t); }

// Obstacle trim in the game's own palette: deep purple glaze with gold (like the arena tiles).
const PINK=0x6a2fd6, LIGHT=0x9fdcf2, INK=0x2a2f45, YELLOW=0xffc928, RAIL=0xf5b93a;

function canvasTexture(w:number,h:number,draw:(c:CanvasRenderingContext2D)=>void){
  const canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;
  draw(canvas.getContext("2d")!);
  const tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;
  return tex;
}

// Floor in the style of the survival arena: glazed stone hex tiles (purple, magenta, a few blue),
// drawn in world space so every slab lines up with the same tile grid.
const THEMES:Record<string,number>={"#2ec4ff":0,"#ffc928":1,"#f2c12e":1,"#ff9a2a":2};
function stoneFloor(theme:number){
  const m=new T.MeshStandardMaterial({color:0xffffff,roughness:.8,metalness:0});
  m.customProgramCacheKey=()=>"course-stone-"+theme;
  m.onBeforeCompile=shader=>{
    shader.uniforms.theme={value:theme};
    shader.vertexShader=shader.vertexShader
      .replace("#include <common>","#include <common>\nvarying vec3 wPos;varying vec3 wNrm;")
      .replace("#include <begin_vertex>","#include <begin_vertex>\nwPos=(modelMatrix*vec4(transformed,1.)).xyz;wNrm=normalize(mat3(modelMatrix)*objectNormal);");
    shader.fragmentShader=shader.fragmentShader
      .replace("#include <common>",`#include <common>
        varying vec3 wPos;varying vec3 wNrm;uniform float theme;
        float grain(vec2 v){vec3 a=fract(v.xyx*vec3(.1031,.11369,.13787));a+=dot(a,a.yzx+19.19);return fract((a.x+a.y)*a.z);}
        float clouds(vec2 p){vec2 f=fract(p);f=f*f*(3.-2.*f);vec2 i=floor(p);
          return mix(mix(grain(i),grain(i+vec2(1.,0.)),f.x),mix(grain(i+vec2(0.,1.)),grain(i+1.),f.x),f.y);}`)
      .replace("#include <color_fragment>",`#include <color_fragment>
        vec2 q=wPos.xz/72.7;
        vec2 rr=vec2(1.,1.7320508),hh=rr*.5;
        vec2 a=mod(q,rr)-hh,b=mod(q-hh,rr)-hh;
        vec2 g=dot(a,a)<dot(b,b)?a:b;
        vec2 cell=q-g;
        float r=max(abs(g.x),dot(abs(g),vec2(.5,.8660254)))*2.;
        // Exact whole-number id of the hex (cell centres sit on a 0.5 x 0.866 lattice). Using floor() of a
        // scaled float flipped between neighbours inside one hex and painted it with stripes/noise.
        vec2 hexId=vec2(floor(cell.x*2.+.5),floor(cell.y/.8660254+.5));
        float seed=fract(sin(dot(hexId,vec2(12.9898,78.233)))*43758.5453);
        float wave=.5+.5*sin(cell.x*.95+cell.y*1.24+seed*1.8);
        vec3 glaze;
        if(theme<.5){
          glaze=mix(vec3(.037,.014,.18),vec3(.215,.02,.41),wave);
          glaze=mix(glaze,vec3(.005,.22,.7),smoothstep(.8,.95,seed));
          glaze=mix(glaze,vec3(.44,.016,.28),1.-smoothstep(.05,.18,seed));
        }else if(theme<1.5){
          glaze=mix(vec3(.4,.012,.2),vec3(.62,.04,.33),wave);
        }else{
          glaze=mix(vec3(.007,.091,.33),vec3(.05,.55,.8),wave);
        }
        // Soft marbling only: fine noise turned into stripes on phones (aliasing / float precision).
        vec2 v=g*3.+seed*6.;
        float cloud=clouds(v*2.5)*.55+clouds(v*6.)*.3+clouds(v*13.)*.15;
        float stripe=smoothstep(.9,.94,r)*(1.-smoothstep(.95,.975,r));
        float groove=smoothstep(.975,1.,r);
        float top=smoothstep(.6,.9,wNrm.y);
        float facet=.62+.12*g.y+.5*cloud+.12*(1.-r);
        glaze*=.83+.28*cloud;
        vec3 face=glaze*facet*(1.-.75*groove)+stripe*glaze*.9;
        diffuseColor.rgb=mix(glaze*.3,face,top);`)
      .replace("#include <emissivemap_fragment>",`#include <emissivemap_fragment>
        totalEmissiveRadiance+=glaze*(.08+.5*stripe)*smoothstep(.6,.9,wNrm.y);`);
  };
  return m;
}

// The obstacle course: bright slabs over the lava with rails, spinners, punchers and a finish arch.
export class Course {
  readonly root=new T.Group();
  private built?:Layout;
  private movers:{gate:Gate;obj:T.Object3D;extra?:T.Object3D[]}[]=[];
  private mats=new Map<string,T.Material>();
  private stripes=canvasTexture(128,32,c=>{
    const g=c.createLinearGradient(0,0,0,32);g.addColorStop(0,"#8b4dff");g.addColorStop(.5,"#5a1fc4");g.addColorStop(1,"#3a1290");
    c.fillStyle=g;c.fillRect(0,0,128,32);c.fillStyle="#ffcf4a";
    for(let x=-32;x<160;x+=32){c.beginPath();c.moveTo(x,32);c.lineTo(x+14,32);c.lineTo(x+30,0);c.lineTo(x+16,0);c.fill();}
  });
  private mat(color:number|string|T.Color,opts:Partial<T.MeshStandardMaterialParameters>={}){
    const key=(color instanceof T.Color?color.getHexString():String(color))+JSON.stringify(opts);
    let m=this.mats.get(key);
    if(!m){m=new T.MeshStandardMaterial({color:new T.Color(color),roughness:.55,metalness:.05,...opts});this.mats.set(key,m);}
    return m;
  }
  private stones=new Map<number,T.Material>();
  private stone(color:string){
    const theme=THEMES[color.toLowerCase()]??0;
    let m=this.stones.get(theme);
    if(!m){m=stoneFloor(theme);this.stones.set(theme,m);}
    return m;
  }
  private mesh(geo:T.BufferGeometry,mat:T.Material,parent:T.Object3D,x=0,y=0,z=0){
    const m=new T.Mesh(geo,mat);m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;
  }
  private clear(){
    for(const child of [...this.root.children]){this.root.remove(child);child.traverse(o=>{if(o instanceof T.Mesh)o.geometry.dispose();});}
    this.movers=[];
  }
  private slab(p:Piece){
    const color=new T.Color(p.color);
    if(p.kind==="disc"){
      this.mesh(new T.CylinderGeometry(p.r,p.r,3,56),this.stone(p.color),this.root,p.x,p.top+4,p.y).castShadow=false;
      return;
    }
    const shape=new T.Shape(p.pts.map(([x,y])=>new T.Vector2(x,-y)));
    const paint=p.top>0;
    const depth=paint?2:26;
    const geo=new T.ExtrudeGeometry(shape,{depth,bevelEnabled:!paint,bevelSize:5,bevelThickness:4,bevelSegments:2});
    geo.rotateX(-Math.PI/2);
    // Painted pads lie on the floor; overlapping pads of two colours used to flicker into a speckled
    // pattern (z-fighting). Each pad gets its own tiny height and a depth offset.
    this.paintCount=(this.paintCount+1)%12;
    // Overlapping floor slabs at the same height flickered into stripes (z-fighting): give each one
    // its own hair of height so the GPU always knows which is on top.
    this.slabCount=(this.slabCount+1)%40;
    const m=this.mesh(geo,this.stone(p.color),this.root,0,paint?p.top+4.6+this.paintCount*.15:-depth+this.slabCount*.02,0);
    // Thin painted pads sit just above the slab that casts the shadow; receiving shadows there gave
    // "shadow acne" (the striped/pixel tiles). They glow a little instead.
    if(paint){m.castShadow=false;m.receiveShadow=false;m.renderOrder=1+this.paintCount;}
  }
  // Hurdle: a low candy-striped bar on two posts, right across the lane. Jump it.
  private hurdle(w:Block){
    const len=Math.max(w.w,w.d);
    const g=new T.Group();g.position.set(w.x,0,w.y);if(w.d>w.w)g.rotation.y=Math.PI/2;this.root.add(g);
    const bar=this.mesh(new T.CylinderGeometry(7,7,len,16),this.mat(0x8b4dff,{emissive:0x2a0a66,emissiveIntensity:.6,roughness:.4}),g,0,w.h-3,0);bar.rotation.z=Math.PI/2;
    // Gold bands along the bar instead of a fine stripe texture (that flickered on phones).
    for(let x=-len/2+30;x<len/2-10;x+=60){const band=this.mesh(new T.CylinderGeometry(7.6,7.6,8,16),this.mat(0xffcf4a,{emissive:0x553300}),g,x,w.h-3,0);band.rotation.z=Math.PI/2;}
    for(const x of [-len/2,len/2]){ this.mesh(new T.CylinderGeometry(5,7,w.h,10),this.mat(RAIL),g,x,w.h/2,0); }
    this.mesh(new T.BoxGeometry(len,3,12),this.mat(0xffcf4a,{emissive:0x553300}),g,0,1.6,0);
  }
  private rail(w:Block){
    if(w.h<=20){ this.hurdle(w); return; }
    const along=w.w>w.d, len=Math.max(w.w,w.d), thin=Math.min(w.w,w.d);
    const group=new T.Group();group.userData.rail=true;group.position.set(w.x,0,w.y);if(!along)group.rotation.y=Math.PI/2;this.root.add(group);
    this.mesh(new T.BoxGeometry(len,16,thin+6),this.mat(0x2b1766),group,0,8,0);
    const bar=this.mesh(new T.CylinderGeometry(6.5,6.5,len,12),this.mat(RAIL),group,0,27,0);bar.rotation.z=Math.PI/2;
    for(let x=-len/2;x<=len/2+1;x+=Math.max(60,len/Math.ceil(len/140))){
      this.mesh(new T.CylinderGeometry(4,4,14,8),this.mat(RAIL),group,x,18,0);
      this.mesh(new T.SphereGeometry(8,12,8),this.mat(RAIL),group,x,27,0);
    }
  }
  // Rails are hundreds of small parts: merge them into one mesh per colour (far fewer draw calls on phones).
  private mergeRails(){
    const byMat=new Map<T.Material,T.BufferGeometry[]>();
    const groups=this.root.children.filter(c=>c.userData.rail);
    for(const g of groups){
      g.updateMatrixWorld(true);
      g.traverse(o=>{
        if(!(o instanceof T.Mesh))return;
        const geo=(o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone()).applyMatrix4(o.matrixWorld);
        for(const k of Object.keys(geo.attributes))if(k!=="position"&&k!=="normal")geo.deleteAttribute(k);
        const list=byMat.get(o.material as T.Material)??[];list.push(geo);byMat.set(o.material as T.Material,list);
        o.geometry.dispose();
      });
      this.root.remove(g);
    }
    for(const [mat,geos] of byMat){
      const merged=mergeGeometries(geos);if(!merged)continue;
      geos.forEach(g=>g.dispose());
      const m=new T.Mesh(merged,mat);m.castShadow=true;m.receiveShadow=true;this.root.add(m);
    }
  }
  private spinner(g:Gate){
    const group=new T.Group();group.position.set(g.x??0,0,g.z);this.root.add(group);
    this.mesh(new T.CylinderGeometry(30,34,3,24),this.mat(PINK),group,0,1.5,0);
    this.mesh(new T.CylinderGeometry(16,17,24,20),this.mat(PINK),group,0,12,0);
    this.mesh(new T.CylinderGeometry(12,12,2,20),this.mat(0x5b6274),group,0,24.5,0);
    this.mesh(new T.CylinderGeometry(9.5,9.5,2.4,20),this.mat(LIGHT,{emissive:0x1d4a5a}),group,0,25,0);
    const arm=new T.Group();group.add(arm);
    // Solid purple bar with gold bands (a fine stripe texture shimmered into pixels on phones).
    const striped=this.mat(0x8b4dff,{emissive:0x2a0a66,emissiveIntensity:.6,roughness:.4});
    const band=this.mat(0xffcf4a,{emissive:0x553300});
    for(const s of [-1,1]){
      const len=g.span-22;
      const bar=this.mesh(new T.CylinderGeometry(8,8,len,16,1),striped,arm,s*(20+len/2),16,0);bar.rotation.z=Math.PI/2;
      for(let d=30;d<len-6;d+=45){const b=this.mesh(new T.CylinderGeometry(8.6,8.6,7,16),band,arm,s*(20+d),16,0);b.rotation.z=Math.PI/2;}
      this.mesh(new T.SphereGeometry(8,12,8),this.mat(PINK),arm,s*(20+len),16,0);
      const neck=this.mesh(new T.CylinderGeometry(5,5,8,10),this.mat(PINK),arm,s*17,16,0);neck.rotation.z=Math.PI/2;
    }
    this.movers.push({gate:g,obj:group});
  }
  private pin(g:Gate){
    const group=new T.Group();group.position.set(g.x??0,0,g.z);this.root.add(group);
    const purple=0xd54cf5;
    this.mesh(new T.CylinderGeometry(20,30,14,10),this.mat(purple),group,0,7,0);
    this.mesh(new T.CylinderGeometry(10,10,64,12),this.mat(LIGHT),group,0,44,0);
    this.mesh(new T.CylinderGeometry(11,11,5,10),this.mat(INK),group,0,77,0);
    this.mesh(new T.CylinderGeometry(17,17,30,14),this.mat(purple),group,0,40,0);
    // The glove points along the punch direction and slides out.
    const aim=new T.Group();aim.rotation.y=-(g.phase??0);aim.position.y=40;group.add(aim);
    const glove=new T.Group();aim.add(glove);
    const rod=this.mesh(new T.CylinderGeometry(5,5,1,10),this.mat(LIGHT),aim,0,0,0);rod.rotation.z=Math.PI/2;
    const drum=this.mesh(new T.CylinderGeometry(27,27,24,20),this.mat(0xff6fe0),glove,0,0,0);drum.rotation.z=Math.PI/2;
    const face=this.mesh(new T.CylinderGeometry(22,22,2,20),this.mat(0xff9cec),glove,12.5,0,0);face.rotation.z=Math.PI/2;
    this.movers.push({gate:g,obj:glove,extra:[rod]});
  }
  private ball(g:Gate){
    const m=this.mesh(new T.SphereGeometry(g.height,20,14),this.mat(0x3bea6a,{roughness:.3,emissive:0x0b3a16}),this.root,g.x??0,g.height,g.z);
    this.movers.push({gate:g,obj:m});
  }
  private hammer(g:Gate){
    const group=new T.Group();group.position.set(g.x??0,0,g.z);this.root.add(group);
    for(const s of [-1,1]){
      this.mesh(new T.CylinderGeometry(9,11,PIVOT+10,12),this.mat(LIGHT),group,s*262,(PIVOT+10)/2,0);
      this.mesh(new T.CylinderGeometry(20,24,10,12),this.mat(PINK),group,s*262,5,0);
    }
    const beam=this.mesh(new T.CylinderGeometry(9,9,540,12),this.mat(RAIL),group,0,PIVOT+6,0);beam.rotation.z=Math.PI/2;
    const arm=new T.Group();arm.position.y=PIVOT;group.add(arm);
    this.mesh(new T.CylinderGeometry(5,5,g.span,10),this.mat(LIGHT),arm,0,-g.span/2,0);
    const stripe=this.stripes.clone();stripe.repeat.set(3,1);stripe.wrapS=T.RepeatWrapping;stripe.needsUpdate=true;
    const head=this.mesh(new T.CylinderGeometry(34,34,66,24),new T.MeshStandardMaterial({map:stripe,roughness:.45}),arm,0,-g.span,0);head.rotation.x=Math.PI/2;
    for(const s of [-1,1])this.mesh(new T.CylinderGeometry(36,36,6,24),this.mat(PINK),arm,0,-g.span,s*33).rotation.x=Math.PI/2;
    this.movers.push({gate:g,obj:arm});
  }
  private bumpers(g:Gate){
    const parts:T.Object3D[]=[];
    for(let i=0;i<3;i++){
      const b=new T.Group();b.position.z=g.z;this.root.add(b);parts.push(b);
      this.mesh(new T.CylinderGeometry(g.height,g.height*1.08,40,24),this.mat(i===1?0x8b4dff:0x5a1fc4,{emissive:0x2a0a66,emissiveIntensity:.5,roughness:.4}),b,0,20,0);
      const rim=this.mesh(new T.TorusGeometry(g.height+2,4,8,24),this.mat(0xffcf4a,{emissive:0x553300}),b,0,40,0);rim.rotation.x=Math.PI/2;
    }
    this.movers.push({gate:g,obj:parts[0],extra:parts});
  }
  private arch(z:number){
    const g=new T.Group();g.position.z=z;this.root.add(g);
    const checker=canvasTexture(64,128,c=>{for(let y=0;y<8;y++)for(let x=0;x<4;x++){c.fillStyle=(x+y)%2?"#f0b437":"#f8c94e";c.fillRect(x*16,y*16,16,16);}});
    for(const s of [-1,1]){
      this.mesh(new T.BoxGeometry(46,118,46),new T.MeshStandardMaterial({map:checker,roughness:.6}),g,s*185,59,0);
      this.mesh(new T.CylinderGeometry(22,24,26,14),this.mat(RAIL),g,s*185,8,0);
    }
    const curve=new T.CatmullRomCurve3([new T.Vector3(-185,112,0),new T.Vector3(-160,170,0),new T.Vector3(-110,196,0),new T.Vector3(110,196,0),new T.Vector3(160,170,0),new T.Vector3(185,112,0)]);
    this.mesh(new T.TubeGeometry(curve,40,15,12,false),this.mat(0x8fb4c8),g);
    const bar=this.mesh(new T.CylinderGeometry(10,10,330,14),this.mat(RAIL),g,0,150,0);bar.rotation.z=Math.PI/2;
    const sign=canvasTexture(512,112,c=>{
      c.fillStyle="#d8262f";c.beginPath();c.roundRect(4,4,504,104,30);c.fill();
      c.fillStyle="#e8edf2";c.font="900 78px system-ui,Arial";c.textAlign="center";c.textBaseline="middle";c.fillText("ФИНИШ",256,60);
    });
    const plate=new T.MeshStandardMaterial({map:sign,roughness:.5});
    this.mesh(new T.BoxGeometry(240,50,12),[this.mat(0xd8262f),this.mat(0xd8262f),this.mat(0xd8262f),this.mat(0xd8262f),plate,plate] as unknown as T.Material,g,0,200,0);
    this.mesh(new T.BoxGeometry(290,50,18),this.mat(RAIL),g,0,200,0).scale.set(1,.7,.8);
    // Checkered finish line on the floor.
    const line=canvasTexture(256,16,c=>{for(let x=0;x<32;x++)for(let y=0;y<2;y++){c.fillStyle=(x+y)%2?"#111":"#fff";c.fillRect(x*8,y*8,8,8);}});
    const strip=new T.Mesh(new T.PlaneGeometry(300,10),new T.MeshBasicMaterial({map:line}));strip.rotation.x=-Math.PI/2;strip.position.set(0,3.6,0);g.add(strip);
    // Flags on both sides.
    const flag=canvasTexture(256,384,c=>{
      const grad=c.createLinearGradient(0,0,256,384);grad.addColorStop(0,"#2d63c9");grad.addColorStop(1,"#1b3f8f");
      c.fillStyle=grad;c.fillRect(0,0,256,384);
      c.textAlign="center";c.lineJoin="round";c.font="900 96px system-ui,Arial";
      for(const [txt,y,col] of [["LAST",150,"#f4f7fb"],["ONE",262,"#ffc23a"]] as const){c.lineWidth=14;c.strokeStyle="#1a2140";c.strokeText(txt,128,y);c.fillStyle=col;c.fillText(txt,128,y);}
    });
    // Poles stand on the finish platform; each banner has a readable front and back.
    const front=new T.MeshStandardMaterial({map:flag,side:T.FrontSide,roughness:.7});
    for(const s of [-1,1]){
      const x=s*196;
      this.mesh(new T.CylinderGeometry(4,4,190,8),this.mat(0x546a8a),g,x,95,40);
      this.mesh(new T.SphereGeometry(9,12,8),this.mat(RAIL),g,x,192,40);
      this.mesh(new T.CylinderGeometry(14,16,22,10),this.mat(RAIL),g,x,11,40);
      const bx=x+s*41;
      const f=this.mesh(new T.PlaneGeometry(78,118),front,g,bx,128,40.6);f.castShadow=false;
      const back=this.mesh(new T.PlaneGeometry(78,118),front,g,bx,128,39.4);back.rotation.y=Math.PI;back.castShadow=false;
    }
  }
  // Conveyor: a dark strip with glowing chevrons that scroll the way it pushes.
  private belt(g:Gate){
    const vx=g.accel??0, vy=g.speed;
    const tex=canvasTexture(64,64,c=>{
      c.fillStyle="#1d1442";c.fillRect(0,0,64,64);
      c.strokeStyle="#ffd23a";c.lineWidth=9;c.lineCap="round";
      c.beginPath();c.moveTo(12,40);c.lineTo(32,20);c.lineTo(52,40);c.stroke();
    });
    tex.wrapS=tex.wrapT=T.RepeatWrapping;
    const w=g.span*2,l=g.height*2;
    tex.repeat.set(Math.max(1,Math.round(w/60)),Math.max(1,Math.round(l/60)));
    const mat=new T.MeshStandardMaterial({map:tex,roughness:.6,emissive:0x6a3a00,emissiveMap:tex,emissiveIntensity:.8});
    const plane=new T.Mesh(new T.PlaneGeometry(w,l),mat);
    plane.rotation.x=-Math.PI/2;
    // Chevrons point where the belt carries you (+y in the world is towards the start).
    plane.rotation.z=Math.atan2(-vx,-vy);
    if(Math.abs(vx)>Math.abs(vy)){ plane.geometry=new T.PlaneGeometry(l,w); tex.repeat.set(tex.repeat.y,tex.repeat.x); }
    plane.position.set(g.x??0,5.2,g.z);plane.receiveShadow=true;
    this.root.add(plane);
    this.movers.push({gate:g,obj:plane});
  }
  // Blinking tile: a stone hex-style slab that glows red, shakes and drops away, then comes back.
  private blinkTile(g:Gate){
    // Our hex tiles on top with a thin gold frame, purple sides; the top glows red before it drops.
    const size=g.span*2+4;
    const geo=new T.BoxGeometry(size,24,size);
    // Same glazed hex floor as the slabs (own copy, so only this tile glows when it warns).
    const top=stoneFloor(0);top.emissive.setHex(0x2a0a66);top.emissiveIntensity=.35;
    const side=this.mat(0x4a1fa8,{emissive:0x1a0640});
    const box=new T.Mesh(geo,[side,side,top,side,side,side]);box.position.set(g.x??0,-12,g.z);box.castShadow=box.receiveShadow=true;
    box.userData.warn=top;
    const gold=this.mat(0xffcf4a,{emissive:0x553300});
    for(const [w,d,x,z] of [[size,4,0,size/2-2],[size,4,0,-size/2+2],[4,size,size/2-2,0],[4,size,-size/2+2,0]] as const){
      const bar=new T.Mesh(new T.BoxGeometry(w,3,d),gold);bar.position.set(x,12.6,z);box.add(bar);
    }
    this.root.add(box);
    this.movers.push({gate:g,obj:box});
  }
  // Sliding wall: a striped block that sweeps across the track.
  private hexTiles=canvasTexture(256,128,c=>{
    // Glazed stone hex tiles with gold seams, like the floor of the arena.
    c.fillStyle="#2a0f6e";c.fillRect(0,0,256,128);
    const r=26,h=r*Math.sqrt(3);
    const cols=["#5b1fc0","#7a2fd8","#b02a9a","#1f5fd0","#6a24cc"];
    let k=0;
    for(let y=-h;y<128+h;y+=h) for(let x=-r*2,i=0;x<256+r*2;x+=r*1.5,i++){
      const cy=y+(i%2?h/2:0);
      c.beginPath();for(let a=0;a<6;a++){const t=a*Math.PI/3;c.lineTo(x+r*.92*Math.cos(t),cy+r*.92*Math.sin(t));}c.closePath();
      c.fillStyle=cols[(k++*7+i)%cols.length];c.fill();c.strokeStyle="#ffcf4a";c.lineWidth=2.5;c.stroke();
    }
  });
  private slider(g:Gate){
    const tex=this.hexTiles.clone();tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.repeat.set(Math.max(1,g.span/60),Math.max(1,g.height/60));tex.needsUpdate=true;
    const block=new T.Group();block.position.set(g.x??0,0,g.z);this.root.add(block);
    this.mesh(new T.BoxGeometry(g.span*2,g.height,36),[this.mat(PINK),this.mat(PINK),this.mat(0xffcf4a,{emissive:0x553300}),this.mat(PINK),new T.MeshStandardMaterial({map:tex,roughness:.5,emissive:0x2a0a66,emissiveIntensity:.4}),new T.MeshStandardMaterial({map:tex,roughness:.5,emissive:0x2a0a66,emissiveIntensity:.4})] as unknown as T.Material,block,0,g.height/2,0);
    this.movers.push({gate:g,obj:block});
  }
  private build(layout:Layout,gates:Gate[]){
    this.clear();this.built=layout;
    for(const p of layout.pieces)this.slab(p);
    for(const w of layout.walls)this.rail(w);
    this.mergeRails();
    for(const g of gates){
      if(g.kind==="spin")this.spinner(g);
      else if(g.kind==="pin")this.pin(g);
      else if(g.kind==="ball")this.ball(g);
      else if(g.kind==="hammer")this.hammer(g);
      else if(g.kind==="bumper")this.bumpers(g);
      else if(g.kind==="belt")this.belt(g);
      else if(g.kind==="blink")this.blinkTile(g);
      else if(g.kind==="slide")this.slider(g);
    }
    this.arch(layout.arch);
    for(const p of layout.pads??[]) this.pad(p);
  }
  // Checkpoint pad: step on it to save. A glowing green plate across the track with flags at the sides.
  private padTex=canvasTexture(512,96,c=>{
    const g=c.createLinearGradient(0,0,0,96);g.addColorStop(0,"#1fd47a");g.addColorStop(1,"#0a8a54");
    c.fillStyle=g;c.fillRect(0,0,512,96);
    c.fillStyle="#ffffff22";for(let x=0;x<512;x+=32){c.fillRect(x,0,16,96);}
    c.fillStyle="#fff";c.font="900 44px system-ui,Arial";c.textAlign="center";c.textBaseline="middle";c.fillText("✔ СОХРАНЕНИЕ",256,50);
  });
  private pad([x,y,half]:[number,number,number]){
    const w=Math.max(80,half*2-10), d=84;
    const plate=this.mesh(new T.BoxGeometry(w,2,d),[this.mat(0x0a8a54),this.mat(0x0a8a54),new T.MeshStandardMaterial({map:this.padTex,emissive:0x0d5a36,emissiveIntensity:.6,roughness:.5}),this.mat(0x0a8a54),this.mat(0x0a8a54),this.mat(0x0a8a54)] as unknown as T.Material,this.root,x,6.2,y);
    plate.receiveShadow=false;plate.castShadow=false;
    for(const s of [-1,1]){
      this.mesh(new T.CylinderGeometry(3,3,70,8),this.mat(0xffffff),this.root,x+s*(w/2+6),35,y);
      const flag=this.mesh(new T.BoxGeometry(2,20,30),this.mat(0x1fd47a,{emissive:0x0d5a36}),this.root,x+s*(w/2+6),60,y-15);
      flag.castShadow=false;
    }
  }
  private probe=new T.Vector3();
  private paintCount=0;
  private slabCount=0;
  update(gates:Gate[],layout:Layout|null|undefined,tick:number,camera?:T.Camera){
    if(!layout)return;
    if(this.built!==layout)this.build(layout,gates);
    for(const m of this.movers){
      const g=m.gate;
      if(g.kind==="spin")m.obj.rotation.y=-((g.phase??0)+g.speed*tick);
      else if(g.kind==="hammer")m.obj.rotation.z=hammerAngle(g,tick);
      else if(g.kind==="ball"){m.obj.position.x=ballX(g,tick);m.obj.rotation.z=-ballX(g,tick)/g.height;}
      else if(g.kind==="bumper")m.extra!.forEach((b,i)=>b.position.x=bumperX(g,tick,i));
      else if(g.kind==="belt"){
        const map=((m.obj as T.Mesh).material as T.MeshStandardMaterial).map!;
        map.offset.y=-(Math.hypot(g.speed,g.accel??0)*tick/60)%1;
      }
      else if(g.kind==="blink"){
        const u=blinkPhase(g,tick), mat=m.obj.userData.warn as T.MeshStandardMaterial;
        const warn=u>BLINK_UP-0.18 && u<BLINK_UP;
        const gone=u>=BLINK_UP;
        // Drops quickly when it goes, rises back just before it is solid again.
        const drop=gone?Math.min(1,(u-BLINK_UP)/0.06)*(u>0.95?Math.max(0,1-(u-0.95)/0.05):1):0;
        m.obj.position.y=-12-drop*260;
        m.obj.visible=drop<0.98;
        const shake=warn?Math.sin(tick*2.1)*1.6:0;
        m.obj.position.x=(g.x??0)+shake;
        mat.emissive.setHex(warn?0xff2a10:0x2a0a66);
        mat.emissiveIntensity=warn?0.6+0.6*Math.abs(Math.sin(tick*.5)):0.35;
      }
      else if(g.kind==="slide")m.obj.position.x=slideX(g,tick);
      else if(g.kind==="pin"){
        const reach=25+g.span*pinOut(g,tick);
        m.obj.position.x=reach;
        const rod=m.extra![0];rod.scale.y=reach;rod.position.x=reach/2;
      }
      // An obstacle right in front of the camera would fill the screen: hide it for that moment.
      if(camera && (g.kind==="hammer"||g.kind==="pin")){
        const part=g.kind==="hammer"?m.obj.children[1]:m.obj.parent!.parent!;
        part.getWorldPosition(this.probe);
        const target=g.kind==="hammer"?m.obj:m.obj.parent!.parent!;
        target.visible=this.probe.distanceTo(camera.position)>(g.kind==="hammer"?120:85);
      }
    }
  }
}
