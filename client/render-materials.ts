import * as T from "three";
import type {ModelConfig} from "./arena-assets";

function bevelTile(source:T.BufferGeometry){
  source.computeBoundingBox();
  const bounds=source.boundingBox!;
  const radius=(bounds.max.y-bounds.min.y)*.5;
  const thickness=bounds.max.z-bounds.min.z;
  const bevel=radius*.039;
  const outline=new T.Shape();
  for(let i=0;i<6;i++){
    const angle=Math.PI/2+i*Math.PI/3;
    const x=Math.cos(angle)*(radius-bevel*1.18);
    const y=Math.sin(angle)*(radius-bevel*1.18);
    if(i===0) outline.moveTo(x,y);else outline.lineTo(x,y);
  }
  outline.closePath();
  const mesh=new T.ExtrudeGeometry(outline,{depth:thickness-2*bevel,steps:1,
    bevelEnabled:true,bevelSize:bevel,bevelThickness:bevel,bevelSegments:2});
  mesh.translate(0,0,bounds.min.z+bevel);
  const original=source.getAttribute("color");
  const rgb=new Float32Array(mesh.getAttribute("position").count*3);
  for(let i=0;i<rgb.length;i+=3){
    rgb[i]=original.getX(0);rgb[i+1]=original.getY(0);rgb[i+2]=original.getZ(0);
  }
  mesh.setAttribute("color",new T.BufferAttribute(rgb,3));
  return mesh;
}

function shadeStone(material:T.MeshStandardMaterial, stage:string){
  material.roughness=.84;
  material.customProgramCacheKey=()=>"royale-"+stage;
  material.onBeforeCompile=shader=>{
    shader.uniforms.danger={value:stage==="intact"?0:stage==="cracked"?.48:1};
    shader.vertexShader=shader.vertexShader
      .replace("#include <common>",`#include <common>
        varying vec3 localTile;
        varying vec2 tileCenter;
        varying float floorY;`)
      .replace("#include <begin_vertex>",`#include <begin_vertex>
        localTile=position;
        #ifdef USE_INSTANCING
          tileCenter=instanceMatrix[3].xz;floorY=instanceMatrix[3].y;
        #else
          tileCenter=modelMatrix[3].xz;floorY=modelMatrix[3].y;
        #endif`);
    shader.fragmentShader=shader.fragmentShader
      .replace("#include <common>",`#include <common>
        varying vec3 localTile;
        varying vec2 tileCenter;
        varying float floorY;
        uniform float danger;
        float grain(vec2 v){
          vec3 a=fract(v.xyx*vec3(.1031,.11369,.13787));
          a+=dot(a,a.yzx+19.19);
          return fract((a.x+a.y)*a.z);
        }
        float clouds(vec2 p){
          vec2 f=fract(p); f=f*f*(3.-2.*f);
          vec2 i=floor(p);
          return mix(mix(grain(i),grain(i+vec2(1.,0.)),f.x),
                     mix(grain(i+vec2(0.,1.)),grain(i+1.),f.x),f.y);
        }`)
      .replace("#include <color_fragment>",`#include <color_fragment>
        vec2 p=abs(localTile.xy);
        float r=max(p.x*1.1547,p.x*.57735+p.y);
        float seed=fract(sin(dot(floor(tileCenter*.1),vec2(27.3,67.7)))*4117.13);
        float wave=.5+.5*sin(tileCenter.x*.013+tileCenter.y*.017+seed*1.8);
        vec3 glaze=mix(vec3(.037,.014,.18),vec3(.215,.02,.41),wave);
        glaze=mix(glaze,vec3(.005,.22,.7),smoothstep(.78,.95,seed));
        glaze=mix(glaze,vec3(.44,.016,.28),1.-smoothstep(.05,.16,seed));
        glaze=mix(glaze,vec3(.93,.025,.026),danger);
        float top=smoothstep(.23,.294,localTile.z);
        if(floorY < -275.) {
            glaze=mix(vec3(.044,.013,.024),vec3(.335,.04,.012),wave);
            glaze=mix(glaze,vec3(1.,.045,.001),danger*.65);
        } else if(floorY < -90.) {
            glaze=mix(vec3(.007,.091,.33),vec3(.05,.73,.87),wave);
            glaze=mix(glaze,vec3(.93,.026,.08),danger);
        }
        float stripe=smoothstep(.92,.96,r)*(1.-smoothstep(.965,.982,r));
        vec2 v=localTile.xy+seed*40.;
        float cloud=clouds(v*3.)*.44+clouds(v*8.)*.29+clouds(v*19.)*.18+clouds(v*57.)*.09;
        float geode=abs(clouds(v*2.6+cloud*.44)-.51);
        float fissure=(1.-smoothstep(.0,.019,geode))*(.3+.7*danger);
        float facet=.47+.13*localTile.y+.52*cloud+.13*(1.-r)-fissure*.4;
        glaze*=.83+.28*cloud;
        if(floorY < -275.)glaze+=vec3(.73,.062,.003)*(stripe+smoothstep(.37,.45,geode));
        else if(floorY < -90.)glaze+=vec3(.11,.24,.3)*(stripe+.55*fissure);
        glaze+=vec3(.012,.004,.022)*smoothstep(.47,.61,cloud);
        diffuseColor.rgb=glaze*mix(.24,facet,top)+stripe*glaze*.65;`)
      .replace("#include <emissivemap_fragment>",`#include <emissivemap_fragment>
        totalEmissiveRadiance+=vec3(1.,.048,.002)*pow(1.-smoothstep(.01,.27,localTile.z),2.)*1.6;
        totalEmissiveRadiance+=glaze*(.06+.49*stripe)+danger*fissure*vec3(2.,.54,.012)+danger*vec3(.42,.013,.001);`);
  };
}
export function preparePrototype(scene:T.Group,config:ModelConfig,kind:"character"|"tile"|"environment"){
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.72,metalness:0,
    flatShading:kind!=="character"});
  const glow=config.glow?new T.MeshStandardMaterial({vertexColors:true,roughness:.56,metalness:0,flatShading:true,
    emissive:kind==="environment"?0x0cc8ff:0xff6911,emissiveIntensity:kind==="environment"?2.2:1.9}):undefined;
  if(kind==="tile") shadeStone(material,config.id);
  scene.traverse(node=>{
    if(!(node instanceof T.Mesh)) return;
    if(!node.geometry.hasAttribute("normal")) node.geometry.computeVertexNormals();
    const color=node.geometry.getAttribute("color");
    if(color && color.normalized){
      const linear=new Float32Array(color.count*3);
      const rgb=new T.Color();
      for(let i=0;i<color.count;i++){
        rgb.setRGB(color.getX(i),color.getY(i),color.getZ(i),T.SRGBColorSpace);
        rgb.toArray(linear,i*3);
      }
      node.geometry.setAttribute("color",new T.BufferAttribute(linear,3));
    }
    if(kind==="tile" && node.name==="part_000" && color){
      const source=node.geometry;
      node.geometry=bevelTile(source);
      source.dispose();
    }
    const useGlow=kind==="environment"?node.name==="part_002":node.name!=="part_000";
    node.material=useGlow&&glow?glow:material;
  });
}

