import * as T from "three";
import {driftingIslands} from "./islands";

// Sample a volume along the viewing ray, with two wind speeds and a small
// world-space offset. No azimuth projection, mirrored horizon or panorama seam.
export function caldera(scene:T.Scene,studio=false){
  const time={value:0};
  const size=64;
  const density=new Uint8Array(size**3);
  let seed=729;
  for(let i=0;i<density.length;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    density[i]=seed>>>24;
  }
  const volume=new T.Data3DTexture(density,size,size,size);
  volume.format=T.RedFormat;
  volume.minFilter=volume.magFilter=T.LinearFilter;
  volume.wrapS=volume.wrapT=volume.wrapR=T.RepeatWrapping;
  volume.needsUpdate=true;
  const material=new T.ShaderMaterial({
    uniforms:{time,cloudNoise:{value:volume},low:{value:false}},
    side:T.BackSide,depthWrite:false,toneMapped:false,
    vertexShader:`varying vec3 ray;
      void main(){
        ray=position;
        vec3 view=mat3(viewMatrix)*position;
        gl_Position=projectionMatrix*vec4(view,1.);
        gl_Position.z=gl_Position.w;
      }`,
    fragmentShader:`uniform highp sampler3D cloudNoise;
      uniform float time;
      uniform bool low;
      varying vec3 ray;
      float n(vec3 p){return texture(cloudNoise,p/64.).r;}
      float clouds(vec3 p){
        float a=.54*n(p)+.27*n(p*2.07+5.1)+.13*n(p*4.18+.6);
        return a+(low?.03:.041*n(p*8.44)+.019*n(p*17.6));
      }
      void main(){
        vec3 d=normalize(ray);
        vec3 light=normalize(vec3(-.89,-.085,.38));
        float sun=length(d-light);
        float h=d.y+.145;
        float wind=time*.27;
        float heat=exp(-sun*1.65);
        float band=exp(-abs(h+.067)*4.7);
        vec3 color=mix(vec3(.004,.005,.07),vec3(.048,.039,.38),band);
        color+=vec3(.76,.105,.051)*band*(.19+heat);
        color+=vec3(.07,.26,.55)*exp(-length(d-vec3(.65,0.,-.76))*2.1);
        vec3 pole=d*vec3(6.,1.7,6.);
        float ribbon=n(pole+vec3(.09*wind,0.,wind*.12));
        if(!low){
          float aurora=exp(-10.*abs(h+.13-.37*ribbon))*(.15+.85*ribbon);
          color+=vec3(.023,.39,.47)*aurora*(.25+.43*d.x+.32*abs(d.z));
        }
        float stars=n(floor(d*325.)+.5);
        float st=length(fract(d*325.)-.5);
        color+=vec3(.9,.72,1.)*step(.988,stars)*(1.-smoothstep(.07,.42,st))*(.62+.37*sin(time*1.62+stars*2800.));
        color+=vec3(1.,.285,.062)*exp(-sun*9.)*2.4;
        color+=vec3(1.,.6,.23)*exp(-abs(sun-.073)*83.)*1.6;
        color=mix(vec3(.28,.041,.084)+vec3(.54,.16,.04)*pow(min(1.,sun/.073),5.),color,smoothstep(.068,.072,sun));

        // Two banks of illuminated clouds slide past one another and evolve.
        vec3 p=d+cameraPosition*.000102;
        vec3 q=p*vec3(7.1,12.7,7.1)+vec3(wind*.6,0.,wind*.19);
        float billow=clouds(q+vec3(0.,n(q*.64+time*.034),0.));
        float nearCloud=low?0.:clouds(p*vec3(12.,19.,12.)+vec3(-wind,.05*wind,.28*wind));
        float cover=billow-.505-h*.75;
        float nearCover=nearCloud-.59-h*.76;
        vec3 lightCol=mix(vec3(.42,.24,.99),vec3(1.,.36,.138),min(1.,heat*2.35));
        vec3 body=mix(vec3(.05,.027,.24),vec3(.25,.034,.158),heat);
        vec3 upper=mix(lightCol,body,smoothstep(-.06,.24,cover));
        upper+=lightCol*.44*exp(-abs(cover)*26.);
        color=mix(color,upper,smoothstep(-.082,.053,cover)*.8);
        vec3 lower=mix(vec3(.095,.049,.33)+lightCol*.30,vec3(.034,.013,.14),smoothstep(-.04,.27,nearCover));
        lower+=lightCol*.25*exp(-abs(nearCover)*21.);
        if(!low) color=mix(color,lower,smoothstep(-.048,.059,nearCover)*.92);
        color=mix(color,vec3(.023,.009,.073),smoothstep(.4,.99,-d.y));
        gl_FragColor=vec4(color,1.);
        #include <colorspace_fragment>
      }`
  });
  const sky=new T.Mesh(new T.SphereGeometry(10,48,32),material);
  sky.frustumCulled=false;
  // Test against already rendered opaque geometry to skip hidden sky pixels.
  sky.renderOrder=800;
  scene.add(sky);
  const islands=driftingIslands(time);
  scene.add(islands);
  return {
    update(t:number,large:boolean,low:boolean){
      time.value=t;
      material.uniforms.low.value=low;
      const scale=studio?.78:large?1.56:1;
      islands.scale.set(scale,1,scale);
    },
    dispose(){volume.dispose();}
  };
}

