import * as T from "three";

type Point=[number,number,number];
// Build all rock, crystal and lava features in one mesh. The vertices of each
// island share one phase so that the summit and all its details drift together.
export function driftingIslands(time:{value:number}){
  const pos:number[]=[],rgb:number[]=[],phase:number[]=[],flow:number[]=[];
  let seed=90,offset=0;
  const rand=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;};
  function tri(a:Point,b:Point,c:Point,color:T.Color,water=0){
    pos.push(...a,...b,...c);
    for(let j=0;j<3;j++){
      rgb.push(color.r,color.g,color.b);
      phase.push(offset);
      flow.push(water);
    }
  }
  function rock(x:number,y:number,z:number,w:number,h:number,crystal=0){
    const step=crystal?5:7;
    const start=rand()*6.28;
    const tilt=(rand()-.5)*(crystal?.95:.57);
    const slope=(rand()-.5)*.24;
    const layout=Array.from({length:step},(_,i)=>{
      const a=start+i*6.283185/step, k=w*(.82+.27*rand());
      return [Math.cos(a)*k,Math.sin(a)*k,rand()*.16];
    });
    const levels=crystal?[[1,.01],[.65,1],[0,.68]]:[[0,.82],[-.055,1],[-.35,.94],[-.74,.6],[-1,.06]];
    const rings=levels.map(([height,r],j)=>layout.map(([dx,dz,irregular]):Point=>
      [x+dx*r+tilt*h*height,y+h*height+dx*slope-(j>=2 && !crystal?irregular*h:0),z+dz*r]));
    for(let j=0;j<step;j++){
      const next=(j+1)%step;
      const light=.7+.3*Math.cos(start+j*6.28/step)+rand()*.12;
      tri([x,y+(crystal?h:0),z],rings[0][j],rings[0][next],new T.Color(crystal||0x7957a4).multiplyScalar(.74+.24*rand()));
      for(let k=1;k<rings.length;k++){
        const color=new T.Color(crystal||[0,0x614577,0x3c2a59,0x251943,0x211339][k]).multiplyScalar(light*(crystal?(k===1?1.65:.72):1));
        const a=rings[k-1][j],b=rings[k-1][next],c=rings[k][j],d=rings[k][next];
        tri(a,b,c,color);
        tri(c,b,d,color.clone().multiplyScalar(.87+.18*rand()));
      }
    }
  }
  function falls(x:number,y:number,z:number,r:number,h:number){
    const ring=(t:number)=>Array.from({length:8},(_,i):Point=>{
      const a=i*Math.PI*.25;
      const width=r*(1.-.92*t)*(.88+.15*Math.sin(t*11));
      return [x+Math.cos(a)*width,y-h*t,z+Math.sin(a)*width];
    });
    let prev=ring(0);
    for(let k=1;k<=13;k++){
      const next=ring(k/13);
      for(let i=0;i<8;i++){
        const j=(i+1)%8;
        const color=new T.Color(i%2?0xff7418:0xffb72a).multiplyScalar(2-k*.145);
        tri(prev[i],prev[j],next[i],color,1);
        tri(next[i],prev[j],next[j],color,1);
      }
      prev=next;
    }
  }
  for(let i=0;i<19;i++){
    const a=(i+rand()*.59)*Math.PI*2/19;
    const r=805+rand()*400;
    const x=Math.cos(a)*r,z=Math.sin(a)*r,y=rand()*202-131;
    const w=31+rand()**1.8*88;
    offset=rand()*6.28;
    rock(x,y,z,w,w*(1.4+rand()));
    for(let k=0;k<8;k++){
      const b=a+k*.7854;
      const px=x+Math.cos(b)*w*.8,pz=z+Math.sin(b)*w*.8;
      const h=y+w*(.53*rand()-.36);
      rock(px,h,pz,w*(.24+.32*rand()),w*(.63+.79*rand()));
      if(k===4 && i%3!==1){
        falls(px-.39*w*Math.cos(a),h+2,pz-.39*w*Math.sin(a),w*.087,w*2.85);
        if(i%2===0)falls(px-.31*w*Math.cos(a)+.19*w*Math.sin(a),h-1,pz-.31*w*Math.sin(a)-.19*w*Math.cos(a),w*.041,w*1.91);
      }
    }
    if(i%3===1){
      for(let j=-2;j<=2;j++){
        const height=w*(1.18-.29*Math.abs(j)+rand()*.57);
        const px=x-j*.31*w*Math.sin(a), pz=z+j*.31*w*Math.cos(a);
        rock(px,y+height,pz,w*.212,height+w*.45);
        rock(px,y+height,pz,w*.112,w*(j===0?.64:.37),0xff8446);
      }
    }else{
      for(let j=0;j<5;j++){
        const crystal=i%3===0?0xff8349:0x70c6ff;
        rock(x+(rand()-.5)*w,y-3,z+(rand()-.5)*w,w*.12,w*(.29+.79*rand()),crystal);
      }
    }
    // A discontinuous fringe along the lip, with hot fissures facing the arena.
    for(let j=0;j<15;j++){
      const t=a+2.05+j*.15;
      const rx=x+Math.cos(t)*w*1.07,rz=z+Math.sin(t)*w*1.07;
      rock(rx,y+(rand()-.83)*.58*w,rz,w*(.08+.1*rand()),w*(.45+.7*rand()));
    }
    for(let j=0;j<5;j++){
      offset=rand()*6.28;
      const size=w*(rand()*.17+.04);
      rock(x+(rand()-.5)*4*w,y+(rand()-.67)*3*w,z+(rand()-.5)*4*w,size,size*(1.3+rand()));
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute("position",new T.Float32BufferAttribute(pos,3));
  geometry.setAttribute("color",new T.Float32BufferAttribute(rgb,3));
  geometry.setAttribute("phase",new T.Float32BufferAttribute(phase,1));
  geometry.setAttribute("flow",new T.Float32BufferAttribute(flow,1));
  const material=new T.ShaderMaterial({
    side:T.DoubleSide,uniforms:{time},toneMapped:false,vertexColors:true,
    vertexShader:`attribute float phase,flow;
      uniform float time;
      varying vec3 tint;
      varying vec3 field;
      void main(){
        vec3 p=position;
        p.y+=sin(time*(.48+.14*cos(phase))+phase)*17.;
        p.xz+=vec2(sin(phase+time*.25),cos(2.*phase+time*.21))*39.;
        p.x+=flow*1.7*sin(p.y*.046+time*3.);
        vec4 v=modelViewMatrix*vec4(p,1.);
        tint=color;
        if(color.b>.69 || color.r>.77){
          tint*=1.32+.56*sin(2.*time+phase+position.y*.053);
        }
        field=vec3(position.y+phase*64.,flow,length(v.xyz));
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader:`uniform float time;
      varying vec3 tint;
      varying vec3 field;
      void main(){
        // Exclude foreground scenery when zoomed out beyond an island.
        if(field.z<285.)discard;
        vec3 c=tint;
        float stream=.78+.21*sin(field.x*.24+time*6.)+.13*sin(field.x*.062+time*4.);
        c+=field.y*vec3(.81,.16,.025)*stream;
        float haze=smoothstep(500.,2480.,field.z);
        vec3 aerial=mix(vec3(.08,.034,.24),vec3(.21,.115,.55),haze);
        c=mix(c,aerial,.038+.54*haze);
        c+=vec3(.41,.092,.052)*exp(-abs(field.x-172.)*.025)*.18;
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`
  });
  return new T.Mesh(geometry,material);
}