export function makeLava() {
  return new T.ShaderMaterial({
    uniforms:{clock:{value:0}},
    vertexShader:`
      varying vec2 loc;
      void main(){loc=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
    `,
    fragmentShader:`
      uniform float clock; varying vec2 loc;
      float hash(vec2 p){
        vec3 v=fract(vec3(p.xyx)*.1031);
        v+=dot(v,v.yzx+33.33);
        return fract((v.x+v.y)*v.z);
      }
      float noise(vec2 p){
        vec2 i=floor(p),f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
          mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
      }
      void main(){
        float t=clock*.22;
        vec2 p=loc*.046;
        p+=vec2(noise(p*.71+t*.22),noise(p*.66-t*.33+3.7))*1.35;
        float heat=noise(p+vec2(t,-t*.32))*.7+noise(p*2.7-t*.4)*.3;
        vec3 magma=mix(vec3(.22,.002,.011),vec3(1.45,.046,.001),smoothstep(.16,.58,heat));
        magma+=vec3(.91,.42,.012)*smoothstep(.56,.81,heat);
        magma+=vec3(.54,.21,.002)*(1.-smoothstep(.0,.04,abs(heat-.55)));
        float crust=noise(2.2*p+heat*1.4);
        float channel=1.-smoothstep(0.,.052,abs(crust-.43));
        magma+=vec3(.81,.19,.003)*channel;
        magma=mix(magma,vec3(.085,.003,.017),smoothstep(.61,.81,crust-.29*heat));
        gl_FragColor=vec4(magma,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });
}




