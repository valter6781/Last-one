import * as T from "three";
export type Gate={kind:"bar"|"slide"|"spin",z:number,speed:number,span:number,height:number};

// One static draw for the start markings, checkpoints, direction arrows and finish.
export class Course {
  readonly root=new T.Group();
  private movers:T.Group[]=[];
  private readonly cube=new T.BoxGeometry();
  private readonly paint=new T.MeshStandardMaterial({roughness:.45,metalness:.15});
  private parts:{matrix:T.Matrix4,color:T.Color}[]=[];
  private block(x:number,y:number,z:number,w:number,h:number,d:number,color:number,yaw=0){
    const pose=new T.Object3D();
    pose.position.set(x,y,z);pose.scale.set(w,h,d);pose.rotation.y=yaw;pose.updateMatrix();
    this.parts.push({matrix:pose.matrix,color:new T.Color(color)});
  }
  private batch(parent:T.Group){
    const pieces=new T.InstancedMesh(this.cube,this.paint,this.parts.length);
    this.parts.forEach(({matrix,color},i)=>{pieces.setMatrixAt(i,matrix);pieces.setColorAt(i,color);});
    pieces.castShadow=true;pieces.receiveShadow=true;
    parent.add(pieces);this.parts=[];
  }
  private build(gates:Gate[],finish:number){
    const ink=0x141646,cream=0xfffcea,mint=0x28ffdf,gold=0xffb509;
    // The course repeats one 28-row section (1764 units) several times.
    const sections=Math.max(1,Math.round(-finish/1764));
    const each=(list:number[],step:number)=>Array.from({length:sections},(_,s)=>list.map(v=>v+s*step)).flat();
    for(const z of [-43,...each([-567,-1134,-1575],-1764),finish]){
      const end=z===finish;
      const col=end?gold:mint;
      this.block(0,2.1,z,432,1,6,col);
      if(end)for(let x=0;x<20;x++)for(let j=0;j<2;j++)
        this.block((x-9.5)*22,3,z+j*22,22,1,22,(x+j)%2?cream:ink);
      for(const side of [-1,1]){
        const x=side*219;
        const h=end?135:63;
        this.block(x,h/2,z,13,h,14,ink);
        this.block(x,h*.53,z+7.3,6,h*.83,2,col);
        this.block(x,h,z,17,9,17,col);
        this.block(x,h-12,z,15,5,16,cream);
        if(!end)this.block(x+side*20,h-15,z,33,19,4,col);
      }
      if(end){
        this.block(0,134,z,459,35,15,ink);
        for(const s of [-1,1])this.block(0,134+s*18,z,461,5,19,gold);
        for(let x=0;x<28;x++)for(let k=0;k<2;k++)
          if((x+k)%2)this.block((x-13.5)*16,126+k*16,z+8,16,16,2,cream);
      }
    }
    for(const row of each([1.35,5.7,9.5,14.55,18.4,21.65,26.6],28)){
      for(const s of [-1,1])for(const lane of [-1,0,1])for(const k of [0,1])
        this.block(lane*111+s*9,2.1,-row*63+k*12,24,1,5,k?0x63eaff:cream,-s*.6);
    }
    for(const row of each([7,16,23],28))for(const s of [-1,1])
      this.block(0,1,-63*row+s*39,315,1.7,4,gold);
    this.batch(this.root);
    for(const gate of gates){
      const group=new T.Group();
      group.position.z=gate.z;this.root.add(group);this.movers.push(group);
      const h=gate.height,w=gate.span,d=gate.kind==="slide"?30:15;
      this.block(0,h/2,0,w*2,h,d,0xea124f);
      this.block(0,h*.5,0,w*2+1,h*.61,d+1,0x941047);
      this.block(0,h,0,w*2,3,d+2,0xffb830);
      for(let x=-w+13;x<w-8;x+=28)this.block(x,h*.5,0,10,h*.68,d+3,0xffed9c);
      for(const s of [-1,1]){
        this.block(s*w,h/2,0,10,h+4,d+6,ink);
        this.block(s*w,h-3,0,11,4,d+7,cream);
      }
      if(gate.kind==="spin"){
        this.block(0,h*.55,0,31,h*1.1,31,ink,Math.PI/4);
        this.block(0,h*1.12,0,25,3,25,gold,Math.PI/4);
      }
      this.batch(group);
    }
  }
  update(gates:Gate[],finish:number,tick:number){
    if(!this.movers.length)this.build(gates,finish);
    gates.forEach((g,i)=>{
      const a=tick*g.speed;
      if(g.kind==="spin")this.movers[i].rotation.y=-a;
      if(g.kind==="slide")this.movers[i].position.x=145*Math.sin(a);
    });
  }
}
