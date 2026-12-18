import * as T from "three";

export function makeCup(){
  const group=new T.Group();
  const gold=new T.MeshStandardMaterial({color:0xffba12,metalness:.47,roughness:.24,emissive:0x8a3300,emissiveIntensity:.3});
  const rim=new T.MeshStandardMaterial({color:0xffeb76,metalness:.32,roughness:.2});
  const base=new T.MeshStandardMaterial({color:0x24134d,metalness:.25});
  const add=(g:T.BufferGeometry,material:T.Material,y:number)=>{
    const mesh=new T.Mesh(g,material);
    mesh.position.y=y;group.add(mesh);
    return mesh;
  };
  add(new T.CylinderGeometry(7,8,3,8),base,1.5);
  add(new T.CylinderGeometry(7,7,.9,8),rim,3.3);
  add(new T.CylinderGeometry(4,6,1.8,24),gold,4.6);
  add(new T.CylinderGeometry(1.2,2.8,9,24),gold,9);
  add(new T.SphereGeometry(2.6,20,14),rim,10);
  const outline=[[.01,12],[2.8,12.1],[5.6,14],[7.5,17],[8.7,21],[9.1,26],[9.2,28],[8.5,28],[8,23],[6,18],[2,15],[.01,15]];
  add(new T.LatheGeometry(outline.map(([x,y])=>new T.Vector2(x,y)),48),gold,0);
  add(new T.TorusGeometry(9.1,.68,10,48),rim,28).rotation.x=Math.PI/2;
  for(const s of [-1,1]){
    const path=new T.CatmullRomCurve3([[8,24],[13,25],[14,22],[11,17],[6,16]].map(([x,y])=>new T.Vector3(x*s,y,0)));
    add(new T.TubeGeometry(path,20,1.1,10),gold,0);
  }
  const star=new T.Shape();
  for(let i=0;i<10;i++){
    const a=i*Math.PI/5,r=i%2?2.2:4.2;
    const x=Math.sin(a)*r,y=Math.cos(a)*r;
    if(i) star.lineTo(x,y);else star.moveTo(x,y);
  }
  star.closePath();
  add(new T.ExtrudeGeometry(star,{depth:.35,bevelThickness:.2,bevelSize:.2}),rim,21.5).position.z=8.9;
  return group;
}

export function hallSky(){
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{clock:{value:0},aspect:{value:1},burst:{value:0}},
    vertexShader:`varying vec2 v;
    void main(){v=uv;gl_Position=vec4(position.xy,.999,1.);}`,
    fragmentShader:`varying vec2 v;uniform float clock,aspect,burst;
    float seed(vec2 a){vec3 p=fract(a.xyx*vec3(.1031,.103,.0973));p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
    float noise(vec2 p){
      vec2 i=floor(p),q=fract(p);q=q*q*(3.-2.*q);
      return mix(mix(seed(i),seed(i+vec2(1.,0.)),q.x),mix(seed(i+vec2(0.,1.)),seed(i+1.),q.x),q.y);
    }
    void main(){
      float t=clock;
      vec2 p=vec2((v.x-.5)*aspect/max(1.35,aspect),1.-v.y);
      if(aspect<.81)p=vec2((v.x-.5)*aspect/1.47,(p.y-.0297)/.89);
      float u=noise(p*vec2(6.,8.)+vec2(t*.17,0.));
      float a=abs(p.y-.23-.055*sin(11.*p.x+t*.84)-.095*u);
      vec3 blue=vec3(.28,.85,1.);
      vec3 col=blue*exp(-19.*a)*(.16+.38*u);
      float mist=noise(p*vec2(12.,19.)-vec2(.38*t,.1*t)+u);
      col+=vec3(.69,.39,.98)*exp(-21.*abs(p.y-.46-.09*u))*.48*mist;
      vec2 q=vec2(p.x/.167,(p.y-.708)/.026);
      float ring=abs(length(q)-1.);
      col+=blue*exp(-12.*ring)*(.46+.36*sin(atan(q.y,q.x)*4.+t*3.5)+burst);
      float flame=exp(-30.*length(vec2(abs(p.x)-.445,p.y-.62)));
      col+=vec3(1.,.36,.04)*flame*(.6+.23*sin(t*8.)+.19*sin(t*13.));
      for(int i=0;i<2;i++){
        vec2 field=p*vec2(22.,15.)+vec2(.86*sin(t*.51+float(i)*6.+p.y*7.),t*(.55+float(i)*.69));
        float id=seed(floor(field)+float(i)*73.);
        vec2 local=fract(field)-.5;
        float sparkle=exp(-38.*length(local))+.7*exp(-110.*min(abs(local.x),abs(local.y))-10.*length(local));
        col+=mix(blue,vec3(1.,.66,.23),step(.84,id))*step(.72,id)*sparkle*(.65+.6*sin(t*2.8+id*67.));
      }
      col+=vec3(.65,.43,.96)*burst*.46*exp(-6.*length(p-vec2(0.,.55)));
      float blend=max(max(col.r,col.g),col.b);
      gl_FragColor=vec4(col/max(.001,blend),min(.94,blend));
    }`
  });
  const sky=new T.Mesh(new T.PlaneGeometry(2,2),material);
  sky.frustumCulled=false;sky.renderOrder=-20;
  return sky;
}
