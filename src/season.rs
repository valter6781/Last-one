use super::{Fighter,Match,Shared,AIR_TICKS,FLIP_TICKS};
use axum::{Json,extract::State,http::{HeaderMap,StatusCode}};
use serde::{Serialize,Deserialize};
use serde_json::{json,Value};
use std::{collections::HashMap,time::{SystemTime,UNIX_EPOCH},fs,path::PathBuf};
use tokio::sync::watch;

// Economy, paced for an active player (~15 rounds a day): about 400 coins a day, so one ability
// takes about a week and everything (pass + three abilities = 14 500) about a month.
// The pass (4 000) pays back 5 100 over 15 steps of 1 000 XP (about two weeks of play).
const PRICES:[u32;4]=[6000,2500,3500,4500];
// Battle pass: 15 steps of 100 pass XP. Pass XP comes from the 8 pass tasks (100 each) and from
// playing: +10 a round, +25 more for a win.
pub const PASS_STEP:u32=100;
const PASS_ROUND_XP:u32=10; const PASS_WIN_XP:u32=25;
/// Pass tasks: (text, goal). Each pays 100 pass XP once per season.
pub const PASS_TASKS:[(&str,u32);8]=[
    ("Выиграй 5 раз в выживании",5),("Прыгни 50 раз",50),("Сыграй 15 раундов",15),("Финишируй в забеге 5 раз",5),
    ("Столкни 15 соперников",15),("Используй свой приём 30 раз",30),("Попади в тройку 10 раз",10),("Сделай 20 сальто",20)];
const PASS_TASK_XP:u32=100;
/// Season 1 ends at the start of this day (days since 1970): 3 January 2027.
const SEASON_END_DAY:u64=20821;
// Coins per round: a win, any other finish, each rival you knock off.
const WIN_COINS:u32=50; const ROUND_COINS:u32=10; const KNOCK_COINS:u32=5;
// Player levels: each level needs 25 XP more than the last (25, 50, 75 ...) and pays 20/30/40 coins.
const LEVEL_STEP:u32=25;
const MAX_LEVEL:u32=60;
fn level_of(xp:u32)->u32{ let mut l=0; while l<MAX_LEVEL && xp>=LEVEL_STEP*(l+1)*(l+2)/2 {l+=1;} l }
fn level_reward(level:u32)->u32{ [20,30,40][((level.max(1)-1)%3) as usize] }
const GOALS:[u32;5]=[1,5,3,3,1];
const XP:[u32;5]=[60,45,40,40,75];
// Fighters: four are free; the rest cost silver (0 = free, u32::MAX = only from the pass).
// Index order is characters.json. 250-500, Кибер-кид 6 000; Дракон Кун and Пантера only in the pass.
pub const FIGHTER_PRICES:[u32;23]=[0,0,400,450,400,250,450,0,400,0,500,u32::MAX,6000,250,500,250,250,500,500,400,u32::MAX,250,250];
// Pass steps that unlock a fighter: step 5 Дракон Кун, 9 Пантера, 13 Кибер-кид.
/// Beta: every fighter is open to every tester. Set to false to turn the fighter shop on.
pub const BETA_ALL_FIGHTERS:bool=true;
pub const PASS_FIGHTERS:[(usize,u8);3]=[(4,11),(8,20),(12,12)];
// Silver on each step (0 = the step gives a fighter instead); step 15 is the big chest.
const REWARDS:[u32;15]=[100,150,200,150,0,200,250,250,0,400,300,400,0,600,1000];

fn day()->u64{SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs()/86400}

#[derive(Serialize,Deserialize,Clone,Default)]
#[serde(default)]
struct ResultRow{place:usize,size:usize,seconds:u32,points:u32,xp:u32,win:bool,skin:u8,
    // Race only: which track (1..5, 0 = survival), finish time in ticks, a new personal best?
    track:u8,time:u32,record:bool}

