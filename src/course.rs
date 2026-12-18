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
pub fn gates()->Vec<Gate>{
    let base=[
        ("bar",-220.,0.,258.,24.),
        ("slide",-675.,0.053,83.,61.),
        ("spin",-830.,0.055,180.,26.),
        ("slide",-1220.,-0.063,103.,57.),
        ("bar",-1340.,0.,226.,31.),
        ("spin",-1620.,-0.067,204.,28.),
    ];
    // Each later section repeats the obstacles a little faster and mirrored.
    (0..SECTIONS).flat_map(|s|{
        let shift=-63.*(SECTION*s) as f32;
        let pace=1.+0.12*s as f32;
        let flip=if s%2==1{-1.}else{1.};
        // Sliding walls keep their speed so bots can still time them; spinners get faster.
        base.iter().map(move|&(kind,z,speed,span,height)|Gate{kind,z:z+shift,
            speed:speed*flip*if kind=="spin"{pace}else{1.},span,height,phase:0.,accel:0.})
    }).collect()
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
    for g in gates{
        let d=f.y-g.z;
        if d>0. && d<185. && g.kind=="slide"{
            target=if ((tick as f32+d/4.3)*g.speed).sin()>0.{-121.}else{121.};
        }
        if (34.0..64.0).contains(&d) && g.kind!="slide"{jump=true;}
    }
    let ahead=((-f.y-51.)/63.).ceil() as i32;
    if (ahead..=ahead+1).any(|row|is_gap(row) && (51.0..77.0).contains(&(f.y+row as f32*63.))){jump=true;target=f.x;}
    let mut direction=unit((target-f.x)*0.027,-1.);
    for v in &mut direction {*v*=0.61+0.042*(f.slot%6) as f32;}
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
            if f.shield==0 && f.hit_flash==0 && self.gates.iter().any(|g|g.hits(f,self.tick)){
                f.hit_flash=15;f.velocity=[0.,15.];f.run=[0.,0.];f.y+=19.;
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
    fn bots_can_finish(){
        let mut g=Match::race(8);
        for _ in 0..(RACE_TICKS+400){g.step();if g.over{break;}}
        assert!(g.over && g.winner.is_some());
    }
}