const DEPTH=400;
// Rock between the camera and the fighter is cut away so the wall never blocks the view.
export const wallFocus={value:new T.Vector3()};
export function shelves(){
  const group=new T.Group();
  const rock=new T.CylinderGeometry(.94,.7,1,6,4);
  const attr=rock.getAttribute("position");
  const colors=[];
  for(let j=0;j<attr.count;j++){
    const y=attr.getY(j);
    const x=attr.getX(j),z=attr.getZ(j);
    const cut=.90+.13*Math.sin(15*x+12*z);
    const s=cut*(y===.5?.79:y===.25?1.09:y===-.5?.28:1.04);
    const pitch=y===.5?.048*x+.022*z:0;
    attr.setXYZ(j,x*s,y===.25?.426:y+pitch,z*s);
    const c=new T.Color(y===.5?0x564477:y>=.25?0x3d3359:y===0?0x372345:0x181327);
    colors.push(c.r,c.g,c.b);
  }
  rock.setAttribute("color",new T.Float32BufferAttribute(colors,3));
  rock.computeVertexNormals();
  const stone=new T.MeshStandardMaterial({vertexColors:true,roughness:.86,flatShading:true});
  stone.onBeforeCompile=s=>{
    s.uniforms.wallFocus=wallFocus;
    s.vertexShader="varying float altitude;\nvarying vec3 wallPoint;\n"+s.vertexShader.replace("#include <project_vertex>",
      "#include <project_vertex>\n wallPoint=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;\n altitude=wallPoint.y;");
    s.fragmentShader="uniform vec3 wallFocus;\nvarying vec3 wallPoint;\nvarying float altitude;\n"+s.fragmentShader.replace("void main() {","void main() {\n if(distance(wallPoint,cameraPosition)<distance(wallFocus,cameraPosition)-45.) discard;").replace("#include <emissivemap_fragment>",`#include <emissivemap_fragment>
      float heat=exp(-abs(altitude+396.)*.078);
      totalEmissiveRadiance+=vec3(.98,.062,.003)*heat*(.25+.17*normal.y);`);
  };
  const columns=new T.InstancedMesh(rock,stone,208);
  columns.frustumCulled=false;
  const part=new T.Object3D();
  let n=0;
  const rand=(i:number)=>T.MathUtils.euclideanModulo(Math.sin(i*171.49+45.6)*47183,1);
  function column(a:number,r:number,top:number,height:number,w:number){
    // Columns run from their crest down past the third floor to the lava.
    height+=DEPTH;
    part.position.set(Math.cos(a)*r,top-.5*height,Math.sin(a)*r);
    part.scale.set(w,height,w*(.82+.34*rand(n)));
    part.rotation.set(.06*rand(n),a*3,(rand(n+7)-.5)*.14);
    part.updateMatrix();
    columns.setMatrixAt(n,part.matrix);
    columns.setColorAt(n,new T.Color().setScalar(.38+.58*rand(n+97)));
    n++;
  }
  // A broken ring of basalt around the lava and detached groups beyond it.
  for(let i=0;i<104;i++){
    const a=i*Math.PI/52;
    const ridge=Math.pow(.5+.5*Math.sin(7*a+.6),3);
    column(a,356+rand(i)*9,-23+ridge*(14+39*rand(i+2)),136+rand(i+62)*66,20+rand(i+9)*9);
    column(a+.018,341+rand(i+5)*6,-28+ridge*22+rand(i+12)*12,89,12+rand(i)*8);
  }
  columns.count=n;
  group.add(columns);
  return group;
}
