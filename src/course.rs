use super::{Fighter, Match, unit};
use std::sync::OnceLock;
use std::cell::Cell;

// The obstacle course: bright platforms over the lava, built from modules (see `build`).
pub const RACE_TICKS:u32=9000;
pub fn finish()->f32{ layout().finish }

#[derive(serde::Serialize)]
#[derive(Clone)]
pub struct Gate {
    pub kind:&'static str,
    // Centre across the track (most traps sit in the middle).
    pub x:f32,
    pub z:f32,
    pub speed:f32,
    pub span:f32,
    pub height:f32,
    // Starting angle and spin-up for laser beams (0 on the race course).
    #[serde(default)]
    pub phase:f32,
    #[serde(default)]
    pub accel:f32,
}
impl Gate{
    pub fn angle(&self,tick:u32)->f32{ let t=tick as f32; self.phase+self.speed*t+self.accel*t*t }
}

/// Laser carousel: two beams cross the arena and spin up over time. Jump them.
pub fn lasers()->Vec<Gate>{
    vec![
        Gate{kind:"spin",x:0.,z:0.,speed:0.022,span:560.,height:22.,phase:0.,accel:0.0000025},
        Gate{kind:"spin",x:0.,z:0.,speed:0.022,span:560.,height:22.,phase:std::f32::consts::FRAC_PI_2,accel:0.0000025},
    ]
}
/// Moving walls: one wall at a time sweeps across the arena with a gap to slip through.
/// Every third wall is low and has no gap: jump it.
pub fn walls()->Vec<Gate>{ vec![Gate{kind:"wall",x:0.,z:0.,speed:WALL_PERIOD as f32,span:620.,height:70.,phase:0.,accel:0.}] }
pub const WALL_PERIOD:u32=210;
pub struct WallState{pub z:f32,pub dir:f32,pub gap_x:f32,pub gap:f32,pub height:f32}
/// The same formula runs on the phone, so both sides agree where the wall and its gap are.
pub fn wall_state(tick:u32,span:f32)->WallState{
    let pass=tick/WALL_PERIOD;
    let t=(tick%WALL_PERIOD) as f32/WALL_PERIOD as f32;
    let dir=if pass%2==0{1.}else{-1.};
    let z=dir*(-span+2.*span*t);
    let low=pass%3==2;
    let gap=if low{0.}else{(170.-pass as f32*8.).max(100.)};
    let gap_x=((pass as f32)*2.39).sin()*300.;
    WallState{z,dir,gap_x,gap,height:if low{24.}else{70.}}
}
pub const HAMMER_ARM:f32=200.;
const HAMMER_PIVOT:f32=232.;
#[allow(dead_code)]
pub const PUNCH_PERIOD:f32=96.;
pub const BUMPER_R:f32=30.;
pub const BLINK_UP:f32=0.66;
pub const SLIDE_REACH:f32=145.;
/// Ticks you fall (and can still jump to save yourself) after leaving the floor.
pub const FALL_TICKS:u8=14;
const BUMPER_X:[f32;3]=[-150.,0.,150.];
impl Gate{
    /// Blinking tile: up for most of its cycle, flashing near the end, then gone for a moment.
    pub fn blink_phase(&self,tick:u32)->f32{ ((tick as f32+self.accel)%self.speed)/self.speed }
    pub fn solid(&self,tick:u32)->bool{ self.blink_phase(tick)<BLINK_UP }
    /// Sliding wall: centre across the track.
    pub fn slide_x(&self,tick:u32)->f32{ self.x+SLIDE_REACH*self.angle(tick).sin() }
    /// Hammer head position across the track and above the floor (same on the phone).
    pub fn hammer(&self,tick:u32)->(f32,f32,f32){
        let w=self.speed*tick as f32+self.phase;
        let a=self.height*w.sin();
        (self.x+self.span*a.sin(), HAMMER_PIVOT-self.span*a.cos(), self.height*w.cos()*self.speed)
    }
    /// How far each wall piston sticks out (0..1). Left and right take turns.
    pub fn punch(&self,tick:u32,side:f32)->f32{
        let off=if side<0.{0.}else{self.speed/2.};
        let u=((tick as f32+self.phase*10.+off)%self.speed)/self.speed;
        if u<0.1{u/0.1}else if u<0.28{1.}else if u<0.55{1.-(u-0.28)/0.27}else{0.}
    }
    pub fn bumpers(&self,tick:u32)->[f32;3]{
        let w=self.speed*tick as f32+self.phase;
        [0,1,2].map(|i|self.x+BUMPER_X[i]+self.span*(w+i as f32*2.1).sin())
    }
    /// Standing puncher: its glove shoots out along `phase` (an angle), timed by `accel` ticks.
    pub fn pin(&self,tick:u32)->(f32,[f32;2]){
        let u=((tick as f32+self.accel)%self.speed)/self.speed;
        let e=if u<0.1{u/0.1}else if u<0.3{1.}else if u<0.55{1.-(u-0.3)/0.25}else{0.};
        (e,[self.phase.cos(),self.phase.sin()])
    }
    /// Rolling ball that sways across its lane.
    pub fn ball(&self,tick:u32)->f32{ self.x+self.span*(self.speed*tick as f32+self.phase).sin() }
    /// Knock-back for a fighter that touches this obstacle, or None.
    pub fn shove(&self,f:&Fighter,tick:u32)->Option<[f32;2]>{
        let dz=f.y-self.z;
        match self.kind{
            "hammer"=>{
                let (hx,hy,v)=self.hammer(tick);
                if dz.abs()<30. && (f.x-hx).abs()<44. && hy-f.lift<70.{
                    let dir=if v.abs()>0.001{v.signum()}else{(f.x-hx).signum()};
                    return Some([dir*24.,5.]);
                }
                None
            }
            "punch"=>{
                for side in [-1.,1.]{
                    let e=self.punch(tick,side);
                    let face=side*(255.-self.span*e);
                    if e>0.15 && dz.abs()<30. && side*f.x>side*face-22. && f.lift<self.height{
                        return Some([-side*(16.+10.*e),3.]);
                    }
                }
                None
            }
            "pin"=>{
                let (e,d)=self.pin(tick);
                let (ox,oz)=(f.x-self.x,dz);
                let along=ox*d[0]+oz*d[1];
                let across=(ox*d[1]-oz*d[0]).abs();
                if e>0.2 && f.lift<60. && across<34. && along>14. && along<30.+self.span*e+22.{
                    return Some([d[0]*(18.+8.*e),d[1]*(18.+8.*e)]);
                }
                None
            }
            "ball"=>{
                let (ox,oz)=(f.x-self.ball(tick),dz);
                let r=ox.hypot(oz);
                if r<self.height+18. && f.lift<self.height*1.6{
                    let n=if r>0.1{[ox/r,oz/r]}else{[0.,1.]};
                    return Some([n[0]*16.,n[1]*16.]);
                }
                None
            }
            "bumper"=>{
                for bx in self.bumpers(tick){
                    let (ox,oz)=(f.x-bx,dz);
                    let d=ox.hypot(oz);
                    if d<self.height+20. && f.lift<40.{
                        let n=if d>0.1{[ox/d,oz/d]}else{[0.,1.]};
                        return Some([n[0]*17.,n[1]*17.]);
                    }
                }
                None
            }
            "spin" if self.hits(f,tick)=>{
                // Thrown along the beam's motion: the farther out, the harder.
                let a=self.angle(tick);
                let (x,z)=(f.x-self.x,dz);
                let along=x*a.cos()+z*a.sin();
                let s=(self.speed*along*1.1).clamp(-10.,10.);
                let t=[-a.sin(),a.cos()];
                let push=if s.abs()<7.{if s<0.{-7.}else{7.}}else{s};
                Some([t[0]*push,t[1]*push+4.])
            }
            "slide" if self.hits(f,tick)=>{
                // Shoved sideways with the wall and back down the track.
                let v=SLIDE_REACH*self.speed*(self.angle(tick)).cos();
                let side=if v.abs()>0.3{v.signum()}else{(f.x-self.slide_x(tick)).signum()};
                Some([side*(8.+v.abs()*2.).min(14.),12.])
            }
            "belt"|"blink"=>None,
            _ if self.hits(f,tick)=>Some([0.,15.]),
            _=>None,
        }
    }
}
impl Gate{
    pub fn hits(&self,f:&Fighter,tick:u32)->bool{
        if self.kind=="wall"{
            let w=wall_state(tick,self.span);
            if f.lift>w.height{return false;}
            let in_gap=w.gap>0. && (f.x-w.gap_x).abs()<w.gap/2.-10.;
            return (f.y-w.z).abs()<20. && !in_gap;
        }
        if f.lift>self.height{return false;}
        let a=self.angle(tick);
        let (x,z)=(f.x-self.x,f.y-self.z);
        let (along,across)=match self.kind{
            "spin"=>(x*a.cos()+z*a.sin(),z*a.cos()-x*a.sin()),
            "slide"=>(f.x-self.slide_x(tick),z),
            _=>(x,z)
        };
        along.abs()<=self.span+12. && across.abs()<=if self.kind=="slide"{27.}else{20.}
    }
}

