import * as T from "three";

export function effects(scene:T.Scene){
  const positions=new Float32Array(72*3);
  const dustGeometry=new T.BufferGeometry();
  dustGeometry.setAttribute("position",new T.BufferAttribute(positions,3).setUsage(T.DynamicDrawUsage));
  const embers=new T.Points(dustGeometry,new T.PointsMaterial({color:0xffb55a,size:2.8,transparent:true,
    opacity:.72,depthWrite:false,blending:T.AdditiveBlending}));
  embers.frustumCulled=false;
  const disc=new T.Mesh(new T.PlaneGeometry(1,1),new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{strength:{value:.4}},
    vertexShader:"varying vec2 p; void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader:"uniform float strength; varying vec2 p; void main(){gl_FragColor=vec4(.09,.025,.12,(1.-smoothstep(.04,1.,dot(p,p)))*strength);}"
  }));
  disc.rotation.x=-Math.PI/2;
  scene.add(embers,disc);
  return {update(t:number,count:number,actor:T.Object3D,burst:number){
    disc.position.set(actor.position.x,2.4,actor.position.z);
    disc.scale.set(43,46,1);
    disc.material.uniforms.strength.value=actor.position.y<0?.05:Math.max(.12,.48-actor.position.y*.006);
    for(let i=0;i<count;i++){
      positions.set([Math.sin(i*4.12)*186+Math.sin(t+i)*7,((i*34+t*(14+i%6))%142)-39,Math.cos(i*4.23)*146],i*3);
    }
    if(burst>0){
      for(let i=0;i<Math.min(10,72-count);i++){
        const spread=burst*(19+i*4);
        positions.set([-67+Math.cos(i*2.4)*spread,8+burst*(63-burst*67),43+Math.sin(i*2.4)*spread],(count+i)*3);
      }
    }
    dustGeometry.attributes.position.needsUpdate=true;
    dustGeometry.setDrawRange(0,burst>0?Math.min(count+10,72):count);
  }};
}