#[derive(Serialize,Deserialize,Clone,Default)]
#[serde(default)]
struct Player{
    premium:bool,owned:[bool;3],equipped:u8, milestones:[bool;2],played:u64,
    // Fighters bought or won (beyond the free ones).
    fighters:Vec<u8>,
    name:String,flag:String,skin:u8,points:u32,wins:u32,rounds:u32,xp:u32,coins:u32,
    date:u64,actions:[u32;5],daily:[bool;5],rewards:[bool;15],history:Vec<ResultRow>,
    // Player levels already paid out.
    levels:u32,
    // Best finish time on each race track, in ticks (0 = never finished).
    best:[u32;5],
    // Daily gift: last day it was taken and how many days in a row.
    gift_day:u64,
    streak:u32,
    // Battle pass XP and the pass tasks (progress, claimed).
    pass_xp:u32,pass_prog:[u32;8],pass_done:[bool;8],
}
/// Coins for the daily gift on day N of a streak (grows for a week).
pub fn gift(streak:u32)->u32{ 20+10*streak.min(7).saturating_sub(1) }
impl Player{
    fn reset_day(&mut self,today:u64){
        if self.date!=today{self.date=today;self.actions=[0;5];self.daily=[false;5];}
    }
    fn claim(&mut self,kind:&str,i:usize)->bool{
        match kind{
            "goal" if i<2 && !self.milestones[i] && [self.wins>=5,self.played>=30*60*30][i]=>{
                self.milestones[i]=true;self.coins+=250;
            }
            "buy" if i<PRICES.len() && self.coins>=PRICES[i]=>{
                if i==0{
                    if self.premium{return false;}
                    self.premium=true;
                }else{
                    if self.owned[i-1]{return false;}
                    self.owned[i-1]=true;self.equipped=i as u8;
                }
                self.coins-=PRICES[i];
            }
            "fighter" if i<FIGHTER_PRICES.len() && FIGHTER_PRICES[i]!=0 && FIGHTER_PRICES[i]!=u32::MAX
                && !self.fighters.contains(&(i as u8)) && self.coins>=FIGHTER_PRICES[i]=>{
                self.coins-=FIGHTER_PRICES[i];self.fighters.push(i as u8);
            }
            "equip" if i==0 || (i<=3 && self.owned[i-1])=>{self.equipped=i as u8;}

            "task" if i<GOALS.len() && self.actions[i]>=GOALS[i] && !self.daily[i]=>{
                self.daily[i]=true;self.xp+=XP[i];
            }
            // Daily gift: once a day; the streak grows if yesterday's was taken too.
            "gift" if self.gift_day!=day()=>{
                let today=day();
                self.streak=if self.gift_day+1==today {self.streak+1} else {1};
                self.gift_day=today;
                self.coins+=gift(self.streak);
            }
            // Collect every level reached so far.
            "level" if self.levels<level_of(self.xp)=>{
                while self.levels<level_of(self.xp){self.levels+=1;self.coins+=level_reward(self.levels);}
            }
            "passtask" if i<PASS_TASKS.len() && !self.pass_done[i] && self.pass_prog[i]>=PASS_TASKS[i].1=>{
                self.pass_done[i]=true;self.pass_xp+=PASS_TASK_XP;
            }
            "pass" if self.premium && i<REWARDS.len() && self.pass_xp>=PASS_STEP*(i as u32+1) && !self.rewards[i]=>{
                self.rewards[i]=true;self.coins+=REWARDS[i];
                if let Some(&(_,f))=PASS_FIGHTERS.iter().find(|(s,_)|*s==i) { if !self.fighters.contains(&f){self.fighters.push(f);} }
            }
            _=>return false
        }
        true
    }
    fn observe(&mut self,p:&Fighter,game:&Match,alive:usize){
        self.reset_day(day());
        for (i,done) in [(p.air==AIR_TICKS && !p.flip) || (p.air==FLIP_TICKS && p.flip),p.dash_flash==9,p.pulse==10].iter().enumerate(){
            if *done{self.actions[i+1]=(self.actions[i+1]+1).min(GOALS[i+1]);}
        }
        // Pass tasks that count moments in the match: jumps, moves, flips.
        let bump=|pr:&mut [u32;8],i:usize|{pr[i]=(pr[i]+1).min(PASS_TASKS[i].1);};
        if p.air==AIR_TICKS && !p.flip { bump(&mut self.pass_prog,1); }
        if p.pulse==10 { bump(&mut self.pass_prog,5); }
        if p.air==FLIP_TICKS && p.flip { bump(&mut self.pass_prog,7); }
        if p.alive && p.place==0 && !game.over{return;}
        let win=game.winner==Some(p.id);
        let place=if game.race{
            if p.place>0{p.place}else{
                1+game.fighters.iter().filter(|q|q.alive && (q.place>0 || q.y<p.y || (q.y==p.y && q.id<p.id))).count()
            }
        }else if win{1}else{(alive+1).max(2).min(game.capacity)};
        let survived=game.capacity-place;
        let points=(survived*30/(game.capacity-1)) as u32+if win{15}else{0};
        // Knocking rivals off pays too.
        let xp=40+points+15*p.knocks as u32;
        self.name=p.name.clone();self.flag=p.flag.clone();self.skin=p.skin;
        self.coins+=(if win {WIN_COINS}else{ROUND_COINS})+KNOCK_COINS*p.knocks as u32;
        self.rounds+=1;self.wins+=win as u32;self.points+=points;self.xp+=xp;
        self.actions[0]=1;
        if place<=3{self.actions[4]=1;}
        // Battle pass: XP for playing and the round-end pass tasks.
        self.pass_xp+=PASS_ROUND_XP+if win{PASS_WIN_XP}else{0};
        let pr=&mut self.pass_prog; let cap=|i:usize|PASS_TASKS[i].1;
        if win && !game.race { pr[0]=(pr[0]+1).min(cap(0)); }
        pr[2]=(pr[2]+1).min(cap(2));
        if game.race && p.place>0 { pr[3]=(pr[3]+1).min(cap(3)); }
        pr[4]=(pr[4]+p.knocks as u32).min(cap(4));
        if place<=3 { pr[6]=(pr[6]+1).min(cap(6)); }
        let (track,time)=if game.race && p.place>0 {(game.track+1,game.tick)} else {(0,0)};
        let t=game.track as usize;
        let record=time>0 && t<5 && (self.best[t]==0 || time<self.best[t]);
        if record { self.best[t]=time; }
        self.history.insert(0,ResultRow{place,size:game.capacity,seconds:(game.tick/30) as u32,points,xp,win,skin:p.skin,track,time,record});
        self.history.truncate(10);
    }
}
type Board=HashMap<String,Player>;
#[derive(Default)]
pub struct Season{
    players:Board,
    pub guests:HashMap<u64,String>,
    saver:Option<watch::Sender<Board>>,
}
impl Season{
    pub fn load()->Self{
        let path=PathBuf::from("data/season-1.json");
        let players=match fs::read(&path){
            Ok(bytes)=>serde_json::from_slice(&bytes).expect("invalid season data"),
            Err(e) if e.kind()==std::io::ErrorKind::NotFound=>Board::new(),
            Err(e)=>panic!("cannot read season data: {e}")
        };
        let (saver,mut writes)=watch::channel(Board::new());
        // A single writer prevents an older snapshot from replacing a newer one.
        std::thread::spawn(move||{
            let rt=tokio::runtime::Builder::new_current_thread().build().unwrap();
            while rt.block_on(writes.changed()).is_ok(){
                let bytes=serde_json::to_vec(&*writes.borrow_and_update()).unwrap();
                let tmp=path.with_extension("tmp");
                if let Err(err)=fs::create_dir_all("data").and_then(|_|fs::write(&tmp,bytes)).and_then(|_|fs::rename(tmp,&path)){
                    eprintln!("Cannot save progress: {err}");
                }
            }
        });
        Self{players,saver:Some(saver),..Default::default()}
    }
    /// May this player play this fighter? Free ones always; the rest once bought or won.
    pub fn owns(&self,key:&str,skin:u8)->bool{
        BETA_ALL_FIGHTERS || FIGHTER_PRICES.get(skin as usize)==Some(&0) || self.players.get(key).is_some_and(|p|p.fighters.contains(&skin))
    }
    pub fn ability(&self,key:&str)->u8{
        self.players.get(key).map_or(0,|p|p.equipped)
    }
    pub fn valid(id:&str)->bool{id.len()==32 && id.bytes().all(|b|b.is_ascii_hexdigit())}
    fn save(&self){
        if let Some(tx)=&self.saver{tx.send_replace(self.players.clone());}
    }
    // Only score human slots that were playing before this simulation step.
    // A spectator joining mid-round or a repeated results frame cannot earn XP.
    pub fn advance(&mut self,game:&mut Match){
        if game.starts_in>0 || game.over{game.step();return;}
        let playing:Vec<_>=game.fighters.iter().filter(|p|!p.bot && p.alive && p.place==0).map(|p|p.id).collect();
        game.step();
        let alive=game.fighters.iter().filter(|p|p.alive).count();
        let mut dirty=false;
        for p in &game.fighters{
            if p.bot || !playing.contains(&p.id){continue;}
            let Some(key)=self.guests.get(&p.id) else{continue;};
            let player=self.players.entry(key.clone()).or_default();
            player.played+=1;
            if player.played%150==0{dirty=true;}
            if (p.air==AIR_TICKS && !p.flip) || (p.air==FLIP_TICKS && p.flip) || p.dash_flash==9 || p.pulse==10 || !p.alive || p.place>0 || game.over{
                player.observe(p,game,alive);
                dirty=true;
            }
        }
        if dirty{self.save();}
    }
    fn view(&self,id:&str)->Json<Value>{
        let mut me=self.players.get(id).cloned().unwrap_or_default();
        me.reset_day(day());
        let mut list:Vec<_>=self.players.iter().filter(|(_,p)|p.rounds>0).collect();
        list.sort_by(|(ka,a),(kb,b)|b.points.cmp(&a.points).then(b.wins.cmp(&a.wins)).then(ka.cmp(kb)));
        let rank=list.iter().position(|(k,_)|k.as_str()==id).map(|v|v+1);
        let top:Vec<_>=list.iter().take(50).map(|(k,p)|json!({"name":p.name,"flag":p.flag,"skin":p.skin,
            "points":p.points,"wins":p.wins,"rounds":p.rounds,"self":k.as_str()==id})).collect();
        // Fastest players on each track.
        let records:Vec<Vec<Value>>=(0..5).map(|t|{
            let mut v:Vec<_>=self.players.iter().filter(|(_,p)|p.best[t]>0).collect();
            v.sort_by_key(|(_,p)|p.best[t]);
            v.iter().take(5).map(|(k,p)|json!({"name":p.name,"flag":p.flag,"time":p.best[t],"self":k.as_str()==id})).collect()
        }).collect();
        let level=level_of(me.xp);
        let floor=LEVEL_STEP*level*(level+1)/2;
        let next=LEVEL_STEP*(level+1)*(level+2)/2;
        let pending:u32=(me.levels+1..=level).map(level_reward).sum();
        let gift_ready=me.gift_day!=day();
        let next_streak=if me.gift_day+1==day() {me.streak+1} else {1};
        Json(json!({"me":me,"rank":rank,"top":top,"records":records,"gift":{"ready":gift_ready,"day":if gift_ready{next_streak}else{me.streak},"coins":gift(if gift_ready{next_streak}else{me.streak})},"goals":GOALS,"xp":XP,"rewards":REWARDS,"prices":PRICES,"pass_step":PASS_STEP,"pass_tasks":PASS_TASKS.map(|(t,g)|json!([t,g])),"pass_task_xp":PASS_TASK_XP,"season_days_left":SEASON_END_DAY.saturating_sub(day()),"beta_fighters":BETA_ALL_FIGHTERS,"fighter_prices":FIGHTER_PRICES.map(|p|if p==u32::MAX{-1i64}else{p as i64}),"pass_fighters":PASS_FIGHTERS,"pay":[WIN_COINS,ROUND_COINS,KNOCK_COINS],
            "level":{"now":level,"from":floor,"next":next,"pending":pending,"max":MAX_LEVEL}}))
    }
}
fn guest(headers:&HeaderMap)->Result<&str,StatusCode>{
    headers.get("x-player").and_then(|h|h.to_str().ok()).filter(|s|Season::valid(s)).ok_or(StatusCode::BAD_REQUEST)
}
pub async fn read(State(lobby):State<Shared>,headers:HeaderMap)->Result<Json<Value>,StatusCode>{
    Ok(lobby.lock().unwrap().season.view(guest(&headers)?))
}
#[derive(Deserialize)]
pub struct Claim{kind:String,index:usize}
pub async fn claim(State(lobby):State<Shared>,headers:HeaderMap,Json(req):Json<Claim>)->Result<Json<Value>,StatusCode>{
    let key=guest(&headers)?;
    let mut lock=lobby.lock().unwrap();
    let board=&mut lock.season;
    // The daily gift also works on day one, before your first round.
    if req.kind=="gift" && !board.players.contains_key(key) { board.players.insert(key.to_string(),Player::default()); }
    let p=board.players.get_mut(key).ok_or(StatusCode::CONFLICT)?;
    p.reset_day(day());
    if !p.claim(&req.kind,req.index){return Err(StatusCode::CONFLICT);}
    board.save();
    Ok(board.view(key))
}

