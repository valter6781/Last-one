use super::{tile_center, Fighter, Tile, Match, unit};

// The course is five 28-row sections in a row (about five times the first version).
pub const SECTIONS:i32=5;
const SECTION:i32=28;
pub const FINISH:f32=-63.*(SECTION*SECTIONS) as f32;
pub const RACE_TICKS:u32=9000;
fn in_section(row:i32,list:&[i32])->bool{ row>0 && list.contains(&row.rem_euclid(SECTION)) && row<SECTION*SECTIONS }
fn checkpoint_rows()->impl Iterator<Item=i32>{ (0..SECTIONS).flat_map(|s|[9,18,25].map(|r|r+s*SECTION)) }
fn is_gap(row:i32)->bool{ in_section(row,&[7,16,23]) }

#[derive(serde::Serialize)]
pub struct Gate {
    pub kind:&'static str,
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
        Gate{kind:"spin",z:0.,speed:0.022,span:560.,height:22.,phase:0.,accel:0.0000025},
        Gate{kind:"spin",z:0.,speed:0.022,span:560.,height:22.,phase:std::f32::consts::FRAC_PI_2,accel:0.0000025},
    ]
}
/// Moving walls: one wall at a time sweeps across the arena with a gap to slip through.
/// Every third wall is low and has no gap: jump it.
pub fn walls()->Vec<Gate>{ vec![Gate{kind:"wall",z:0.,speed:WALL_PERIOD as f32,span:620.,height:70.,phase:0.,accel:0.}] }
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
// Obstacle slots in each 28-row section (clear of the gaps at rows 7, 16 and 23).
const SLOTS:[f32;6]=[-220.,-675.,-830.,-1220.,-1340.,-1620.];
// Every section has its own mix, so the run never repeats itself.
const LAYOUT:[[&str;6];SECTIONS as usize]=[
    ["bar","slide","spin","punch","bar","hammer"],
    ["bumper","hammer","spin","slide","punch","spin"],
    ["hammer","punch","bumper","hammer","bar","spin"],
    ["punch","spin","hammer","bumper","slide","hammer"],
    ["bumper","hammer","punch","spin","hammer","bar"],
];
fn trap(kind:&'static str,z:f32,s:usize,i:usize)->Gate{
    let flip=if (s+i)%2==1{-1.}else{1.};
    let pace=1.+0.1*s as f32;
    let phase=(s*7+i*3) as f32*0.9;
    let (speed,span,height)=match kind{
        "bar"=>(0.,if i<3{258.}else{226.},if i<3{24.}else{31.}),
        "slide"=>(0.058*flip,if i<3{83.}else{103.},59.),
        "spin"=>(0.055*flip*pace,if i==2{180.}else{204.},27.),
        // Pendulum: swing rate, arm length, swing amplitude (radians).
        "hammer"=>(0.045*pace,HAMMER_ARM,1.05),
        // Wall pistons: cycle length in ticks, reach, height.
        "punch"=>(PUNCH_PERIOD,205.,72.),
        // Pinball bumpers: sway rate, sway distance, radius.
        _=>(0.03*pace,70.,BUMPER_R),
    };
    // Bars, sliders and spinners keep phase 0 (bots and the phone time them from the tick alone).
    let phase=if matches!(kind,"hammer"|"punch"|"bumper"){phase}else{0.};
    Gate{kind,z,speed,span,height,phase,accel:0.}
}
pub fn gates()->Vec<Gate>{
    (0..SECTIONS as usize).flat_map(|s|{
        let shift=-63.*(SECTION*s as i32) as f32;
        LAYOUT[s].iter().enumerate().map(move|(i,&kind)|trap(kind,SLOTS[i]+shift,s,i))
    }).collect()
}
pub const HAMMER_ARM:f32=200.;
const HAMMER_PIVOT:f32=232.;
pub const PUNCH_PERIOD:f32=96.;
pub const BUMPER_R:f32=30.;
const BUMPER_X:[f32;3]=[-150.,0.,150.];
impl Gate{
    /// Hammer head position across the track and above the floor (same on the phone).
    pub fn hammer(&self,tick:u32)->(f32,f32,f32){
        let w=self.speed*tick as f32+self.phase;
        let a=self.height*w.sin();
        (self.span*a.sin(), HAMMER_PIVOT-self.span*a.cos(), self.height*w.cos()*self.speed)
    }
    /// How far each wall piston sticks out (0..1). Left and right take turns.
    pub fn punch(&self,tick:u32,side:f32)->f32{
        let off=if side<0.{0.}else{self.speed/2.};
        let u=((tick as f32+self.phase*10.+off)%self.speed)/self.speed;
        if u<0.1{u/0.1}else if u<0.28{1.}else if u<0.55{1.-(u-0.28)/0.27}else{0.}
    }
    pub fn bumpers(&self,tick:u32)->[f32;3]{
        let w=self.speed*tick as f32+self.phase;
        [0,1,2].map(|i|BUMPER_X[i]+self.span*(w+i as f32*2.1).sin())
    }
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
                let (x,z)=(f.x,dz);
                let along=x*a.cos()+z*a.sin();
                let s=(self.speed*along*1.7).clamp(-22.,22.);
                let t=[-a.sin(),a.cos()];
                let push=if s.abs()<9.{if s<0.{-9.}else{9.}}else{s};
                Some([t[0]*push,t[1]*push+4.])
            }
            "slide" if self.hits(f,tick)=>{
                let v=145.*self.speed*(self.angle(tick)).cos();
                Some([(v*2.).clamp(-8.,8.),15.])
            }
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
        let (x,z)=(f.x,f.y-self.z);
        let (along,across)=match self.kind{
            "spin"=>(x*a.cos()+z*a.sin(),z*a.cos()-x*a.sin()),
            "slide"=>(x-145.*a.sin(),z),
            _=>(x,z)
        };
        along.abs()<=self.span+12. && across.abs()<=if self.kind=="slide"{27.}else{20.}
    }
}
pub fn tiles()->Vec<Tile>{
    let mut tiles=Vec::new();
    for row in -5i32..=SECTION*SECTIONS+2 {
        if is_gap(row){continue;}
        let local=row.rem_euclid(SECTION);
        let width=if row>0 && ((11..=14).contains(&local) || (20..=22).contains(&local)){2}else{3};
        for lane in -width..=width {
            let (x,y)=tile_center(lane+(row+1).div_euclid(2),-row);
            tiles.push(Tile{x,y,height:0.,layer:0,rel:0,falls_at:u32::MAX});
        }
    }
    tiles
}
pub fn start(f:&mut Fighter){
    f.x=[0.,-74.,74.,-148.,148.][f.slot%5];
    f.y=(f.slot/5) as f32*54.;
    f.elevation=0.;
}
fn restore(f:&mut Fighter) {
    start(f);
    if f.checkpoint>0{f.y=-63.*f.checkpoint as f32;}
    f.velocity=[0.;2];f.run=[0.;2];f.hit_flash=14;f.grace=3;
}
pub fn steer(f:&Fighter, tick:u32, gates:&[Gate])->([f32;2],bool,bool){
    let x=(f.slot as i32%5-2) as f32*46.;
    let mut target=x;
    let mut jump=false;
    let mut wait=false;
    for g in gates{
        let d=f.y-g.z;
        if d>0. && d<185. && g.kind=="slide"{
            target=if ((tick as f32+d/4.3)*g.speed).sin()>0.{-121.}else{121.};
        }
        if (34.0..64.0).contains(&d) && g.kind=="bar"{jump=true;}
        if g.kind=="spin" && d.abs()<g.span+40. {
            // Jump just before the beam sweeps over you.
            let (x,z)=(f.x,d);
            let psi=z.atan2(x);
            let a=g.angle(tick);
            let gap=if g.speed>0.{(psi-a).rem_euclid(std::f32::consts::PI)}else{(a-psi).rem_euclid(std::f32::consts::PI)};
            let soon=gap/g.speed.abs();
            if x.hypot(z)<g.span+30. && soon>2. && soon<6.5 {jump=true;}
        }
        // Wall pistons never reach the middle of the track.
        if d>-40. && d<200. && g.kind=="punch"{ target=0.; }
        // Run under the hammer only once it has swung away from your lane.
        if d>20. && d<120. && g.kind=="hammer"{
            let ahead=tick+((d-10.)/4.) as u32;
            let (hx,hy,_)=g.hammer(ahead);
            if (hx-f.x).abs()<90. && hy<110. { wait=true; }
        }
        // Slip between the bumpers.
        if d>-30. && d<220. && g.kind=="bumper"{
            let b=g.bumpers(tick+(d/4.).max(0.) as u32);
            let gaps=[(b[0]+b[1])/2.,(b[1]+b[2])/2.];
            target=if (gaps[0]-f.x).abs()<(gaps[1]-f.x).abs(){gaps[0]}else{gaps[1]};
        }
    }
    let ahead=((-f.y-51.)/63.).ceil() as i32;
    if (ahead..=ahead+1).any(|row|is_gap(row) && (36.0..58.0).contains(&(f.y+row as f32*63.))){jump=true;target=f.x;}
    let mut direction=unit((target-f.x)*0.027,if wait{0.}else{-1.});
    for v in &mut direction {*v*=if wait{0.5}else{0.61+0.042*(f.slot%6) as f32};}
    (direction,false,jump && f.air==0)
}
impl Match{
    pub fn race(capacity:usize)->Self{
        let mut game=Self::new(capacity);
        game.race=true;
        game.mode=1;
        game.gates=gates();
        game.tiles=tiles();
        game.wear.clear();
        game.fighters.iter_mut().for_each(start);
        game
    }
    pub fn race_step(&mut self){
        let mut place=self.fighters.iter().filter(|p|p.place>0).count();
        for f in self.fighters.iter_mut().filter(|p|p.alive && p.place==0){
            if f.shield==0 && f.hit_flash==0 {
                if let Some((kind,v))=self.gates.iter().find_map(|g|g.shove(f,self.tick).map(|v|(g.kind,v))){
                    // Bars and sliders knock you back a step; the other traps send you flying.
                    f.hit_flash=15;f.velocity=v;f.run=[0.,0.];
                    if kind=="bar"||kind=="slide"{f.y+=19.;}
                }
            }
            if f.air==0 {
                if self.tiles.iter().any(|t|t.supports(f.x,f.y,self.tick)){
                    f.grace=3;
                    for r in checkpoint_rows(){if f.y<=-63.*r as f32 {f.checkpoint=f.checkpoint.max(r);}}
                }else if f.grace>0{f.grace-=1;}else{restore(f);}
            }
            if f.y<=FINISH && f.x.abs()<=245.{
                place+=1;f.place=place;f.air=0;f.lift=0.;f.flip=false;f.pulse=0;f.dash_flash=0;
                if self.winner.is_none(){self.winner=Some(f.id);self.finish_at=(self.tick+750).min(self.finish_at);}
            }
            if f.y<FINISH-118. || f.y>320. {restore(f);}
        }
        if self.tick>=self.finish_at || self.fighters.iter().all(|p|!p.alive || p.place>0){
            self.over=true;self.reset_in=60;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn race_has_gaps_and_checkpoint_recovery(){
        let mut g=Match::race(4);g.starts_in=0;
        let f=&mut g.fighters[0];f.bot=false;f.y=-570.;
        g.step();assert_eq!(g.fighters[0].checkpoint,9);
        g.fighters[0].y=-1008.;
        for _ in 0..4{g.step();}
        assert_eq!(g.fighters[0].y,-567.);
        assert!(g.breaking.is_empty());
    }
    #[test]
    fn jump_clears_bar_and_finisher_keeps_place(){
        let mut g=Match::race(4);g.starts_in=0;
        let f=&mut g.fighters[0];f.bot=false;f.y=-220.;
        g.step();assert!(g.fighters[0].velocity[1]>0.);
        let f=&mut g.fighters[0];f.hit_flash=0;f.velocity=[0.;2];f.y=-220.;f.air=13;
        g.step();assert_eq!(g.fighters[0].hit_flash,0);
        g.fighters[0].y=FINISH;g.step();
        assert_eq!(g.winner,Some(0));assert_eq!(g.fighters[0].place,1);
        assert!(!g.over);
        g.fighters[1].bot=false;g.fighters[1].y=FINISH;g.step();
        assert!(g.over);assert_eq!(g.fighters[1].place,2);
    }
    #[test]
    fn new_traps_throw_you(){
        let all=gates();
        for kind in ["hammer","punch","bumper","spin"]{
            let g=all.iter().find(|g|g.kind==kind).unwrap();
            let mut f=Fighter::new(9,false,0,false);
            let mut thrown=false;
            'search: for tick in 0..400 { for x in (-240..=240).step_by(20) {
                f.x=x as f32;f.y=g.z;f.lift=0.;
                if let Some(v)=g.shove(&f,tick){ assert!(v[0].abs()+v[1].abs()>9.,"{kind} pushes hard");thrown=true;break 'search; }
            }}
            assert!(thrown,"{kind} can hit you");
        }
        // Every section has its own mix.
        assert!(LAYOUT.windows(2).all(|w|w[0]!=w[1]));
    }
    #[test]
    fn bots_can_finish(){
        let mut g=Match::race(8);
        for _ in 0..(RACE_TICKS+400){g.step();if g.over{break;}}
        assert!(g.over && g.winner.is_some());
    }
}
