use super::{Fighter, Match, unit};
use std::sync::OnceLock;
use std::cell::Cell;

// The obstacle course: bright platforms over the lava, built from modules (see `build`).
pub const RACE_TICKS:u32=9000;
/// Radius of a checkpoint circle (step inside it to save).
pub const PAD_R:f32=70.;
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
        // A gentle wave along the row: neighbours stay at least ~45 apart, never inside each other.
        [0,1,2].map(|i|self.x+BUMPER_X[i]+self.span*(w+i as f32*0.6).sin())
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
                // A real shove: the bar sends you flying along its sweep.
                // Strong enough to clear you off the bar, never so strong it throws you back a whole
                // section: ~7-9 m of slide, and at most a small part of it straight back down the track.
                let s=(self.speed*along*1.7).clamp(-16.,16.);
                let t=[-a.sin(),a.cos()];
                let push=if s.abs()<13.{if s<0.{-13.}else{13.}}else{s};
                let (mut vx,vz)=(t[0]*push,t[1]*push+2.);
                // Thrown straight back down the track? Send most of it sideways instead.
                if vz>6. { let m=vx.hypot(vz); let side=if vx.abs()>0.5{vx.signum()}else if x.abs()>0.5{x.signum()}else{1.}; vx=side*(m*m-36.).sqrt(); }
                Some([vx,vz.clamp(-12.,6.)])
            }
            "slide" if self.hits(f,tick)=>{
                // Shoved sideways with the wall and back down the track.
                let v=SLIDE_REACH*self.speed*(self.angle(tick)).cos();
                let side=if v.abs()>0.3{v.signum()}else{(f.x-self.slide_x(tick)).signum()};
                Some([side*(10.+v.abs()*2.).min(16.),6.])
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
    // Checkpoint pads the client draws: (x, y, half width). Step on one to save there.
    pub pads:Vec<[f32;3]>,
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
    &L.get_or_init(||{
        let mut all=vec![build(),belts(),blinks(),pushers(),chaos()];
        for l in &mut all {
            // Checkpoint islands: only on clean, solid floor away from traps, before the hard parts,
            // and never two right next to each other. Each one may move back a little to find such a spot.
            let mut kept=vec![l.checkpoints[0]];
            let mut y=-300.;
            while y>l.finish+400. {
                if *kept.last().unwrap()-y>=900. && clean_spot(l,path_on(&l.path,y)[0],y) { kept.push(y); }
                y-=20.;
            }
            l.checkpoints=kept;
            l.pads=l.checkpoints.iter().skip(1).map(|&c|path_on(&l.path,c)).collect();
            // A hurdle inside a spinner's sweep: the bar would pass through it. Drop such hurdles.
            let spins:Vec<(f32,f32,f32)>=l.gates.iter().filter(|g|g.kind=="spin").map(|g|(g.x,g.z,g.span)).collect();
            l.walls.retain(|w| w.h>HURDLE_H || !spins.iter().any(|&(x,z,r)| sweeps(w,x,z,r)));
        }
        all
    })[TRACK.with(|c|c.get())]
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
    let mut b=B::new();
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
    b.spinner(0.,-895.,0.03,196.,false);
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
    // Three spinning discs; their bars never reach each other.
    b.disc(-160.,-1850.,165.); b.spinner(-160.,-1850.,0.04,150.,false);
    b.disc(170.,-1880.,165.); b.spinner(170.,-1880.,-0.035,150.,true);
    b.disc(0.,-2200.,230.); b.spinner(0.,-2200.,0.028,195.,false);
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
    // 10. Hurdle hall with sliding walls.
    let mut y=-5205.-GAP;
    let len=900.;
    b.hall(y,len,220.);
    for k in 0..4 { b.hurdle(0.,y-150.-k as f32*200.,214.); }
    for k in 0..3 { b.slider(0.,y-250.-k as f32*200.,70.,60.,0.048+k as f32*0.006,k as f32*1.9); }
    b.path(0.,y-15.,60.);b.path(0.,y-len+15.,60.);
    b.l.checkpoints.push(y-25.);
    y-=len+GAP;
    // 11. Blinking staircase over the lava.
    y=blink_run(&mut b,y,6,170.,42.,55.,60.)-GAP;
    // 12. Sweeper platform, then the finish.
    let len=560.;
    b.l.checkpoints.push(y-25.);
    b.rect(0.,y-len/2.,520.,len,BLUE);
    b.spinner(0.,y-len/2.,0.034,250.,true);
    b.path(0.,y-15.,60.);b.path(0.,y-len+15.,60.);
    y-=len+GAP;
    y=sweep_island(&mut b,y)-GAP;
    y=blink_run(&mut b,y,5,160.,40.,55.,60.)-40.;
    b.finale(y);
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
pub fn ground(x:f32,y:f32)->bool{ layout().pieces.iter().any(|p|inside(p,x,y,EDGE)) }
/// How far past an edge your feet still hold (small: gaps really need a jump).
const EDGE:f32=5.;
/// Floor under you right now: the fixed pieces plus blinking tiles that are currently up.
pub fn ground_at(x:f32,y:f32,tick:u32,gates:&[Gate])->bool{
    // Blinking tiles hold exactly where they are drawn (no extra edge: seams between them are holes too).
    ground(x,y) || gates.iter().any(|g|g.kind=="blink" && g.solid(tick) && (x-g.x).abs()<=g.span+3. && (y-g.z).abs()<=g.span+3.)
}
/// A checkpoint circle fits here: fixed floor all round it and no trap close by.
fn clean_spot(l:&Layout,x:f32,y:f32)->bool{
    let floor=(0..12).all(|i|{ let a=i as f32/12.*std::f32::consts::TAU; let (px,py)=(x+a.cos()*(PAD_R*0.5),y+a.sin()*(PAD_R*0.5));
        l.pieces.iter().any(|p|inside(p,px,py,0.)) }) && l.pieces.iter().any(|p|inside(p,x,y,0.));
    let calm=l.gates.iter().all(|g| match g.kind{
        // Not on blinking tiles (conveyor floors are fine: the conveyor track is all conveyors).
        "blink"=> (x-g.x).abs()>g.span+PAD_R*0.5 || (y-g.z).abs()>g.span+PAD_R*0.5,
        "slide"=> (y-g.z).abs()>PAD_R+60.,
        "spin"=> (g.x-x).hypot(g.z-y)>g.span+PAD_R*0.6,
        "hammer"|"bumper"=> (y-g.z).abs()>PAD_R+40.,
        _=>true,
    });
    floor && calm
}
/// Does a spinner of radius `r` at (x,z) sweep through this block?
fn sweeps(w:&Block,x:f32,z:f32,r:f32)->bool{
    let nx=x.clamp(w.x-w.w/2.,w.x+w.w/2.); let nz=z.clamp(w.y-w.d/2.,w.y+w.d/2.);
    (x-nx).hypot(z-nz) < r+10.
}
fn path_at(y:f32)->[f32;3]{ path_on(&layout().path,y) }
fn path_on(p:&[[f32;3]],y:f32)->[f32;3]{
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
        // Hurdles are low: jump over them.
        if w.h<=HURDLE_H && f.lift>w.h { continue; }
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
    let mut retreat=false;
    let escaping=here==Some(false);
    if escaping {
        // My tile is about to drop: get off it, forward, sideways or back, whichever stays up.
        let safe=|x:f32,y:f32| on_blink(x,y,tick+20)!=Some(false) && (ground(x,y) || on_blink(x,y,tick+8)==Some(true));
        if safe(f.x,f.y-60.) {}
        else if let Some(x)=[f.x-105.,f.x+105.].into_iter().find(|&x|safe(x,f.y)) { target=x; }
        else if safe(f.x,f.y+60.) { retreat=true; }
    }
    if here!=Some(false) && !ground(f.x,f.y-55.) {
        let land=path_at(f.y-95.);
        let gap=on_blink(f.x,f.y-55.,tick).is_none();
        if on_blink(f.x,f.y-55.,tick+22)==Some(false) {
            // In a field of tiles: step sideways to a column whose next tile stays up, else wait.
            let good=|x:f32| on_blink(x,f.y-55.,tick+22)==Some(true) && on_blink(x,f.y-55.,tick+40)==Some(true) && on_blink(x,f.y,tick+15)!=Some(false);
            if let Some(x)=[f.x-105.,f.x+105.].into_iter().find(|&x|good(x)) { target=x; } else { wait=true; }
        }
        // Across a real gap, only jump onto a tile that will still be up when you land.
        if gap && [12,22,32,55].iter().any(|&dt|on_blink(land[0],f.y-95.,tick+dt)==Some(false)) { wait=true; }
    }
    let ground=|x:f32,y:f32| ground_at(x,y,tick,gates);
    // Jump a rolling ball that is about to cross your way.
    for g in gates.iter().filter(|g|g.kind=="ball"){
        let d=f.y-g.z;
        if d>14. && d<55. && (f.x-g.ball(tick+8)).abs()<g.height+34. && f.air==0 { jump=true; }
    }
    // Hop over hurdles across the lane.
    for w in layout().walls.iter().filter(|w|w.h<=HURDLE_H){
        let d=f.y-w.y;
        if d>16. && d<42. && (f.x-w.x).abs()<w.w/2.+10. && f.air==0 { jump=true; }
    }
    // Jump across gaps: the floor ends just ahead and there is somewhere to land.
    let land=path_at(f.y-105.);
    // Once in the air, keep going: waiting mid-jump would drop you short.
    if f.air>0 { wait=false; retreat=false; }
    let mut direction=unit((target-f.x)*0.03,if retreat{1.} else if wait{0.}else{-1.});
    // Look where you are actually heading (also sideways): if the floor ends there, line up and jump.
    let ahead=[f.x+direction[0]*30.,f.y+direction[1]*30.];
    if escaping {
        // Getting off a dropping tile beats every other rule.
    } else if f.air==0 && ground(f.x,f.y) && !ground(ahead[0],ahead[1]) && ground(f.x,f.y-28.) {
        // The edge is beside you, not in front: walk on to the front edge first.
        direction=[0.,-1.];
    } else if f.air==0 && ground(f.x,f.y) && !ground(ahead[0],ahead[1]) {
        let landing=ground(f.x+direction[0]*105.,f.y+direction[1]*105.) || ground(land[0],f.y-105.);
        let blink_down=on_blink(land[0],f.y-105.,tick).is_none() && gates.iter().any(|g|g.kind=="blink" && (land[0]-g.x).abs()<=g.span+9. && (f.y-105.-g.z).abs()<=g.span+9.);
        if landing && !wait { jump=true;
            // Aim the jump straight at where you want to land.
            direction=unit(land[0]-f.x,-105.);
        }
        else if blink_down || wait {
            // The tile over there is down right now: stop at the edge and wait for it.
            direction=[0.,0.]; jump=false;
        }
        else {
            // Nothing to land on that way: head straight for the next stone instead.
            target=land[0];
            direction=unit((target-f.x)*0.03,-1.);
            if !ground(f.x+direction[0]*30.,f.y+direction[1]*30.) { jump=true; }
        }
    }
    // Bots jog a bit slower than a player, but jump at full speed (or they fall short).
    let pace=if jump || f.air>0 {1.} else if wait {0.5} else {0.61+0.042*(f.slot%6) as f32};
    for v in &mut direction {*v*=pace;}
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
            if f.air==0 && f.elevation<0. {
                // Falling into the lava: walking won't save you any more, only a jump does.
                if f.grace>0 { f.grace-=1; f.elevation-=3.+(FALL_TICKS-f.grace.min(FALL_TICKS)) as f32*0.9; }
                else { f.elevation=0.; restore(f); }
            } else if f.air==0 {
                if ground_at(f.x,f.y,self.tick,&self.gates){
                    // A few ticks of "coyote time" after the edge, so a late jump still counts.
                    f.grace=3;
                    f.rescue=!f.bot; f.elevation=0.;
                    // Saved only by stepping on a checkpoint pad (skip it and you go back to the last one you touched).
                    for (i,&c) in l.checkpoints.iter().enumerate(){ let px=path_on(&l.path,c)[0]; if (f.y-c).hypot(f.x-px)<=PAD_R {f.checkpoint=f.checkpoint.max(i as i32);} }
                    // Conveyor belts carry whoever stands on them.
                    for g in self.gates.iter().filter(|g|g.kind=="belt"){
                        if (f.x-g.x).abs()<=g.span && (f.y-g.z).abs()<=g.height { f.x+=g.accel; f.y+=g.speed; }
                    }
                }else if f.grace>0{
                    // A few ticks of coyote time at the edge.
                    f.grace-=1;
                }else if f.rescue{
                    // Off the edge: you start sinking; a jump in the next ~0.5 s saves you.
                    f.rescue=false; f.grace=FALL_TICKS; f.elevation=-2.;
                }else{ f.elevation=0.; restore(f); }
            } else if f.elevation<0. {
                // A rescue jump lifts you back up to floor level: once per fall. If it doesn't
                // carry you back over the floor, you go to the checkpoint when you land.
                f.elevation=(f.elevation+7.).min(0.);
                f.grace=0;f.rescue=false;
            }
            // The whole finish platform counts, not only the carpet between the rails.
            if f.y<=l.finish && f.x.abs()<=260.{
                place+=1;f.place=place;f.air=0;f.lift=0.;f.flip=false;f.pulse=0;f.dash_flash=0;
                if self.winner.is_none(){self.winner=Some(f.id);self.finish_at=(self.tick+750).min(self.finish_at);}
            }
            if f.y<l.finish-400. || f.y>320. {restore(f);}
        }
        // Tournament qualifier: the round ends as soon as enough runners are through.
        let through=self.fighters.iter().filter(|p|p.place>0).count();
        if self.cup && self.cup_round==1 && self.cup_quota>0 && through>=self.cup_quota { self.over=true;self.reset_in=crate::RESULTS;return; }
        if self.tick>=self.finish_at || self.fighters.iter().all(|p|!p.alive || p.place>0){
            self.over=true;self.reset_in=crate::RESULTS;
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
        let gates=gates();
        while y>l.finish-200.{ let p=path_at(y); if ground_at(p[0],y,0,&gates)||gates.iter().any(|g|g.kind=="blink"&&(p[0]-g.x).abs()<=g.span&&(y-g.z).abs()<=g.span){gap=0.;}else{gap+=5.;assert!(gap<90.,"gap at {y}");} y-=5.; }
        assert!(l.walls.len()>10 && l.gates.len()>20);
    }
    #[test]
    fn walls_block_and_falling_returns_to_checkpoint(){
        let mut g=Match::race(4);g.starts_in=0;
        let f=human(&mut g);f.x=345.;f.y=-1900.;f.input.x=1.;
        for _ in 0..10{g.step();}
        assert!(g.fighters[0].x<=335.,"rail holds you in: {}",g.fighters[0].x);
        assert_eq!(g.fighters[0].checkpoint,0,"walking past a pad without touching it saves nothing");
        // Stand on the pad at -1500: saved there.
        let c=layout().checkpoints[1]; let p=path_at(c);
        let f=&mut g.fighters[0];f.x=p[0];f.y=c;f.input.x=0.;
        for _ in 0..3{g.step();}
        assert_eq!(g.fighters[0].checkpoint,1);
        let f=&mut g.fighters[0];f.x=900.;f.y=c-150.;f.input.x=0.;f.hit_flash=0;f.air=0;
        for _ in 0..(8+FALL_TICKS as u32){g.step();}
        assert!((g.fighters[0].y-c).abs()<30.,"back at the checkpoint: {}",g.fighters[0].y);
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
            let cp1=layout().checkpoints[1]; assert!((g.fighters[0].y-cp1).abs()<30.,"respawned at the checkpoint: {}",g.fighters[0].y);
            let mut back=0;
            for _ in 0..240 { g.fighters[0].input.y=-1.; let before=g.fighters[0].y; g.step(); if g.fighters[0].y-before>150.{back+=1;} }
            assert!(back<=1,"thrown back {back} times (start {start})");
        }
    }
    #[test]
    fn bumpers_never_overlap(){
        for t in 0..TRACKS { use_track(t);
            for g in gates().iter().filter(|g|g.kind=="bumper"){
                for tick in 0..2000 { let b=g.bumpers(tick);
                    for i in 0..2 { assert!(b[i+1]-b[i]>2.*g.height+20.,"track {t}: bumpers overlap at tick {tick}"); } }
            }
        }
        use_track(0);
    }
    #[test]
    fn spinner_bars_never_pass_through_hurdles(){
        for t in 0..TRACKS{ use_track(t);
            for g in gates().iter().filter(|g|g.kind=="spin"){
                for w in layout().walls.iter().filter(|w|w.h<=HURDLE_H){ assert!(!sweeps(w,g.x,g.z,g.span),"track {t}: hurdle at {} in a spinner",w.y); }
            }
        }
        use_track(0);
    }
    #[test]
    fn spinner_bars_never_pass_through_each_other(){
        for t in 0..TRACKS{
            use_track(t);
            let g:Vec<_>=gates().into_iter().filter(|g|g.kind=="spin").collect();
            for (i,a) in g.iter().enumerate(){ for b in &g[i+1..]{
                let d=(a.x-b.x).hypot(a.z-b.z);
                if d<1. {continue;} // two arms of one cross
                assert!(d>a.span+b.span+8.,"track {t}: spinners at ({},{}) and ({},{}) overlap",a.x,a.z,b.x,b.z);
            }}
        }
        use_track(0);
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
        // Off the end of the belt hall on track 2, over the lava before the first stone.
        let mut g=Match::race_on(4,1);g.starts_in=0;
        let f=human(&mut g);f.x=-95.;f.y=-1102.;f.grace=0;f.air=0;f.rescue=true;f.checkpoint=1;
        for _ in 0..3{g.step();}
        assert!(g.fighters[0].elevation<0.,"sinking");
        let y=g.fighters[0].y;
        g.fighters[0].input.jump+=1;g.fighters[0].input.y=-1.;
        for _ in 0..40{g.step();}
        assert!(g.fighters[0].y<y-50.,"carried on forward instead of respawning: {} vs {}",g.fighters[0].y,y);
    }
    #[test]
    fn long_tracks_need_jumps_and_take_a_minute(){
        for t in 0..TRACKS{
            use_track(t);
            let l=layout();
            // At running speed (5.45 a tick) the straight distance alone is ~45 s or more.
            assert!(-l.finish/5.45/30.>40.,"track {t} is too short: {}",l.finish);
            // Running straight ahead without ever jumping never gets past the second checkpoint.
            let mut g=Match::race_on(4,t);g.starts_in=0;
            let f=human(&mut g);f.x=0.;
            for _ in 0..3000 { g.fighters[0].input.y=-1.; g.fighters[0].input.x=0.; g.step(); }
            assert!(g.fighters[0].checkpoint<=1 && g.fighters[0].place==0,"track {t}: no-jump runner reached checkpoint {}",g.fighters[0].checkpoint);
        }
        use_track(0);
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
    fn new()->Self{ B{l:Layout{pieces:vec![],walls:vec![],gates:vec![],path:vec![],checkpoints:vec![],pads:vec![],finish:0.,arch:0.}} }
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


// ---- Long tracks (2..5). Every section needs a jump or timing: full-width lava gaps between
// sections, low hurdles across the lane, sweeping beams, belts, blinking tiles, sliding walls.
const GAP:f32=62.;
impl B{
    /// A low striped bar across the lane: you can't walk through it, jump it.
    fn hurdle(&mut self,x:f32,y:f32,half:f32){ self.l.walls.push(Block{x,y,w:half*2.,d:10.,h:HURDLE_H}); }
    /// Diagonal beam (a parallelogram) from (x1,y1) down to (x2,y2).
    fn beam(&mut self,x1:f32,y1:f32,x2:f32,y2:f32,w:f32){
        let a=w/2.;
        self.poly(vec![[x1-a,y1],[x1+a,y1],[x2+a,y2],[x2-a,y2]],BLUE,0.);
    }
    fn hall(&mut self,y:f32,len:f32,half:f32){ self.rect(0.,y-len/2.,half*2.,len,BLUE); self.sides(y-len/2.,len,half); }
    fn cp(&mut self,y:f32){ self.l.checkpoints.push(y); }
}
pub const HURDLE_H:f32=20.;

/// Spinning-sweeper island with hurdles in front of and behind the beam; returns the bottom edge.
fn sweep_island(b:&mut B,y:f32)->f32{
    let len=640.;
    b.cp(y-25.);
    b.rect(0.,y-len/2.,500.,len,BLUE);
    b.spinner(0.,y-len/2.,-0.036,290.,false);
    b.hurdle(0.,y-90.,250.); b.hurdle(0.,y-len+90.,250.);
    b.path(0.,y-15.,60.);b.path(0.,y-len+15.,60.);
    y-len
}
/// Stepping stones zig-zagging over the lava; returns the bottom edge.
fn stones_run(b:&mut B,y:f32,n:usize,w:f32,d:f32,gap:f32,swing:f32,side_belt:f32)->f32{
    let mut top=y;
    for k in 0..n{
        let x=if k%2==0{-swing}else{swing};
        let cy=top-d/2.;
        b.stone(x,cy,w,d,k%2==1);
        if side_belt!=0. && k%2==1 { b.belt(x,cy,w/2.-6.,d/2.-4.,if x>0.{side_belt}else{-side_belt},0.); }
        // Bots cross at the inner corners (the middle lane is lava).
        let inner=if x>0.{x-w/2.+20.}else{x+w/2.-20.};
        b.path(inner,cy+d/2.-10.,8.);b.path(inner,cy-d/2.+8.,8.);
        top=cy-d/2.-gap;
    }
    top+gap
}
/// Blinking stones that come up one after another; returns the bottom edge.
fn blink_run(b:&mut B,y:f32,n:usize,period:f32,lag:f32,gap:f32,swing:f32)->f32{
    // Respawn on the floor just before the staircase, not a whole section back.
    b.cp(y+GAP+25.);
    let mut top=y;
    for k in 0..n{
        let x=if k%2==0{-swing}else{swing};
        let cz=top-50.;
        b.blink(x,cz,50.,period,((period as i32-(lag as i32)*(k as i32)).rem_euclid(period as i32)) as f32);
        b.path(x,cz,10.);
        top=cz-50.-gap;
    }
    top+gap
}
/// A field of blinking tiles (one floor with holes opening in it); returns the bottom edge.
fn blink_field(b:&mut B,y:f32,rows:usize,cols:i32,period:f32)->f32{
    for row in 0..rows { for col in 0..cols {
        let x=(col as f32-(cols-1) as f32/2.)*105.;
        b.blink(x,y-52.-row as f32*105.,50.,period,((row as i32*37+col*53)%period as i32) as f32);
    }}
    b.path(0.,y-40.,40.);b.path(0.,y-rows as f32*105.+40.,40.);
    y-rows as f32*105.
}

/// Track 2: the factory. Belts everywhere, hurdles on the belts, sliding walls, belt stones.
fn belts()->Layout{
    let mut b=B::new();
    b.start_pad();
    // 1. Belt hall: back / forward / back lanes, hurdles across all of them, spinners in the fast lane.
    let mut y=-180.; let len=900.;
    b.hall(y,len,270.);
    b.belt(-180.,y-len/2.,80.,len/2.-10.,0.,1.9); b.belt(0.,y-len/2.,80.,len/2.-10.,0.,-1.6); b.belt(180.,y-len/2.,80.,len/2.-10.,0.,1.9);
    for k in 0..4 { b.hurdle(0.,y-170.-k as f32*190.,264.); }
    b.spinner(0.,y-265.,0.05,95.,false); b.spinner(0.,y-645.,-0.055,95.,false);
    b.path(0.,y-15.,40.);b.path(0.,y-len+15.,40.);
    b.cp(y-25.);
    y-=len+GAP;
    // 2. Stones with side belts.
    b.cp(y-40.);
    y=stones_run(&mut b,y,7,130.,95.,52.,95.,1.1)-GAP;
    // 3. Corridor of sliding walls over a backward belt, with two hurdles.
    let len=1000.;
    b.hall(y,len,190.); b.belt(0.,y-len/2.,184.,len/2.-10.,0.,1.3);
    for k in 0..5 { b.slider(0.,y-120.-k as f32*175.,72.,60.,0.04+k as f32*0.005,k as f32*1.6); }
    for z in [y-330.,y-680.] { b.hurdle(0.,z,184.); }
    b.path(0.,y-15.,50.);b.path(0.,y-len+15.,50.);
    b.cp(y-25.);
    y-=len+GAP;
    // 4. Open platform with a big sweeper; edge belts pull you towards the lava.
    let len=620.;
    b.rect(0.,y-len/2.,560.,len,BLUE);
    // The beam reaches past the edges: there is no running round it.
    b.spinner(0.,y-len/2.,0.032,300.,false);
    for s in [-1.,1.]{ b.belt(s*240.,y-len/2.,38.,len/2.-20.,s*1.2,0.); }
    b.path(0.,y-15.,60.);b.path(0.,y-len+15.,60.);
    b.cp(y-25.);
    y-=len+GAP;
    // 5. Narrow belt bridge with rolling balls.
    let len=900.;
    b.rect(0.,y-len/2.,190.,len,BLUE); b.belt(0.,y-len/2.,92.,len/2.-10.,0.,2.0);
    for k in 0..4 { b.gate("ball",0.,y-150.-k as f32*200.,0.05+k as f32*0.006,95.,20.,k as f32*1.3,0.); }
    b.path(0.,y-15.,25.);b.path(0.,y-len+15.,25.);
    b.cp(y-25.);
    y-=len+GAP;
    // 6. Belt stones: every stone drags you back towards the gap behind it.
    b.cp(y-40.);
    for k in 0..6 {
        let x=if k%2==0{-90.}else{90.}; let cy=y-50.;
        b.stone(x,cy,130.,100.,true); b.belt(x,cy,58.,44.,0.,1.6);
        let inner=if x>0.{x-45.}else{x+45.};
        b.path(inner,cy+40.,8.);b.path(inner,cy-42.,8.);
        y=cy-50.-50.;
    }
    y+=50.; y-=GAP;
    // 7. Final hall: hammers over a fast forward belt, hurdles.
    let len=900.;
    b.cp(y-25.);
    b.rect(0.,y-len/2.,320.,len,BLUE); b.sides(y-len/2.,len,160.); b.belt(0.,y-len/2.,150.,len/2.-10.,0.,-1.4);
    for (k,z) in [y-200.,y-430.,y-660.].into_iter().enumerate(){ b.gate("hammer",0.,z,0.048+k as f32*0.006,HAMMER_ARM,1.05,k as f32*2.,0.); }
    for z in [y-320.,y-550.,y-790.] { b.hurdle(0.,z,150.); }
    b.path(0.,y-15.,50.);b.path(0.,y-len+15.,50.);
    y-=len+GAP;
    y=sweep_island(&mut b,y)-GAP;
    y=blink_run(&mut b,y,5,160.,40.,55.,60.)-40.;
    b.finale(y);
    b.l
}

/// Track 3: blinking tiles. Fields with holes, blinking staircases, a zig-zag beam, sweepers.
fn blinks()->Layout{
    let mut b=B::new();
    b.start_pad();
    // 1. Warm-up with hurdles.
    let mut y=-180.; let len=440.;
    b.hall(y,len,200.);
    for z in [y-150.,y-300.] { b.hurdle(0.,z,194.); }
    b.path(0.,y-15.,60.);b.path(0.,y-len+15.,60.);
    b.cp(y-len+25.);
    y-=len+50.;
    // 2. Blinking field.
    y=blink_field(&mut b,y,8,3,150.)-GAP;
    // 3. Hammer platform.
    let len=560.;
    b.rect(0.,y-len/2.,360.,len,BLUE);
    for (k,z) in [y-150.,y-300.,y-450.].into_iter().enumerate(){ b.gate("hammer",0.,z,0.047+k as f32*0.006,HAMMER_ARM,1.05,k as f32*2.1,0.); }
    b.path(0.,y-15.,60.);b.path(0.,y-len+15.,60.);
    b.cp(y-25.);
    y-=len+GAP;
    // 4. Blinking staircase over the lava.
    y=blink_run(&mut b,y,7,170.,42.,55.,60.)-GAP;
    // 5. Sweeper platform with a cross.
    let len=620.;
    b.rect(0.,y-len/2.,520.,len,BLUE);
    b.spinner(0.,y-len/2.,0.03,250.,true);
    b.path(0.,y-15.,60.);b.path(0.,y-len+15.,60.);
    b.cp(y-25.);
    y-=len+GAP;
    // 6. Wider, faster blinking field.
    b.cp(y+GAP+25.);
    y=blink_field(&mut b,y,6,4,130.);
    y-=GAP;
    // 7. Zig-zag beam (narrow, no rails).
    b.cp(y-25.);
    b.rect(0.,y-40.,160.,80.,BLUE);
    let pts=[(0.,y-80.),(-160.,y-300.),(160.,y-560.),(-160.,y-820.),(0.,y-1000.)];
    for w in pts.windows(2){ b.beam(w[0].0,w[0].1,w[1].0,w[1].1,72.); b.path(w[0].0,w[0].1,8.); }
    b.path(0.,y-1000.,8.);
    y-=1000.;
    b.rect(0.,y-40.,160.,80.,BLUE); b.path(0.,y-70.,30.);
    y-=80.+GAP;
    // 8. Fast blinking staircase.
    y=blink_run(&mut b,y,6,140.,36.,55.,60.)-40.;
    b.finale(y);
    b.l
}

/// Track 4: pushers. Sliding walls, ball bridge, stones, puncher hall, hurdles, bumpers, hammers.
fn pushers()->Layout{
    let mut b=B::new();
    b.start_pad();
    let mut y=-180.; let len=1150.;
    b.hall(y,len,210.);
    for k in 0..8 { let s=if k%2==0{1.}else{-1.}; b.slider(0.,y-120.-k as f32*130.,70.,60.,s*(0.045+k as f32*0.003),k as f32*1.3); }
    for z in [y-380.,y-770.] { b.hurdle(0.,z,204.); }
    b.path(0.,y-15.,60.);b.path(0.,y-len+15.,60.);
    y-=len+GAP;
    // Ball bridge.
    let len=900.;
    b.cp(y-25.);
    b.rect(0.,y-len/2.,130.,len,BLUE);
    for k in 0..5 { b.gate("ball",0.,y-120.-k as f32*165.,0.05+k as f32*0.007,120.,20.,k as f32*1.4,0.); }
    b.path(0.,y-15.,20.);b.path(0.,y-len+15.,20.);
    y-=len+GAP;
    // Stones.
    b.cp(y-40.);
    y=stones_run(&mut b,y,6,130.,95.,55.,95.,0.)-GAP;
    // Puncher hall.
    let len=820.;
    b.cp(y-25.);
    b.hall(y,len,300.);
    for (k,z) in [y-130.,y-290.,y-450.,y-610.].into_iter().enumerate(){
        for s in [-1.,1.]{ b.gate("pin",s*280.,z+if s>0.{25.}else{-25.},80.,170.,1.,if s>0.{std::f32::consts::PI}else{0.},(k as f32*19.+if s>0.{40.}else{0.})%80.); }
    }
    b.slider(0.,y-210.,60.,60.,0.05,0.); b.slider(0.,y-530.,60.,60.,-0.055,1.);
    b.path(0.,y-15.,60.);b.path(0.,y-len+15.,60.);
    y-=len+GAP;
    // Hurdle run between sliding walls.
    let len=900.;
    b.cp(y-25.);
    b.hall(y,len,230.);
    for k in 0..4 { b.hurdle(0.,y-140.-k as f32*200.,224.); }
    for k in 0..3 { b.slider(0.,y-240.-k as f32*200.,70.,60.,0.05+k as f32*0.006,k as f32*2.); }
    b.path(0.,y-15.,60.);b.path(0.,y-len+15.,60.);
    y-=len+GAP;
    // Bumper lane.
    let len=620.;
    b.cp(y-25.);
    b.hall(y,len,260.);
    b.gate("bumper",0.,y-180.,0.032,70.,BUMPER_R,0.,0.); b.gate("bumper",0.,y-420.,0.038,70.,BUMPER_R,2.,0.);
    b.path(0.,y-15.,100.);b.path(0.,y-len+15.,100.);
    y-=len+GAP;
    // Hammer bridge.
    let len=900.;
    b.cp(y-25.);
    b.rect(0.,y-len/2.,280.,len,BLUE);
    for (k,z) in [y-180.,y-380.,y-580.,y-760.].into_iter().enumerate(){ b.gate("hammer",0.,z,0.046+k as f32*0.005,HAMMER_ARM,1.05,k as f32*1.9,0.); }
    b.path(0.,y-15.,50.);b.path(0.,y-len+15.,50.);
    y-=len+GAP;
    y=sweep_island(&mut b,y)-GAP;
    y=blink_run(&mut b,y,5,160.,40.,55.,60.)-40.;
    b.finale(y);
    b.l
}

/// Track 5: chaos. Everything, faster and harder.
fn chaos()->Layout{
    let mut b=B::new();
    b.start_pad();
    let mut y=-180.; let len=640.;
    b.hall(y,len,260.);
    b.spinner(0.,y-len/2.,0.032,245.,true);
    b.belt(-190.,y-len/2.,60.,len/2.-20.,0.,2.0); b.belt(190.,y-len/2.,60.,len/2.-20.,0.,2.0);
    b.hurdle(0.,y-110.,254.); b.hurdle(0.,y-540.,254.);
    b.path(0.,y-15.,50.);b.path(0.,y-len+15.,50.);
    b.cp(y-len+25.);
    y-=len+GAP;
    // Blinking bridge, two columns.
    for row in 0..6 { for (c,x) in [-55.,55.].into_iter().enumerate(){
        b.blink(x,y-50.-row as f32*150.,50.,130.,((row*41+c*60)%130) as f32);
    }}
    b.path(-55.,y-40.,10.);b.path(-55.,y-5.*150.-60.,10.);
    y-=6.*150.-50.+GAP;
    // Hammer bridge on a backward belt.
    let len=900.;
    b.cp(y-25.);
    b.rect(0.,y-len/2.,240.,len,BLUE); b.belt(0.,y-len/2.,118.,len/2.-10.,0.,1.3);
    for (k,z) in [y-180.,y-400.,y-620.].into_iter().enumerate(){ b.gate("hammer",0.,z,0.052+k as f32*0.006,HAMMER_ARM,1.05,k as f32*1.7,0.); }
    b.hurdle(0.,y-290.,118.); b.hurdle(0.,y-510.,118.);
    b.path(0.,y-15.,40.);b.path(0.,y-len+15.,40.);
    y-=len+GAP;
    // Stones with side belts.
    b.cp(y-40.);
    y=stones_run(&mut b,y,6,130.,95.,55.,95.,1.2)-GAP;
    // Sliding walls and hurdles.
    let len=900.;
    b.cp(y-25.);
    b.hall(y,len,200.);
    for k in 0..5 { b.slider(0.,y-110.-k as f32*170.,70.,60.,0.05+k as f32*0.005,k as f32*1.4); }
    for z in [y-280.,y-620.] { b.hurdle(0.,z,194.); }
    b.path(0.,y-15.,50.);b.path(0.,y-len+15.,50.);
    y-=len+GAP;
    // Puncher hall with balls.
    let len=820.;
    b.cp(y-25.);
    b.hall(y,len,300.);
    for (k,z) in [y-140.,y-330.,y-520.].into_iter().enumerate(){
        for s in [-1.,1.]{ b.gate("pin",s*280.,z+if s>0.{25.}else{-25.},80.,170.,1.,if s>0.{std::f32::consts::PI}else{0.},(k as f32*23.+if s>0.{40.}else{0.})%80.); }
    }
    for k in 0..3 { b.gate("ball",0.,y-230.-k as f32*190.,0.045,180.,20.,k as f32*2.,0.); }
    b.path(0.,y-15.,60.);b.path(0.,y-len+15.,60.);
    y-=len+GAP;
    // Fast blinking staircase.
    y=blink_run(&mut b,y,6,150.,38.,55.,60.)-GAP;
    // Bumpers and sliding walls.
    let len=700.;
    b.cp(y-25.);
    b.hall(y,len,260.);
    b.gate("bumper",0.,y-170.,0.036,70.,BUMPER_R,0.,0.);
    b.slider(0.,y-360.,70.,60.,0.058,0.); b.slider(0.,y-520.,70.,60.,-0.062,1.2);
    b.path(0.,y-15.,100.);b.path(0.,y-len+15.,100.);
    y-=len+GAP;
    y=sweep_island(&mut b,y)-GAP;
    y=blink_run(&mut b,y,5,160.,40.,55.,60.)-40.;
    b.finale(y);
    b.l
}
#[cfg(test)]
mod debug_tracks {
    use super::*;
    #[test] #[ignore]
    fn trace(){
        for t in [2usize,4] { eprintln!("TRACK {t}");
        let mut g=Match::race_on(8,t);
        let mut prev:Vec<(f32,f32,u8)>=vec![];
        for k in 0..3000 { g.step();
            for (i,f) in g.fighters.iter().enumerate(){ if let Some(p)=prev.get(i){ if f.shield==60 && p.2!=60 { eprintln!("{k} bot{i} died at x{:.0} y{:.0} el{:.0}",p.0,p.1,f.elevation); } } }
            prev=g.fighters.iter().map(|f|(f.x,f.y,f.shield)).collect();
        } }
    }
}