#[cfg(test)]
mod tests{
    use super::*;
    #[test]
    fn rewards_require_progress_and_cannot_repeat(){
        let mut p=Player::default();
        p.reset_day(2);
        assert!(!p.claim("task",0));
        assert!(!p.claim("pass",0));
        p.premium=true;p.actions[0]=1;
        assert!(p.claim("task",0));
        assert!(!p.claim("task",0));
        assert!(!p.claim("pass",0),"no pass XP yet");
        // A pass task gives the pass XP for the first step.
        assert!(!p.claim("passtask",1));
        p.pass_prog[1]=50;
        assert!(p.claim("passtask",1)); assert!(!p.claim("passtask",1));
        assert_eq!(p.pass_xp,PASS_TASK_XP);
        assert!(p.claim("pass",0));
        assert!(!p.claim("pass",0));
        assert_eq!(p.coins,100);
    }
    #[test]
    fn goals_shop_and_pass_are_atomic(){
        let mut p=Player::default();
        p.pass_xp=PASS_STEP;
        assert!(!p.claim("pass",0),"pass not bought");
        assert!(!p.claim("equip",2));
        assert!(!p.claim("goal",0));
        p.wins=5;p.played=53999;
        assert!(p.claim("goal",0));assert!(!p.claim("goal",0));
        assert!(!p.claim("goal",1));
        p.played+=1;
        assert!(p.claim("goal",1));assert_eq!(p.coins,500);
        assert!(!p.claim("buy",0));
        p.coins+=5900;
        assert!(p.claim("buy",0));assert_eq!(p.coins,400);
        assert!(p.claim("pass",0));assert_eq!(p.coins,500);
        assert!(!p.claim("buy",1));p.coins+=2000;
        assert!(p.claim("buy",1));assert_eq!(p.equipped,1);
        assert_eq!(p.coins,0);p.coins+=1200;
        assert!(!p.claim("buy",1));assert!(!p.claim("buy",0));
        assert_eq!(p.coins,1200);
    }
    #[test]
    fn fighters_cost_coins_and_the_pass_gives_its_own(){
        let mut p=Player::default();
        assert!(!p.claim("fighter",0),"free ones aren't bought");
        assert!(!p.claim("fighter",5));
        p.coins=250; assert!(p.claim("fighter",5)); assert_eq!(p.coins,0); assert!(!p.claim("fighter",5));
        p.coins=99999; assert!(!p.claim("fighter",11),"pass-only fighter can't be bought");
        assert!(p.claim("fighter",12),"Кибер-кид can be bought for 6 000"); p.fighters.retain(|&f|f!=12);
        p.premium=true; p.pass_xp=PASS_STEP*15;
        for i in 0..15 { assert!(p.claim("pass",i)); }
        for (_,f) in PASS_FIGHTERS { assert!(p.fighters.contains(&f)); }
    }
    #[test]
    fn levels_need_more_xp_each_time_and_pay_coins(){
        assert_eq!((level_of(0),level_of(24),level_of(25),level_of(74),level_of(75),level_of(150)),(0,0,1,1,2,3));
        let mut p=Player::default();
        assert!(!p.claim("level",0));
        p.xp=150;
        assert!(p.claim("level",0));assert_eq!((p.levels,p.coins),(3,20+30+40));
        assert!(!p.claim("level",0));
    }
    #[test]
    fn no_duplicate_scores_or_spectator_credit(){
        let mut g=Match::new(4);
        let mut s=Season::default();
        let id="0123456789abcdef0123456789abcdef";
        g.starts_in=0;
        g.fighters[0].bot=false;
        g.fighters[1].alive=false;
        s.guests.insert(g.fighters[0].id,id.into());
        s.advance(&mut g);
        s.advance(&mut g);
        assert_eq!(s.players[id].wins,1);
        assert_eq!(s.players[id].rounds,1);
        assert_eq!(s.view(id).0["rank"],1);
        assert!(!s.view(id).0.to_string().contains(id));
    }
}