/// A floor piece: a convex polygon or a disc. Discs and paint strips sit just above the floor.
#[derive(serde::Serialize,Clone)]
pub struct Piece{ pub kind:&'static str, pub pts:Vec<[f32;2]>, pub x:f32, pub y:f32, pub r:f32, pub color:&'static str, pub top:f32 }
/// A rail or wall you cannot walk through.
#[derive(serde::Serialize,Clone)]
pub struct Block{ pub x:f32, pub y:f32, pub w:f32, pub d:f32, pub h:f32 }
#[derive(serde::Serialize)]
pub struct Layout{
    pub pieces:Vec<Piece>, pub walls:Vec<Block>,
    #[serde(skip)] pub gates:Vec<Gate>,
    // Route for bots: (x, y, half width), from start to finish.
    #[serde(skip)] path:Vec<[f32;3]>,
    #[serde(skip)] checkpoints:Vec<f32>,
    pub finish:f32,
    pub arch:f32,
}
/// Race tracks. Each room runs one; a match sets it with `use_track` before it simulates
/// (a whole tick runs on one thread without yielding, so a thread-local is enough).
pub const TRACKS:usize=5;
thread_local!{ static TRACK:Cell<usize>=const{Cell::new(0)}; }
pub fn use_track(t:usize){ TRACK.with(|c|c.set(t.min(TRACKS-1))); }
pub fn layout()->&'static Layout{
    static L:OnceLock<Vec<Layout>>=OnceLock::new();
    &L.get_or_init(||vec![build(),belts(),blinks(),pushers(),chaos()])[TRACK.with(|c|c.get())]
}

const BLUE:&str="#2ec4ff";const YELLOW:&str="#ffc928";const ORANGE:&str="#ff9a2a";const CARPET:&str="#f2c12e";
struct B{ l:Layout }
impl B{
    fn poly(&mut self,pts:Vec<[f32;2]>,color:&'static str,top:f32){ self.l.pieces.push(Piece{kind:"poly",pts,x:0.,y:0.,r:0.,color,top}); }
    fn rect(&mut self,x:f32,y:f32,w:f32,d:f32,color:&'static str){ self.rect_at(x,y,w,d,color,0.); }
    fn rect_at(&mut self,x:f32,y:f32,w:f32,d:f32,color:&'static str,top:f32){
        let (a,b)=(w/2.,d/2.);
        self.poly(vec![[x-a,y+b],[x+a,y+b],[x+a,y-b],[x-a,y-b]],color,top);
    }
    fn trap(&mut self,y_back:f32,back:f32,y_front:f32,front:f32){
        self.poly(vec![[-back,y_back],[back,y_back],[front,y_front],[-front,y_front]],BLUE,0.);
    }
    fn disc(&mut self,x:f32,y:f32,r:f32){ self.l.pieces.push(Piece{kind:"disc",pts:vec![],x,y,r,color:YELLOW,top:1.5}); }
    fn wall(&mut self,x:f32,y:f32,w:f32,d:f32){ self.l.walls.push(Block{x,y,w,d,h:30.}); }
    fn gate(&mut self,kind:&'static str,x:f32,z:f32,speed:f32,span:f32,height:f32,phase:f32,accel:f32){
        self.l.gates.push(Gate{kind,x,z,speed,span,height,phase,accel});
    }
    fn spinner(&mut self,x:f32,z:f32,speed:f32,span:f32,cross:bool){
        self.gate("spin",x,z,speed,span,26.,0.,0.);
        if cross{ self.gate("spin",x,z,speed,span,26.,std::f32::consts::FRAC_PI_2,0.); }
    }
    fn path(&mut self,x:f32,y:f32,half:f32){ self.l.path.push([x,y,half]); }
    fn stone(&mut self,x:f32,y:f32,w:f32,d:f32,blue:bool){ self.rect(x,y,w,d,if blue{BLUE}else{YELLOW}); }
    // Neck: a short walled corridor between two rooms.
    fn neck(&mut self,y_top:f32,len:f32,half:f32){
        self.rect(0.,y_top-len/2.,half*2.,len,BLUE);
        for s in [-1.,1.]{ self.wall(s*(half+6.),y_top-len/2.,12.,len); }
    }
    // A walled room with openings of `door` half width at both ends.
    fn room(&mut self,y_top:f32,len:f32,half:f32,door:f32){
        self.rect(0.,y_top-len/2.,half*2.,len,BLUE);
        for s in [-1.,1.]{
            self.wall(s*(half+6.),y_top-len/2.,12.,len);
            for y in [y_top,y_top-len]{ self.wall(s*(door+half)/2.+s*6.,y,half-door,12.); }
        }
    }
}

/// The whole course, from the start pad (y>0) to the finish (most negative y).
fn build()->Layout{
    let mut b=B{l:Layout{pieces:vec![],walls:vec![],gates:vec![],path:vec![],checkpoints:vec![],finish:0.,arch:0.}};
    // 1. Start pad.
    b.trap(130.,300.,-180.,200.);
    b.wall(0.,136.,600.,12.);
    b.path(0.,130.,140.);b.path(0.,-170.,110.);
    b.l.checkpoints.push(40.);
    // 2. Stepping stones with little spinners on the blue ones (gaps of ~35-40: always a jump).
    b.stone(0.,-265.,120.,95.,false);
    for s in [-1.,1.]{ b.stone(s*190.,-265.,90.,90.,true); b.spinner(s*190.,-265.,0.06*s,40.,false); }
    for s in [-1.,1.]{ b.stone(s*75.,-390.,100.,85.,false); }
    b.stone(0.,-515.,120.,110.,true); b.spinner(0.,-515.,-0.05,50.,false);
    for s in [-1.,1.]{ b.stone(s*175.,-515.,100.,85.,false); b.stone(s*80.,-640.,100.,85.,false); }
    b.path(0.,-265.,30.);b.path(-75.,-390.,15.);b.path(-175.,-515.,15.);b.path(-80.,-640.,15.);
    // 3. Platform with a big striped spinner.
    b.trap(-725.,170.,-1065.,260.);
    // Sweeps the whole platform: jump it, there is no way round.
    b.spinner(0.,-895.,0.03,255.,false);
    b.path(0.,-735.,120.);b.path(0.,-1050.,200.);
    b.l.checkpoints.push(-760.);
    // 4. More stones.
    for s in [-1.,1.]{ b.stone(s*120.,-1145.,100.,85.,false); b.stone(s*150.,-1385.,100.,100.,true); b.spinner(s*150.,-1385.,0.06*s,46.,false); }
    b.stone(0.,-1145.,110.,100.,true); b.spinner(0.,-1145.,0.07,45.,false);
    b.stone(0.,-1265.,150.,80.,false);
    b.stone(0.,-1385.,100.,85.,false);
    b.path(120.,-1145.,15.);b.path(0.,-1265.,40.);b.path(0.,-1385.,15.);
    // A checkpoint on the middle stone, so a slip here doesn't cost the big spinner again.
    b.l.checkpoints.push(-1265.);
    // 5. Hall of spinning discs.
    b.neck(-1465.,185.,130.);
    b.room(-1650.,800.,350.,130.);
    b.neck(-2450.,150.,130.);
    // Together the bars cover the full width of the hall at every disc.
    b.disc(-160.,-1850.,165.); b.spinner(-160.,-1850.,0.04,190.,false);
    b.disc(170.,-1880.,165.); b.spinner(170.,-1880.,-0.035,180.,true);
    b.disc(0.,-2200.,230.); b.spinner(0.,-2200.,0.028,345.,false);
    b.path(0.,-1480.,50.);b.path(0.,-1700.,60.);b.path(0.,-2000.,160.);b.path(0.,-2400.,80.);b.path(0.,-2590.,50.);
    b.l.checkpoints.push(-1500.);
    // 6. Puncher room: an orange path through the middle, punchers on both sides, balls rolling around.
    b.neck(-2600.,100.,130.);
    b.room(-2700.,700.,380.,130.);
    b.neck(-3400.,100.,130.);
    for i in 0..10 {
        let y=-2735.-i as f32*70.;
        b.rect_at(0.,y,68.,66.,ORANGE,1.5);
        b.rect_at(if i%2==0{-70.}else{70.},y,68.,66.,ORANGE,1.5);
    }
    for (k,y) in [-2800.,-2920.,-3040.,-3160.,-3280.].into_iter().enumerate(){
        let s=if k%2==0{1.}else{-1.};
        b.gate("pin",s*125.,y,84.,150.,1.,if s>0.{std::f32::consts::PI}else{0.},k as f32*21.);
    }
    // Punchers on the side walls sweep the side lanes, so going round the middle is no escape.
    for (k,y) in [-2800.,-2920.,-3040.,-3160.,-3280.].into_iter().enumerate(){
        for s in [-1.,1.]{ b.gate("pin",s*360.,y+if s>0.{25.}else{-25.},80.,215.,1.,if s>0.{std::f32::consts::PI}else{0.},(k as f32*17.+if s>0.{40.}else{0.})%80.); }
    }
    for (k,y) in [-2850.,-2990.,-3120.,-3260.].into_iter().enumerate(){
        let s=if k%2==0{1.}else{-1.};
        b.gate("ball",s*270.,y,0.045,85.,20.,k as f32,0.);
    }
    b.path(0.,-2610.,40.);b.path(0.,-3050.,40.);b.path(0.,-3490.,40.);
    b.l.checkpoints.push(-2620.);
    // 7. Hammer bridge.
    b.rect(0.,-3910.,300.,700.,BLUE);
    for (k,z) in [-3700.,-3880.,-4060.].into_iter().enumerate(){ b.gate("hammer",0.,z,0.045+k as f32*0.006,HAMMER_ARM,1.05,k as f32*1.9,0.); }
    b.path(0.,-3570.,60.);b.path(0.,-4250.,60.);
    b.l.checkpoints.push(-3590.);
    // 8. Bumper lane between rails.
    b.rect(0.,-4570.,520.,500.,BLUE);
    for s in [-1.,1.]{ b.wall(s*266.,-4570.,12.,500.); }
    b.gate("bumper",0.,-4450.,0.03,70.,BUMPER_R,0.,0.);
    b.gate("bumper",0.,-4660.,0.036,70.,BUMPER_R,2.,0.);
    b.path(0.,-4330.,110.);b.path(0.,-4810.,110.);
    b.l.checkpoints.push(-4345.);
    // 9. Last stones.
    b.stone(0.,-4905.,140.,100.,true); b.spinner(0.,-4905.,0.06,60.,false);
    for s in [-1.,1.]{ b.stone(s*110.,-5030.,100.,85.,false); }
    b.stone(0.,-5155.,140.,100.,true); b.spinner(0.,-5155.,-0.07,60.,false);
    b.path(0.,-4905.,30.);b.path(-110.,-5030.,15.);b.path(0.,-5155.,30.);
    // 10. Finish: a yellow carpet between rails, under the arch.
    b.trap(-5245.,200.,-5720.,300.);
    b.rect_at(0.,-5480.,300.,300.,CARPET,1.5);
    for s in [-1.,1.]{ b.wall(s*156.,-5470.,10.,250.); }
    b.path(0.,-5255.,70.);b.path(0.,-5700.,70.);
    b.l.checkpoints.push(-5270.);
    b.l.arch=-5420.;
    b.l.finish=-5420.;
    b.l
}
fn inside(p:&Piece,x:f32,y:f32,m:f32)->bool{
    if p.kind=="disc"{ return (x-p.x).hypot(y-p.y)<=p.r+m; }
    let n=p.pts.len();
    (0..n).all(|i|{
        let a=p.pts[i];let c=p.pts[(i+1)%n];
        let (ex,ey)=(c[0]-a[0],c[1]-a[1]);
        let len=ex.hypot(ey).max(0.001);
        // Clockwise outline (as built): inside is on the right of each edge.
        (ex*(y-a[1])-ey*(x-a[0]))/len<=m
    })
}
pub fn ground(x:f32,y:f32)->bool{ layout().pieces.iter().any(|p|inside(p,x,y,9.)) }
/// Floor under you right now: the fixed pieces plus blinking tiles that are currently up.
pub fn ground_at(x:f32,y:f32,tick:u32,gates:&[Gate])->bool{
    ground(x,y) || gates.iter().any(|g|g.kind=="blink" && g.solid(tick) && (x-g.x).abs()<=g.span+9. && (y-g.z).abs()<=g.span+9.)
}
fn path_at(y:f32)->[f32;3]{
    let p=&layout().path;
    if y>=p[0][1]{return p[0];}
    for w in p.windows(2){
        if y<=w[0][1] && y>=w[1][1]{
            let t=(w[0][1]-y)/(w[0][1]-w[1][1]).max(0.001);
            return [0,1,2].map(|i|w[0][i]+(w[1][i]-w[0][i])*t);
        }
    }
    *p.last().unwrap()
}
pub fn gates()->Vec<Gate>{ layout().gates.clone() }
pub fn start(f:&mut Fighter){
    f.x=[0.,-74.,74.,-148.,148.][f.slot%5];
    f.y=90.-(f.slot/5) as f32*45.;
    f.elevation=0.;
}
fn restore(f:&mut Fighter) {
    let cps=&layout().checkpoints;
    let y=cps[(f.checkpoint.max(0) as usize).min(cps.len()-1)];
    let p=path_at(y);
    f.x=p[0]+((f.slot%5) as f32-2.)*(p[2]*0.4).min(30.);
    f.y=y+((f.slot/5) as f32)*-14.;
    f.velocity=[0.;2];f.run=[0.;2];f.hit_flash=14;f.grace=3;
    // Two seconds of protection after a respawn, so a trap can't throw you straight back.
    f.shield=60;
}
/// Rails and walls are solid; standing punchers too.
fn collide(f:&mut Fighter,gates:&[Gate]){
    const R:f32=16.;
    for w in &layout().walls{
        let (hx,hy)=(w.w/2.+R,w.d/2.+R);
        let (dx,dy)=(f.x-w.x,f.y-w.y);
        if dx.abs()<hx && dy.abs()<hy{
            let (px,py)=(hx-dx.abs(),hy-dy.abs());
            if px<py { f.x+=px*dx.signum(); f.velocity[0]=0.; f.run[0]=0.; }
            else { f.y+=py*dy.signum(); f.velocity[1]=0.; f.run[1]=0.; }
        }
    }
    for g in gates.iter().filter(|g|g.kind=="pin"){
        let (dx,dy)=(f.x-g.x,f.y-g.z);
        let d=dx.hypot(dy);
        if d<R+20. && d>0.01 { let k=(R+20.-d)/d; f.x+=dx*k; f.y+=dy*k; }
    }
}
pub fn steer(f:&Fighter, tick:u32, gates:&[Gate])->([f32;2],bool,bool){
    let look=path_at(f.y-70.);
    let lane=((f.slot%5) as f32-2.)/2.;
    let mut target=look[0]+lane*look[2]*0.55;
    let mut jump=false;
    let mut wait=false;
    for g in gates{
        let d=f.y-g.z;
        if g.kind=="spin" && d.abs()<g.span+40. {
            // Jump just before the beam sweeps over you.
            let (x,z)=(f.x-g.x,d);
            let psi=z.atan2(x);
            let a=g.angle(tick);
            let gap=if g.speed>0.{(psi-a).rem_euclid(std::f32::consts::PI)}else{(a-psi).rem_euclid(std::f32::consts::PI)};
            let soon=gap/g.speed.abs();
            if x.hypot(z)<g.span+30. && soon>2. && soon<6.5 {jump=true;}
            // Keep away from the hub of big spinners, where the beam is hard to time.
            if g.span>100. && x.hypot(z)<g.span+20. && x.abs()<80. {
                target=g.x+if f.slot%2==0{-85.}else{85.};
            }
        }
        // Run under the hammer only once it has swung away from your lane.
        if d>20. && d<120. && g.kind=="hammer"{
            let ahead=tick+((d-10.)/4.) as u32;
            let (hx,hy,_)=g.hammer(ahead);
            if (hx-f.x).abs()<90. && hy<110. { wait=true; }
        }
        // Wait for a puncher whose glove is about to cross your way.
        if g.kind=="pin" && d>0. && d<90. {
            let (e,dir)=g.pin(tick+6);
            let (ox,oz)=(f.x-g.x,f.y-50.-g.z);
            let along=ox*dir[0]+oz*dir[1];
            let across=(ox*dir[1]-oz*dir[0]).abs();
            if e>0.1 && across<60. && along>0. && along<g.span+60. { wait=true; }
        }
        // Slip between the bumpers.
        if d>-30. && d<220. && g.kind=="bumper"{
            let b=g.bumpers(tick+(d/4.).max(0.) as u32);
            let gaps=[(b[0]+b[1])/2.,(b[1]+b[2])/2.];
            target=if (gaps[0]-f.x).abs()<(gaps[1]-f.x).abs(){gaps[0]}else{gaps[1]};
        }
    }
    // Blinking tiles: wait at the edge while the tile just ahead is gone or about to go
    // (but never wait on a tile that is itself about to drop).
    let on_blink=|x:f32,y:f32,t:u32| gates.iter().filter(|g|g.kind=="blink").find(|g|(x-g.x).abs()<=g.span+4. && (y-g.z).abs()<=g.span+4.).map(|g|g.solid(t));
    let here=on_blink(f.x,f.y,tick+12);
    if here!=Some(false) && !ground(f.x,f.y-55.) {
        let land=path_at(f.y-95.);
        let gap=on_blink(f.x,f.y-55.,tick).is_none();
        if on_blink(f.x,f.y-55.,tick+22)==Some(false) { wait=true; }
        // Across a real gap, only jump onto a tile that will still be up when you land.
        if gap && (on_blink(land[0],f.y-95.,tick+30)==Some(false) || on_blink(land[0],f.y-95.,tick+55)==Some(false)) { wait=true; }
    }
    let ground=|x:f32,y:f32| ground_at(x,y,tick,gates);
    // Jump across gaps: the floor ends just ahead and there is somewhere to land.
    let land=path_at(f.y-105.);
    let mut direction=unit((target-f.x)*0.03,if wait{0.}else{-1.});
    // Look where you are actually heading (also sideways): if the floor ends there, line up and jump.
    let ahead=[f.x+direction[0]*30.,f.y+direction[1]*30.];
    if f.air==0 && ground(f.x,f.y) && !ground(ahead[0],ahead[1]) {
        let landing=ground(f.x+direction[0]*105.,f.y+direction[1]*105.) || ground(land[0],f.y-105.);
        if landing { jump=true; wait=false; }
        else {
            // Nothing to land on that way: head straight for the next stone instead.
            target=land[0];
            direction=unit((target-f.x)*0.03,-1.);
            if !ground(f.x+direction[0]*30.,f.y+direction[1]*30.) { jump=true; }
        }
    }
    for v in &mut direction {*v*=if wait{0.5}else{0.61+0.042*(f.slot%6) as f32};}
    (direction,false,jump && f.air==0)
}
impl Match{
    pub fn race(capacity:usize)->Self{ Self::race_on(capacity,0) }
    pub fn race_on(capacity:usize,track:usize)->Self{
        use_track(track);
        let mut game=Self::new(capacity);
        game.track=track as u8;
        game.race=true;
        game.mode=1;
        game.gates=gates();
        game.tiles=vec![];
        game.wear.clear();
        game.fighters.iter_mut().for_each(start);
        game
    }
    pub fn race_step(&mut self){
        let mut place=self.fighters.iter().filter(|p|p.place>0).count();
        let l=layout();
        for f in self.fighters.iter_mut().filter(|p|p.alive && p.place==0){
            if f.shield==0 && f.hit_flash==0 {
                if let Some((kind,v))=self.gates.iter().find_map(|g|g.shove(f,self.tick).map(|v|(g.kind,v))){
                    // Bars and sliders knock you back a step; the other traps send you flying.
                    f.hit_flash=15;f.velocity=v;f.run=[0.,0.];
                    if kind=="bar"||kind=="slide"{f.y+=19.;}
                }
            }
            collide(f,&self.gates);
            if f.air==0 {
                if ground_at(f.x,f.y,self.tick,&self.gates){
                    // A few ticks of "coyote time" after the edge, so a late jump still counts.
                    f.grace=if f.bot{3}else{6};
                    f.rescue=!f.bot; f.elevation=0.;
                    for (i,&c) in l.checkpoints.iter().enumerate(){ if f.y<=c {f.checkpoint=f.checkpoint.max(i as i32);} }
                    // Conveyor belts carry whoever stands on them.
                    for g in self.gates.iter().filter(|g|g.kind=="belt"){
                        if (f.x-g.x).abs()<=g.span && (f.y-g.z).abs()<=g.height { f.x+=g.accel; f.y+=g.speed; }
                    }
                }else if f.grace>0{
                    f.grace-=1;
                    // Falling: you sink towards the lava; jump now and you are saved.
                    if f.elevation<0. || f.grace<FALL_TICKS { f.elevation-=3.+(FALL_TICKS-f.grace.min(FALL_TICKS)) as f32*0.9; }
                }else if f.rescue{
                    f.rescue=false; f.grace=FALL_TICKS;
                }else{ f.elevation=0.; restore(f); }
            } else if f.elevation<0. {
                // A rescue jump lifts you back up to floor level.
                f.elevation=(f.elevation+7.).min(0.);
            }
            // The whole finish platform counts, not only the carpet between the rails.
            if f.y<=l.finish && f.x.abs()<=260.{
                place+=1;f.place=place;f.air=0;f.lift=0.;f.flip=false;f.pulse=0;f.dash_flash=0;
                if self.winner.is_none(){self.winner=Some(f.id);self.finish_at=(self.tick+750).min(self.finish_at);}
            }
            if f.y<l.finish-400. || f.y>320. {restore(f);}
        }
        if self.tick>=self.finish_at || self.fighters.iter().all(|p|!p.alive || p.place>0){
            self.over=true;self.reset_in=60;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn human(g:&mut Match)->&mut Fighter{ let f=&mut g.fighters[0];f.bot=false;f }
    #[test]
    fn course_is_connected_and_checkpoints_are_on_the_floor(){
        let l=layout();
        for &c in &l.checkpoints{ let p=path_at(c); assert!(ground(p[0],c),"checkpoint {c}"); }
        // Every gap along the bot route is short enough to jump (< 90 units).
        let mut y=120.;let mut gap=0.;
        while y>l.finish-200.{ let p=path_at(y); if ground(p[0],y){gap=0.;}else{gap+=5.;assert!(gap<90.,"gap at {y}");} y-=5.; }
        assert!(l.walls.len()>10 && l.gates.len()>20);
    }
    #[test]
    fn walls_block_and_falling_returns_to_checkpoint(){
        let mut g=Match::race(4);g.starts_in=0;
        let f=human(&mut g);f.x=345.;f.y=-1900.;f.input.x=1.;
        for _ in 0..10{g.step();}
        assert!(g.fighters[0].x<=335.,"rail holds you in: {}",g.fighters[0].x);
        assert_eq!(g.fighters[0].checkpoint,3);
        let f=&mut g.fighters[0];f.x=0.;f.y=-1440.;f.input.x=0.;f.hit_flash=0;f.air=0;
        for _ in 0..(8+FALL_TICKS as u32){g.step();}
        assert!((g.fighters[0].y-(-1500.)).abs()<20.,"back at the hall: {}",g.fighters[0].y);
    }
    #[test]
    fn finish_line_places_runners(){
        let mut g=Match::race(4);g.starts_in=0;
        let fin=finish();
        human(&mut g).y=fin+5.;g.fighters[0].x=0.;g.fighters[0].input.y=-1.;
        for _ in 0..6{g.step();}
        assert_eq!(g.winner,Some(g.fighters[0].id));assert_eq!(g.fighters[0].place,1);
        assert!(!g.over);
    }
    #[test]
    fn finishing_beside_the_carpet_counts(){
        let mut g=Match::race(4);g.starts_in=0;
        let fin=finish();
        let f=human(&mut g);f.y=fin+5.;f.x=200.;f.input.y=-1.;
        for _ in 0..6{g.step();}
        assert_eq!(g.fighters[0].place,1);
    }
    #[test]
    fn every_trap_throws_you(){
        let all=gates();
        for kind in ["hammer","bumper","spin","pin","ball"]{
            let g=all.iter().find(|g|g.kind==kind).unwrap();
            let mut f=Fighter::new(9,false,0,false);
            let mut thrown=false;
            'search: for tick in 0..400 { for x in (-300..=300).step_by(10) { for dz in [-40,-20,0,20,40] {
                f.x=g.x+x as f32;f.y=g.z+dz as f32;f.lift=0.;
                if let Some(v)=g.shove(&f,tick){ assert!(v[0].abs()+v[1].abs()>9.,"{kind} pushes hard");thrown=true;break 'search; }
            }}}
            assert!(thrown,"{kind} can hit you");
        }
    }
    #[test]
    fn no_lane_dodges_the_traps(){
        // Walk straight through each zone without jumping, in every lane: something must catch you.
        let all=gates();
        for (name,top,bottom,half) in [("spinner platform",-740.,-1050.,150.),("disc hall",-1660.,-2440.,320.),
            ("puncher room",-2710.,-3390.,340.),("hammer bridge",-3570.,-4250.,140.),("bumper lane",-4330.,-4810.,240.)]{
            let mut x=-half;
            while x<=half {
                let mut caught=0;
                for start in (0..240).step_by(12) {
                    let mut f=Fighter::new(9,false,0,false);f.x=x;f.y=top;f.lift=0.;
                    let mut tick=start;
                    while f.y>bottom { if all.iter().any(|g|g.shove(&f,tick).is_some()){caught+=1;break;} f.y-=5.;tick+=1; }
                }
                assert!(caught>0,"{name}: lane x={x} is never hit");
                x+=20.;
            }
        }
    }
    #[test]
    fn respawn_is_not_a_trap(){
        // Walk forward from the spinner platform's checkpoint without jumping: you may be knocked
        // about, but you must not keep getting thrown back to the checkpoint.
        for start in [0u32,20,40,60] {
            let mut g=Match::race(4);g.starts_in=0;g.tick=start;
            let f=human(&mut g);f.checkpoint=1;f.y=-200.;f.x=0.;f.grace=0;f.air=0;
            for _ in 0..12{g.step();}
            assert!((g.fighters[0].y-(-760.)).abs()<30.,"respawned at the checkpoint: {}",g.fighters[0].y);
            let mut back=0;
            for _ in 0..240 { g.fighters[0].input.y=-1.; let before=g.fighters[0].y; g.step(); if g.fighters[0].y-before>150.{back+=1;} }
            assert!(back<=1,"thrown back {back} times (start {start})");
        }
    }
    #[test]
    fn every_track_is_connected(){
        for t in 0..TRACKS{
            use_track(t);
            let l=layout();
            let gates=gates();
            // Blinking tiles count as floor here (they are up most of the time).
            let floor=|x:f32,y:f32| ground(x,y) || gates.iter().any(|g|g.kind=="blink" && (x-g.x).abs()<=g.span+9. && (y-g.z).abs()<=g.span+9.);
            for &c in &l.checkpoints{ let p=path_at(c); assert!(ground(p[0],c),"track {t} checkpoint {c}"); }
            assert!(l.checkpoints.windows(2).all(|w|w[0]>w[1]),"track {t} checkpoints in order");
            let mut y=120.;let mut gap=0.;
            while y>l.finish-200.{ let p=path_at(y); if floor(p[0],y){gap=0.;}else{gap+=5.;assert!(gap<90.,"track {t} gap at {y}");} y-=5.; }
        }
        use_track(0);
    }
    #[test]
    fn jumping_while_falling_saves_you(){
        use_track(0);
        let mut g=Match::race(4);g.starts_in=0;
        // Run off the start pad's side edge, then jump while sinking.
        let f=human(&mut g);f.x=0.;f.y=-332.;f.grace=0;f.air=0;f.rescue=true;f.checkpoint=0;
        for _ in 0..3{g.step();}
        assert!(g.fighters[0].elevation<0.,"sinking");
        let y=g.fighters[0].y;
        g.fighters[0].input.jump+=1;g.fighters[0].input.y=-1.;
        for _ in 0..40{g.step();}
        assert!(g.fighters[0].y<y-50.,"carried on forward instead of respawning: {} vs {}",g.fighters[0].y,y);
    }
    #[test]
    fn bots_finish_every_track(){
        let mut bad=vec![];
        for t in 1..TRACKS{
            let mut g=Match::race_on(8,t);
            for _ in 0..(RACE_TICKS+400){g.step();if g.over{break;}}
            if g.winner.is_none(){ bad.push((t,g.fighters.iter().map(|f|f.y as i32).collect::<Vec<_>>())); }
            else { eprintln!("track {t} winner at tick {}",g.tick); }
        }
        assert!(bad.is_empty(),"{bad:?}");
        use_track(0);
    }
    #[test]
    fn bots_can_finish(){
        let mut g=Match::race(8);
        for _ in 0..(RACE_TICKS+400){g.step();if g.over{break;}}
        assert!(g.over && g.winner.is_some(),"tick {} best {:?}",g.tick,g.fighters.iter().map(|f|f.y as i32).collect::<Vec<_>>());
    }
}

impl B{
    fn new()->Self{ B{l:Layout{pieces:vec![],walls:vec![],gates:vec![],path:vec![],checkpoints:vec![],finish:0.,arch:0.}} }
    /// The same start pad on every track.
    fn start_pad(&mut self){
        self.trap(130.,300.,-180.,200.);
        self.wall(0.,136.,600.,12.);
        self.path(0.,130.,140.);self.path(0.,-170.,110.);
        self.l.checkpoints.push(40.);
    }
    /// Finish platform starting at `y` (carpet between rails, arch over it).
    fn finale(&mut self,y:f32){
        self.trap(y,200.,y-475.,300.);
        self.rect_at(0.,y-235.,300.,300.,CARPET,1.5);
        for s in [-1.,1.]{ self.wall(s*156.,y-225.,10.,250.); }
        self.path(0.,y-10.,70.);self.path(0.,y-455.,70.);
        self.l.checkpoints.push(y-25.);
        self.l.arch=y-175.;self.l.finish=y-175.;
    }
    /// Conveyor belt: pushes you by (vx,vy) every tick while you stand on it.
    fn belt(&mut self,x:f32,z:f32,half_w:f32,half_l:f32,vx:f32,vy:f32){ self.gate("belt",x,z,vy,half_w,half_l,0.,vx); }
    /// Blinking tile (a square floor tile that drops away for part of its cycle).
    fn blink(&mut self,x:f32,z:f32,half:f32,period:f32,offset:f32){ self.gate("blink",x,z,period,half,0.,0.,offset); }
    /// Sliding wall: a block that sweeps across the track and shoves you aside.
    fn slider(&mut self,x:f32,z:f32,half_w:f32,height:f32,speed:f32,phase:f32){ self.gate("slide",x,z,speed,half_w,height,phase,0.); }
    fn sides(&mut self,y_mid:f32,len:f32,half:f32){ for s in [-1.,1.]{ self.wall(s*(half+6.),y_mid,12.,len); } }
}

/// Track 2: conveyors. Belts push you back (or sideways), the middle one gives a boost under spinners.
fn belts()->Layout{
    let mut b=B::new();
    b.start_pad();
    // Three belts: back, forward, back. The fast middle lane has two spinners across it.
    b.rect(0.,-490.,540.,620.,BLUE); b.sides(-490.,620.,270.);
    b.belt(-180.,-490.,80.,300.,0.,1.8); b.belt(0.,-490.,80.,300.,0.,-1.8); b.belt(180.,-490.,80.,300.,0.,1.8);
    b.spinner(0.,-420.,0.05,95.,false); b.spinner(0.,-640.,-0.055,95.,false);
    b.path(0.,-200.,60.);b.path(0.,-790.,60.);
    b.l.checkpoints.push(-230.);
    // Stones over the lava; two of them have belts pulling you sideways off the edge.
    b.stone(-50.,-865.,150.,95.,false); b.stone(50.,-995.,150.,95.,true); b.stone(-50.,-1125.,150.,95.,true); b.stone(0.,-1255.,170.,100.,false);
    b.belt(50.,-995.,55.,44.,1.0,0.); b.belt(-50.,-1125.,55.,44.,-1.0,0.);
    b.path(-50.,-865.,15.);b.path(50.,-995.,12.);b.path(-50.,-1125.,12.);b.path(0.,-1255.,30.);
    b.l.checkpoints.push(-1255.);
    // Corridor of sliding walls over a slow backward belt.
    b.rect(0.,-1655.,360.,690.,BLUE); b.sides(-1655.,690.,180.);
    b.belt(0.,-1655.,175.,335.,0.,1.1);
    for (k,z) in [-1430.,-1570.,-1710.,-1850.].into_iter().enumerate(){ b.slider(0.,z,75.,60.,0.04+k as f32*0.006,k as f32*1.7); }
    b.path(0.,-1320.,60.);b.path(0.,-1990.,60.);
    b.l.checkpoints.push(-1330.);
    b.finale(-2030.);
    b.belt(0.,-2140.,190.,80.,0.,1.8);
    b.l
}

/// Track 3: blinking tiles. Floors that vanish for a moment, hammers, then a blinking staircase.
fn blinks()->Layout{
    let mut b=B::new();
    b.start_pad();
    b.rect(0.,-330.,400.,300.,BLUE);
    b.spinner(0.,-330.,0.035,190.,false);
    b.path(0.,-200.,80.);b.path(0.,-470.,80.);
    // A field of blinking tiles: one floor, holes keep opening in it.
    for row in 0..6 { for col in -1..=1 {
        let (x,z)=(col as f32*105.,-540.-row as f32*105.);
        b.blink(x,z,45.,150.,((row*37+(col+1)*53)%150) as f32);
    }}
    b.path(0.,-540.,40.);b.path(0.,-1065.,40.);
    b.l.checkpoints.push(-300.);
    // Hammer platform.
    b.rect(0.,-1365.,360.,520.,BLUE);
    for (k,z) in [-1240.,-1380.,-1520.].into_iter().enumerate(){ b.gate("hammer",0.,z,0.047+k as f32*0.006,HAMMER_ARM,1.05,k as f32*2.1,0.); }
    b.path(0.,-1120.,60.);b.path(0.,-1610.,60.);
    b.l.checkpoints.push(-1130.);
    // Blinking stepping stones over the lava (they cycle one after another).
    for (k,(x,z)) in [(-60.,-1680.),(60.,-1810.),(-60.,-1940.),(60.,-2070.)].into_iter().enumerate(){
        b.blink(x,z,50.,170.,((170-42*k as i32).rem_euclid(170)) as f32);
        b.path(x,z,12.);
    }
    b.l.checkpoints.push(-1600.);
    b.finale(-2150.);
    b.l
}

/// Track 4: pushers. Sliding walls, a narrow bridge with rolling balls, a puncher hall.
fn pushers()->Layout{
    let mut b=B::new();
    b.start_pad();
    b.rect(0.,-600.,420.,840.,BLUE); b.sides(-600.,840.,210.);
    for (k,z) in [-300.,-430.,-560.,-690.,-820.,-950.].into_iter().enumerate(){
        let s=if k%2==0{1.}else{-1.};
        b.slider(0.,z,70.,60.,s*(0.045+k as f32*0.004),k as f32*1.3);
    }
    b.path(0.,-200.,70.);b.path(0.,-1000.,70.);
    // Narrow bridge, balls roll across it: jump them.
    b.rect(0.,-1300.,130.,560.,BLUE);
    for (k,z) in [-1130.,-1290.,-1450.].into_iter().enumerate(){ b.gate("ball",0.,z,0.05+k as f32*0.008,120.,20.,k as f32*1.4,0.); }
    b.path(0.,-1030.,25.);b.path(0.,-1570.,25.);
    b.l.checkpoints.push(-1040.);
    // Puncher hall with two more sliding walls.
    b.rect(0.,-1900.,600.,640.,BLUE); b.sides(-1900.,640.,300.);
    for (k,y) in [-1680.,-1820.,-1960.,-2100.].into_iter().enumerate(){
        for s in [-1.,1.]{ b.gate("pin",s*280.,y+if s>0.{25.}else{-25.},80.,170.,1.,if s>0.{std::f32::consts::PI}else{0.},(k as f32*19.+if s>0.{40.}else{0.})%80.); }
    }
    b.slider(0.,-1750.,60.,60.,0.05,0.); b.slider(0.,-2030.,60.,60.,-0.055,1.);
    b.path(0.,-1600.,60.);b.path(0.,-2200.,60.);
    b.l.checkpoints.push(-1600.);
    b.finale(-2250.);
    b.l
}

/// Track 5: chaos. Everything at once and faster.
fn chaos()->Layout{
    let mut b=B::new();
    b.start_pad();
    b.rect(0.,-450.,520.,540.,BLUE); b.sides(-450.,540.,260.);
    b.spinner(0.,-450.,0.032,245.,true);
    b.belt(-190.,-450.,60.,260.,0.,2.2); b.belt(190.,-450.,60.,260.,0.,2.2);
    b.path(0.,-200.,60.);b.path(0.,-710.,60.);
    // Blinking bridge in two columns.
    for row in 0..5 { for (c,x) in [-55.,55.].into_iter().enumerate(){
        b.blink(x,-780.-row as f32*130.,50.,120.,((row*41+c*60)%120) as f32);
    }}
    b.path(-55.,-780.,10.);b.path(-55.,-1300.,10.);
    b.l.checkpoints.push(-230.);
    // Narrow hammer bridge on a backward belt.
    b.rect(0.,-1655.,240.,590.,BLUE);
    b.belt(0.,-1655.,118.,290.,0.,1.2);
    for (k,z) in [-1480.,-1640.,-1800.].into_iter().enumerate(){ b.gate("hammer",0.,z,0.052+k as f32*0.006,HAMMER_ARM,1.05,k as f32*1.7,0.); }
    b.path(0.,-1370.,40.);b.path(0.,-1940.,40.);
    b.l.checkpoints.push(-1375.);
    // Bumpers and sliding walls.
    b.rect(0.,-2225.,520.,520.,BLUE); b.sides(-2225.,520.,260.);
    b.gate("bumper",0.,-2100.,0.034,70.,BUMPER_R,0.,0.);
    b.slider(0.,-2250.,70.,60.,0.055,0.); b.slider(0.,-2380.,70.,60.,-0.06,1.2);
    b.path(0.,-1975.,100.);b.path(0.,-2475.,100.);
    b.l.checkpoints.push(-1980.);
    b.finale(-2515.);
    b.l
}
#[cfg(test)]
mod debug_tracks {
    use super::*;
    #[test] #[ignore]
    fn trace(){
        for t in [1usize,2] { eprintln!("TRACK {t}");
        let mut g=Match::race_on(8,t);
        for k in 0..3000 { g.step(); if k%90==0 { let f=&g.fighters[g.fighters.len()-1]; eprintln!("{k} x{:.0} y{:.0} air{} hit{} cp{} el{:.0}",f.x,f.y,f.air,f.hit_flash,f.checkpoint,f.elevation); } } }
    }
}
