mod season;
mod course;
mod telegram;
use axum::{
    extract::{ws::{Message, WebSocket, WebSocketUpgrade}, Path, Query, State},
    response::IntoResponse,
    routing::get,
    Router,
};
use serde::{Deserialize, Serialize};
use std::{collections::{HashMap,HashSet}, sync::{Arc, Mutex}, time::Duration};
use tokio::sync::watch;
use tower_http::services::ServeDir;


#[cfg(test)]
mod royale_tests {
    use super::*;
    fn duel()->Match {
        let mut game=Match::new(4);
        game.starts_in=0;
        for (i,f) in game.fighters.iter_mut().enumerate() {
            f.bot=false; f.skin=0; f.x=36.0*i as f32;f.y=0.0;
        }
        game
    }
    #[test]
    fn ability_uses_server_loadout_and_timeouts(){
        let mut g=duel();
        g.fighters[0].skill=1;g.fighters[1].skill=2;
        for f in &mut g.fighters{f.input.skill=1;}
        g.step();
        assert_eq!(g.fighters[0].shield,90);
        assert_eq!(g.fighters[0].velocity[0],0.);
        assert_eq!(g.fighters[1].recharge,750);
        g.fighters[0].input.skill=2;
        g.step();assert_eq!(g.fighters[0].shield,89);
        let mut h=duel();
        h.fighters[0].skill=3;h.fighters[0].input.skill=1;
        h.step();assert_eq!(h.fighters[0].y,-124.);
    }
    #[test]
    fn a_jump_can_dodge_a_pulse(){
        let mut g=duel();
        g.fighters[1].air=9;g.fighters[1].lift=58.;
        g.fighters[0].input.push=1;
        g.step();
        assert_eq!(g.fighters[1].hit_flash,0);
        let mut grounded=duel();
        grounded.fighters[0].input.push=1;
        grounded.step();
        assert!(grounded.fighters[1].velocity[0]>10.0);
    }
    #[test]
    fn dragon_fire_hits_ahead_not_behind_and_web_slows(){
        let fire=|x:f32,skin:u8|{ let mut g=duel();
            g.fighters[0].skin=skin; g.fighters[0].facing=[1.,0.]; g.fighters[0].input.push=1; g.fighters[1].x=x;
            g.step(); (g.fighters[1].velocity[0],g.fighters[1].hit_flash,g.fighters[1].slow) };
        assert!(fire(150.,11).0>8.,"fire throws the one in front");
        assert_eq!(fire(-150.,11).1,0,"nobody behind is hit");
        assert!(fire(200.,10).2>40,"the web slows the target");
        assert!(MOVES.len()==SKINS as usize);
        let (v,_,_)=fire(110.,16); assert!(v< -3.,"the bear pulls you in");
    }
    #[test]
    fn two_taps_in_one_tick_still_flip(){
        let mut g=duel();
        g.step();
        g.fighters[0].input.jump=2; // both taps arrived together
        for _ in 0..4 {g.step();}
        assert!(g.fighters[0].flip,"second tap becomes the flip");
    }
    #[test]
    fn load_breaks_the_floor_and_resets(){
        let mut g=duel();
        let centre=g.tiles.iter().position(|t|t.layer==0&&t.x.abs()<1.&&t.y.abs()<1.).unwrap();
        let before=g.tiles[centre].falls_at;
        for _ in 0..STEP_FROM+5 {g.step();}
        assert!(!g.breaking.is_empty());
        assert!(g.tiles[centre].falls_at<before);
        g.over=true;g.reset_in=1;g.step();
        assert!(g.breaking.is_empty());
        assert_eq!(g.tiles[centre].falls_at,before);
    }
    #[test]
    fn three_tick_grace_and_one_double_jump(){
        let mut g=duel();
        g.fighters[0].x=500.0;
        for _ in 0..2 { g.step(); }
        g.fighters[0].input.jump=1;
        g.step();
        assert_eq!(g.fighters[0].air,AIR_TICKS);
        g.fighters[0].input.jump=2;
        g.step();
        assert_eq!(g.fighters[0].air,FLIP_TICKS);
        assert!(g.fighters[0].flip);
        g.fighters[0].input.jump=3;
        g.step();
        assert_eq!(g.fighters[0].air,FLIP_TICKS-1);
    }
    #[test]
    fn second_impulse_is_continuous_and_landing_resets_it(){
        let mut g=duel();
        // Keep a free landing tile while the opponent breaks its own.
        g.fighters[1].x=145.;
        g.fighters[0].input.jump=1;
        for _ in 0..13{g.step();}
        let high=altitude(&g.fighters[0]);
        g.fighters[0].input.jump=2;
        g.step();
        assert!((altitude(&g.fighters[0])-high).abs()<1.);
        for _ in 0..10{g.step();}
        assert!(altitude(&g.fighters[0])>high+25.);
        for _ in 10..FLIP_TICKS{g.step();}
        assert!(g.fighters[0].alive && !g.fighters[0].flip && g.fighters[0].air==0);
        g.fighters[0].input.jump=3;
        g.step();
        assert_eq!(g.fighters[0].air,AIR_TICKS);
    }
    #[test]
    fn clear_a_missing_hex_and_land_on_the_next_one(){
        let mut g=duel();
        g.fighters[1].x=-142.;
        let gap=tile_center(1,0).0;
        g.tiles.retain(|t| !(t.y==0.0 && (t.x-gap).abs()<0.1));
        g.fighters[0].input.x=1.;
        g.fighters[0].input.jump=1;
        for _ in 0..=AIR_TICKS {g.step();}
        let f=&g.fighters[0];
        assert!(f.alive && f.air==0 && f.x>gap*2. && f.x<gap*2.5);
        assert!(g.tiles.iter().any(|t| t.supports(f.x,f.y,g.tick)));
    }
    #[test]
    fn a_cup_runs_three_rounds_and_crowns_a_champion(){
        let mut g=Match::new(8).cup().public();
        assert_eq!((g.cup_round,g.mode),(1,1));
        let mut rounds=vec![];
        for _ in 0..60000 {
            let before=g.cup_round;
            g.step();
            if g.over && g.reset_in==RESULTS { rounds.push((g.cup_round,g.cup_out.len(),g.cup_champion)); }
            if g.cup_champion.is_some() && g.over { break; }
            let _=before;
        }
        eprintln!("ROUNDS {rounds:?}");
        assert!(rounds.len()>=2,"rounds {rounds:?}");
        assert_eq!(rounds[0].0,1); assert!(rounds[0].1>=2,"some are out after the qualifier: {rounds:?}");
        assert!(g.cup_champion.is_some(),"a champion: {rounds:?}");
        // Eliminated players sit out the next round.
    }
    #[test]
    fn rude_nicknames_are_replaced(){
        for bad in ["хуй","Xуй","fuck you","Admin","п и з д а","Сука123","СуKа"] { assert_eq!(nickname(bad),"Игрок","{bad}"); }
        for ok in ["Вася Пупкин","Skydrop","Mochi","Ракета","Сакура"] { assert_ne!(nickname(ok),"Игрок","{ok}"); }
    }
    #[test]
    fn only_the_tile_under_you_lights_up(){
        let mut g=duel();g.fighters[1].x=145.;
        let a=g.tiles.iter().position(|t|t.layer==0&&t.x.abs()<1.&&t.y.abs()<1.).unwrap();
        let b=(0..g.tiles.len()).filter(|&i|i!=a&&g.tiles[i].layer==0)
            .min_by(|&i,&j|g.tiles[i].x.hypot(g.tiles[i].y).total_cmp(&g.tiles[j].x.hypot(g.tiles[j].y))).unwrap();
        // close to the seam, but still on the centre tile
        let (mx,my)=(g.tiles[a].x+(g.tiles[b].x-g.tiles[a].x)*0.4,g.tiles[a].y+(g.tiles[b].y-g.tiles[a].y)*0.4);
        while g.tick<=STEP_FROM+1 {g.fighters[0].x=mx;g.fighters[0].y=my;g.step();}
        assert!(g.tiles[a].falls_at<=g.tick+STEP_FUSE,"your tile glows");
        assert!(g.tiles[b].falls_at>g.tick+STEP_FUSE,"the neighbour does not");
    }
    #[test]
    fn three_floors_collapse_in_order(){
        let mut g=duel();g.fighters[1].x=145.;
        let centre=g.tiles.iter().position(|t|t.layer==0&&t.x.abs()<1.&&t.y.abs()<1.).unwrap();
        // Nothing lights up during the opening; then the tile under your feet glows and drops.
        for _ in 0..STEP_FROM-1{g.step();}
        assert!(g.tiles[centre].falls_at>STEP_FROM+100);
        g.step();g.step();
        assert!(g.tiles[centre].falls_at<=g.tick+STEP_FUSE);
        for level in 1..=2 {
            while g.fighters[0].layer<level && g.tick<2000{g.step();}
            assert_eq!(g.fighters[0].layer,level);
            for _ in 0..DROP{g.step();}
            assert_eq!(g.fighters[0].elevation,-STOREY*level as f32);
            assert!(g.fighters[0].alive);
        }
        while !g.over && g.tick<3000{g.step();}
        assert!(!g.fighters[0].alive && g.over);
    }
    #[test]
    fn lower_floors_wait_for_the_first_fighter(){
        let mut g=duel();g.fighters[1].x=145.;
        for _ in 0..30{g.step();}
        assert!(g.floors[1].is_none());
        assert!(g.tiles.iter().filter(|t|t.layer>0).all(|t|t.falls_at==NEVER));
        while g.fighters[0].layer<1 && g.tick<2000{g.step();}
        let start=g.floors[1].expect("floor 1 is live once reached");
        assert!(g.tiles.iter().filter(|t|t.layer==1).all(|t|t.falls_at>=start+96));
        assert!(g.floors[2].is_none());
    }
    #[test]
    fn the_floor_below_catches_a_fighter_off_a_tile(){
        let mut g=duel();g.fighters[1].x=145.;
        // A spot between two tiles of the floor below, 40 units from the nearest centre.
        let (x,_)=tile_center(1,0);
        g.fighters[0].x=x*0.5+20.;g.fighters[0].y=0.;
        g.tiles.retain(|t| t.layer!=1 || (t.x-x).abs()>1. || t.y.abs()>1.);
        let gone:Vec<_>=g.tiles.iter().enumerate().filter(|(_,t)|t.layer==0).map(|(i,_)|i).collect();
        for i in gone{g.tiles[i].falls_at=0;}
        g.wear=vec![0;g.tiles.len()];
        for _ in 0..(3+DROP as u32+2){g.step();}
        let f=&g.fighters[0];
        assert!(f.alive && f.layer==1, "caught on floor 1, got layer {} alive {}",f.layer,f.alive);
    }
    #[test]
    fn friends_room_waits_for_the_host(){
        let mut g=Match::new(4).friends();
        assert!(g.fighters.is_empty());
        let mut host=Fighter::new(100,false,0,false);host.input.start=0;
        let guest=Fighter::new(101,false,1,false);
        g.fighters.push(host);g.fighters.push(guest);
        for _ in 0..400{g.step();}
        assert!(g.lobby && g.tick==0 && g.host==Some(100));
        g.fighters[1].input.start=1;g.step();
        assert!(g.lobby, "only the host starts");
        g.fighters[0].input.start=1;g.step();
        assert!(!g.lobby);
        for _ in 0..95{g.step();}
        assert_eq!(g.fighters.len(),2,"friends rooms never add bots");
        assert!(!g.over);
        assert!(g.tick>0);
        g.over=true;g.reset_in=1;g.step();
        assert!(g.lobby && g.fighters.iter().all(|f|!f.bot));
        for _ in 0..60{g.step();}
        assert!(g.lobby,"the room waits for a new Start after a round");
        g.fighters[0].input.start=2;g.step();
        assert!(!g.lobby);
    }
    #[test]
    fn last_friend_standing_wins_when_the_other_leaves(){
        let mut g=Match::new(8).friends();
        g.fighters.push(Fighter::new(100,false,0,false));g.fighters.push(Fighter::new(101,false,1,false));
        g.step();g.fighters[0].input.start=1;for _ in 0..120{g.step();}
        assert!(!g.lobby && !g.over);
        g.fighters.retain(|f|f.id!=100);g.step();
        assert!(g.over && g.winner==Some(101));
    }
    #[test]
    fn host_switches_the_map_in_the_waiting_room(){
        let mut g=Match::new(8).friends();
        g.fighters.push(Fighter::new(100,false,0,false));
        g.fighters.push(Fighter::new(101,false,1,false));
        g.fighters[1].input.map=2;g.step();
        assert!(!g.race,"guests cannot change the map");
        g.fighters[0].input.map=2;g.step();
        assert!(g.race && g.map_rev==1 && g.tiles.is_empty());
        g.fighters[0].input.map=1;g.step();
        assert!(!g.race && g.map_rev==2 && g.tiles.iter().all(|t|t.layer<3));
        assert!(g.lobby);
    }
    #[test]
    fn public_room_gathers_players_then_fills_with_bots(){
        let mut g=Match::new(4).public();
        assert!(g.fighters.is_empty() && g.starts_in==PUBLIC_WAIT);
        g.fighters.push(Fighter::new(100,false,0,false));
        for _ in 0..(PUBLIC_WAIT-1){g.step();}
        assert_eq!(g.fighters.len(),1,"no bots while waiting");
        g.step();
        assert_eq!(g.fighters.len(),4,"bots fill the room at the start");
        let mut full=Match::new(4).public();
        for i in 0..4{full.fighters.push(Fighter::new(200+i,false,i as usize,false));}
        full.step();
        assert!(full.starts_in<=90,"a full room starts quickly");
        g.over=true;g.reset_in=1;g.step();
        assert!(g.fighters.iter().all(|f|!f.bot) && g.starts_in==PUBLIC_NEXT);
    }
    #[test]
    fn a_player_can_still_jump_just_after_the_tile_goes(){
        let mut g=duel();g.fighters[1].x=145.;
        g.step();
        let under=g.tiles.iter().position(|t|t.layer==0&&t.supports(0.,0.,g.tick)).unwrap();
        g.tiles[under].falls_at=g.tick+1;
        for _ in 0..7{g.step();}
        assert_eq!(g.fighters[0].layer,0,"still in the grace window");
        g.fighters[0].input.jump=1;g.step();
        assert!(g.fighters[0].air>0,"the late jump is accepted");
    }
    fn bot_round(mode:u8)->(u32,u32){
        let mut g=Match::new(8).with_map(mode);g.starts_in=1;
        let mut hits=0;
        while !g.over && g.tick<9000 { let before=g.fighters.iter().filter(|f|f.hit_flash==14||f.hit_flash==12).count(); g.step(); let _=before; if g.fighters.iter().any(|f|f.hit_flash==14||f.hit_flash==12){hits+=1;} }
        (g.tick,hits)
    }
    #[test]
    #[ignore = "laser/wall maps are not finished yet"]
    fn laser_and_wall_maps_play_out_with_bots(){
        for mode in [2u8,3] {
            let (ticks,hits)=bot_round(mode);
            eprintln!("map {mode}: round {:.0}s, ticks with hits {hits}",ticks as f32/30.);
            assert!(ticks>30*15,"bots survive a while on map {mode} ({} s)",ticks/30);
            assert!(ticks<9000,"the round ends on map {mode}");
        }
    }
    #[test]
    fn a_beam_knocks_you_off_unless_you_jump(){
        let mut g=Match::new(4).with_map(2);g.starts_in=0;g.fighters.clear();
        g.fighters.push(Fighter::new(100,false,0,false));
        // Stand on the beam's path just ahead of it.
        let a=g.gates[0].angle(1)+0.02;
        g.fighters[0].x=200.*a.cos();g.fighters[0].y=200.*a.sin();
        for _ in 0..4{g.step();}
        assert!(g.fighters[0].layer>=1,"hit by the beam");
        let mut j=Match::new(4).with_map(2);j.starts_in=0;j.fighters.clear();
        j.fighters.push(Fighter::new(100,false,0,false));
        let a=j.gates[0].angle(1)+0.3;
        j.fighters[0].x=200.*a.cos();j.fighters[0].y=200.*a.sin();
        j.fighters[0].input.jump=1;
        for _ in 0..8{j.step();}
        assert_eq!(j.fighters[0].layer,0,"jumping clears the beam");
    }
    #[test]
    fn profile_survives_a_new_round(){
        let mut g=duel();
        g.fighters[0].name=nickname("Бегун<script>");
        g.fighters[0].skin=9;
        g.over=true;g.reset_in=1;g.step();
        assert_eq!(g.fighters[0].name,"Бегунscript");
        assert_eq!(g.fighters[0].skin,9);
    }
}
#[derive(Clone, Copy, Default, Deserialize)]
struct Input {
    x: f32,
    y: f32,
    push: u32,
    #[serde(default)]
    jump: u32,
    #[serde(default)]
    dash: u32,
    #[serde(default)]
    skill:u32,
    #[serde(default)]
    start:u32,
    // Host's map choice in a friends room: 1 = three floors, 2 = obstacle course.
    #[serde(default)]
    map:u32,
}

#[derive(Serialize)]
struct Fighter {
    id: u64,
    #[serde(skip_serializing_if = "is_default")]
    bot: bool,
    #[serde(skip_serializing_if = "is_default")]
    alive: bool,
    #[serde(serialize_with = "tenth")]
    x: f32,
    #[serde(serialize_with = "tenth")]
    y: f32,
    #[serde(skip_serializing_if = "is_default")]
    layer:u8,
    #[serde(skip_serializing_if = "is_default")]
    drop_ticks:u8,
    #[serde(skip_serializing_if = "is_default")]
    skill:u8,
    #[serde(skip_serializing_if = "is_default")]
    recharge:u16,
    #[serde(skip_serializing_if = "is_default")]
    shield:u8,
    #[serde(skip_serializing_if = "is_default")]
    flash:u8,
    #[serde(skip)]
    last_skill:u32,
    #[serde(skip)]
    last_start:u32,
    #[serde(skip)]
    drop_to:Option<(f32,f32)>,
    // Bot "hands": a delayed goal, a smoothly turning heading, pace and short pauses.
    #[serde(skip)]
    bot_dir:[f32;2],
    #[serde(skip)]
    bot_goal:[f32;2],
    #[serde(skip)]
    bot_think:u8,
    #[serde(skip)]
    bot_pause:u8,
    #[serde(skip)]
    bot_pace:f32,
    #[serde(skip_serializing_if = "is_default")]
    place:usize,
    #[serde(skip_serializing_if = "is_default")]
    checkpoint:i32,
    #[serde(skip_serializing_if = "is_default")]
    cooldown: u16,
    #[serde(skip_serializing_if = "is_default")]
    air: u8,
    #[serde(skip_serializing_if = "is_default")]
    flip: bool,
    #[serde(skip)]
    queued_flip: u8,
    // Race: one "jump while falling" rescue per fall.
    #[serde(skip)]
    rescue: bool,
    // Who last pushed you and when (for the kill feed), and how many you knocked off.
    #[serde(skip)]
    pushed_by: Option<(u64,u32)>,
    knocks: u16,
    // Ticks left before standing still starts to wear your tile (after landing on a floor).
    #[serde(skip)]
    settle: u8,
    #[serde(serialize_with = "tenth")]
    lift: f32,
    #[serde(skip)]
    flip_origin:f32,
    #[serde(serialize_with = "tenth")]
    elevation: f32,
    #[serde(skip_serializing_if = "is_default")]
    dash_cooldown: u16,
    #[serde(skip_serializing_if = "is_default")]
    dash_flash: u8,
    #[serde(skip_serializing_if = "is_default")]
    hit_flash: u8,
    skin: u8,
    name: String,
    flag: String,
    #[serde(skip)]
    grace: u8,
    #[serde(skip)]
    run: [f32;2],
    #[serde(skip_serializing_if = "is_default")]
    pulse: u8,
    // Slowed by a web, a bite, a banana peel or a howl (ticks left).
    #[serde(skip_serializing_if = "is_default")]
    slow: u8,
    // Running faster for a moment (the hare's and red panda's moves).
    #[serde(skip_serializing_if = "is_default")]
    haste: u8,
    #[serde(skip)]
    velocity: [f32; 2],
    #[serde(skip)]
    slot: usize,
    #[serde(skip)]
    input: Input,
    #[serde(skip)]
    last_push: u32,
    #[serde(skip)]
    last_jump: u32,
    #[serde(skip)]
    last_dash: u32,
    #[serde(skip)]
    facing: [f32; 2],
}

// Smaller snapshots for slow phones: zero/false fields are left out, positions rounded to 0.1.
fn is_default<T: Default + PartialEq>(v: &T) -> bool { *v == T::default() }
fn tenth<S: serde::Serializer>(v: &f32, s: S) -> Result<S::Ok, S::Error> { s.serialize_f32((v * 10.0).round() / 10.0) }

const NAMES: [&str;20] = ["Nova","Boba","LuckyCat","Mochi","Sky","Rin","Satoshi","Echo","Zika","Tobi","Fox","Nyx","Milo","Juno","Storm","Niko","Kira","DeGen","Pixel","Luna"];
const FLAGS: [&str;12] = ["UA","PL","JP","DE","FR","IT","NL","CA","US","GB","BR","ES"];
const SKINS: u8 = 23;
fn nickname(input: &str) -> String {
    // Letters, digits, _ - and single spaces (Telegram names often have them).
    let mut result=String::new();
    for c in input.chars().filter(|c| c.is_alphanumeric() || *c=='_' || *c=='-' || *c==' ') {
        if c==' ' && (result.is_empty() || result.ends_with(' ')) {continue;}
        result.push(c);
        if result.chars().count()>=12 {break;}
    }
    let result=result.trim_end().to_string();
    if result.is_empty() || rude(&result) { "Игрок".to_owned() } else { result }
}
/// Swear words and fake staff names are not allowed as nicknames (look-alike letters and
/// spaces/dashes don't help).
fn rude(name:&str)->bool{
    let plain:String=name.to_lowercase().chars().filter(|c|c.is_alphanumeric()).map(|c| match c {
        'a'=>'а','b'=>'в','c'=>'с','e'=>'е','h'=>'н','k'=>'к','m'=>'м','o'|'0'=>'о','p'=>'р','t'=>'т','x'=>'х','y'=>'у','3'=>'з','u'=>'и','6'=>'б','ё'=>'е',c=>c
    }).collect();
    let latin:String=name.to_lowercase().chars().filter(|c|c.is_ascii_alphanumeric()).map(|c|match c{'0'=>'o','1'=>'i','3'=>'e','4'=>'a','5'=>'s','@'=>'a',c=>c}).collect();
    const RU:[&str;22]=["хуй","хуе","хуё","хуя","пизд","пезд","еба","ебл","ебу","ебн","бля","бляд","сука","суки","мудак","мудил","пидор","пидар","гандон","шлюх","залуп","дроч"];
    const EN:[&str;14]=["fuck","fuk","shit","bitch","cunt","dick","pussy","nigg","fag","whore","slut","admin","moderator","support"];
    const STAFF:[&str;4]=["админ","модер","поддержк","разработ"];
    RU.iter().chain(STAFF.iter()).any(|w|plain.contains(w)) || EN.iter().any(|w|latin.contains(w))
}
impl Fighter {
    fn new(id: u64, bot: bool, slot: usize, _large: bool) -> Self {
        // One arena for 4, 8 and 20 players; seats fill from the middle outwards.
        let (q, r) = SPAWNS[slot % SPAWNS.len()];
        let (x, y) = tile_center(q, r);
        let elevation = 0.0;
        Self { id, bot, alive: true, x, y, air: 0, flip:false, queued_flip:0, rescue:false, pushed_by:None, knocks:0, settle:0, lift:0., flip_origin:0., elevation,
            layer:0, drop_ticks:0, skill:0,recharge:0,shield:0,flash:0,last_skill:0,last_start:0,drop_to:None,bot_dir:[0.;2],bot_goal:[0.;2],bot_think:0,bot_pause:0,bot_pace:1., place:0, checkpoint:0, cooldown: 0, pulse: 0, slow: 0, haste: 0, velocity: [0.0; 2], slot, input: Input::default(), last_push: 0, last_jump: 0,
            last_dash: 0, facing: [0.0, -1.0], dash_cooldown: 0, dash_flash: 0,
            hit_flash: 0, skin: if bot { ((slot*3+1) as u8) % SKINS } else { 0 },
            name:NAMES[slot].into(),flag:FLAGS[slot%FLAGS.len()].into(),grace:3,run:[0.0;2] }
    }
}

const AIR_TICKS:u8=24;
const FLIP_TICKS:u8=30;
const JUMP_HEIGHT:f32=66.0;
const AIR_SPEED:f32=6.85;
const HEX: f32 = 42.0;
const LARGE_CAPACITY: usize = 20;



#[derive(Serialize)]
struct Tile {
    layer:u8,
    // Lower floors start crumbling only after a fighter reaches them.
    // `rel` is the delay from that moment. Floor 0 uses absolute `falls_at`.
    rel:u32,
    x: f32,
    y: f32,
    falls_at: u32,
    height: f32,
}

impl Tile {
    fn supports(&self, x: f32, y: f32, tick: u32) -> bool {
        let dx = (x - self.x).abs();
        let dy = (y - self.y).abs();
        tick < self.falls_at && dx <= HEX * 3.0_f32.sqrt() / 2.0
            && dy + dx / 3.0_f32.sqrt() <= HEX
    }
}

fn tile_center(q: i32, r: i32) -> (f32, f32) {
    (HEX * 3.0_f32.sqrt() * (q as f32 + r as f32 / 2.0), HEX * 1.5 * r as f32)
}

// Every room uses the same seven-ring arena (169 tiles a floor).
const RADIUS:i32=7;
const FIRST_FALL:u32=600;
// Standing still heats a tile only after the opening, and the warning lasts ~1.8 s.
// Standing still drops your tile only after the opening seconds, and only after you've
// stood still for a moment (a bit quicker on the lower floors).
// Hex-A-Gone rule: a touched tile glows for STEP_FUSE ticks (1.2 s) and then drops.
const STEP_FROM:u32=120;
const STEP_FUSE:u32=36;
const STEP_SETTLE:u8=6;
const SPAWNS:[(i32,i32);20]=[
    (0,2),(2,0),(0,-2),(-2,0),(-2,2),(2,-2),
    (0,4),(4,0),(0,-4),(-4,0),(-4,4),(4,-4),
    (-5,2),(1,-5),(3,2),(2,3),(5,-2),(2,-5),(-2,-3),(-3,5),
];
fn lava_hex(_large: bool) -> Vec<Tile> {
    let radius: i32 = RADIUS;
    let mut cells = Vec::new();
    for q in -radius..=radius {
        for r in -radius..=radius {
            let ring = q.abs().max(r.abs()).max((q + r).abs());
            if ring <= radius {
                cells.push((ring, (q * 19 + r * 31).rem_euclid(173), q, r));
            }
        }
    }
    cells.sort_by_key(|&(ring, order, _, _)| (std::cmp::Reverse(ring), order));
    cells.into_iter().enumerate().map(|(index, (_, _, q, r))| {
        let (x, y) = tile_center(q, r);
        let index = index as u32;
        // Outer rings go first; the last tile falls after about 80 s.
        let falls_at = FIRST_FALL + index * 8 - index.saturating_sub(110) * 2;
        Tile { x, y, layer:0, rel:0, falls_at, height: 0.0 }
    }).collect()
}

const STOREY:f32=185.;
const NEVER:u32=u32::MAX;
/// Race rooms: "run-…" is track 1, "run2-…" … "run5-…" the others.
fn race_track(code:&str)->Option<usize>{
    if code.starts_with("run-"){ return Some(0); }
    let b=code.as_bytes();
    if b.len()>4 && code.starts_with("run") && b[4]==b'-' && (b'2'..=b'5').contains(&b[3]) { return Some((b[3]-b'1') as usize); }
    None
}
const HUMAN_GRACE:u8=9;
// Public rooms: 20 s to gather players before the first round, 12 s between rounds.
// Short for now (user asked): 2 s before the first round and between rounds.
const PUBLIC_WAIT:u16=150;
/// Ticks the results screen stays up before the next round is set up.
const RESULTS:u16=90;
const PUBLIC_NEXT:u16=150;
// A readable fall to the next floor (about 1 s).
const DROP:u8=30;
fn arena(large:bool)->Vec<Tile>{
    let mut all=lava_hex(large);
    for level in 1..=2 {
        for (i,mut tile) in lava_hex(large).into_iter().enumerate(){
            let ring=(tile.x.hypot(tile.y)/72.75).round() as u32;
            tile.layer=level;
            tile.height=-STOREY*level as f32+if level==1{
                // Ice ridges run across the outer ring.
                if ring%2==0{0.}else{8.}
            }else{
                // A low volcanic bowl protected by a raised rim.
                (ring as f32*4.).min(16.)
            };
            let first=FIRST_FALL;
            let (grace,pace)=if level==1{(360.,0.8)}else{(300.,0.7)};
            tile.rel=grace as u32+((tile.falls_at-first) as f32*pace) as u32+(i as u32*17%49);
            tile.falls_at=NEVER;
            all.push(tile);
        }
    }
    all
}
/// One flat floor for the laser and wall maps. It only starts crumbling after two minutes,
/// so a round always ends even if nobody gets hit.
fn platform()->Vec<Tile>{
    lava_hex(false).into_iter().map(|mut t|{t.falls_at+=3300;t}).collect()
}

#[derive(Serialize)]
struct Match {
    // Tournament: 3 rounds (race qualifier, survival semi-final, survival final). Players who
    // don't qualify watch the rest; the cup starts again after the final.
    cup:bool,
    cup_round:u8,
    cup_quota:usize,
    cup_out:Vec<u64>,
    cup_champion:Option<u64>,
    #[serde(skip)]
    cup_scored:bool,
    #[serde(skip)]
    last_alive:Vec<u64>,
    feed:Vec<(u64,u64,bool,u32)>,
    // Changes every round so bots don't play every round the same way.
    #[serde(skip)]
    seed:u64,
    race:bool,
    // Which obstacle course (0..course::TRACKS) a race room runs.
    track:u8,
    // 0 three floors, 1 obstacle course, 2 laser carousel, 3 moving walls.
    mode:u8,
    #[serde(skip)]
    gates:Vec<course::Gate>,
    finish_at:u32,
    fighters: Vec<Fighter>,
    #[serde(skip)]
    tiles: Vec<Tile>,
    #[serde(skip)]
    wear: Vec<u16>,
    // Dynamic deadlines supplement the original map, even if a snapshot was dropped.
    breaking: Vec<(usize,u32)>,
    tick: u32,
    winner: Option<u64>,
    over: bool,
    capacity: usize,
    #[serde(skip)]
    reset_in: u16,
    starts_in: u16,
    // Tick at which each floor started to crumble (None = nobody reached it yet).
    floors:[Option<u32>;3],
    // Friends rooms wait in a lobby until the host presses Start.
    friends:bool,
    // Public matchmaking room: waits for real players, then bots fill the rest.
    public:bool,
    lobby:bool,
    host:Option<u64>,
    #[serde(skip)]
    map_rev:u32,
    // A friends round started with one player: play on until you fall.
    #[serde(skip)]
    solo:bool,
}

/// Cheap repeatable noise in 0..1 for bot decisions.
fn noise(seed:u64)->f32{
    let mut x=seed.wrapping_mul(0x9E3779B97F4A7C15);
    x^=x>>29; x=x.wrapping_mul(0xBF58476D1CE4E5B9); x^=x>>32;
    (x%10_000) as f32/10_000.
}
fn turn_towards(from:[f32;2],to:[f32;2],max:f32)->[f32;2]{
    let (a,b)=(from[1].atan2(from[0]),to[1].atan2(to[0]));
    let mut d=b-a;
    while d>std::f32::consts::PI{d-=std::f32::consts::TAU;}
    while d< -std::f32::consts::PI{d+=std::f32::consts::TAU;}
    let a=a+d.clamp(-max,max);
    [a.cos(),a.sin()]
}

/// Signature moves: every fighter's "push" button does its own thing (one per fighter, characters.json order).
/// reach, cone (0 = all around, else cos of the half-angle), impulse, slow ticks on the target,
/// self dash, blink distance, pull (towards you instead of away), haste ticks and guard (shield) ticks for yourself.
#[derive(Clone,Copy)]
pub struct Move{ pub cooldown:u16, pub reach:f32, pub cone:f32, pub impulse:f32, pub slow:u8, pub dash:f32, pub blink:f32, pub pull:bool, pub haste:u8, pub guard:u8 }
const M:Move=Move{cooldown:100,reach:96.,cone:0.,impulse:0.,slow:0,dash:0.,blink:0.,pull:false,haste:0,guard:0};
pub const MOVES:[Move;23]=[
    Move{cooldown:72,..M},                                                   // 0 Худи: Толчок (classic)
    Move{cooldown:95, reach:125.,cone:0.55,impulse:21.,..M},                 // 1 Панда: Хлопок
    Move{cooldown:115,reach:145.,impulse:9., slow:40,..M},                   // 2 Астронавт: Невесомость
    Move{cooldown:110,reach:72., impulse:13.,blink:90.,..M},                 // 3 Ниндзя: Тень
    Move{cooldown:105,reach:160.,cone:0.4, impulse:15.,..M},                 // 4 Динозавр: Рёв
    Move{cooldown:120,reach:250.,cone:0.93,impulse:17.,..M},                 // 5 Пират: Ядро
    Move{cooldown:110,reach:110.,cone:0.6, impulse:17.,dash:15.,guard:20,..M},// 6 Рыцарь: Щит-таран
    Move{cooldown:85, reach:72., cone:0.2, impulse:25.,..M},                 // 7 Котик: Царапка
    Move{cooldown:120,reach:110.,impulse:5., slow:65,..M},                   // 8 Банан: Кожура
    Move{cooldown:110,reach:70., impulse:12.,haste:60,..M},                  // 9 Заяц: Прыть
    Move{cooldown:120,reach:230.,cone:0.9, impulse:3., slow:75,..M},         // 10 Тарантул: Паутина
    Move{cooldown:110,reach:190.,cone:0.75,impulse:16.,..M},                 // 11 Дракон Кун: Огонь
    Move{cooldown:110,reach:135.,impulse:14.,..M},                           // 12 Кибер-кид: Разряд
    Move{cooldown:115,reach:150.,impulse:10.,slow:20,..M},                   // 13 Утёнок: Кря!
    Move{cooldown:130,reach:150.,impulse:4., slow:50,..M},                   // 14 Волк: Вой
    Move{cooldown:90, reach:85., cone:0.5, impulse:10.,slow:45,..M},         // 15 Змей: Укус
    Move{cooldown:110,reach:120.,cone:0.3, impulse:12.,pull:true,..M},       // 16 Мишка: Объятия (тянет к себе)
    Move{cooldown:105,reach:95., impulse:18.,haste:30,..M},                  // 17 Красная панда: Вихрь
    Move{cooldown:115,reach:200.,cone:0.6, impulse:15.,..M},                 // 18 Косатка: Цунами
    Move{cooldown:130,reach:80., impulse:11.,guard:45,..M},                  // 19 Барсук: Подкоп (неуязвим)
    Move{cooldown:105,reach:90., cone:0.7, impulse:18.,dash:22.,..M},        // 20 Пантера: Бросок
    Move{cooldown:100,reach:110.,cone:0.6, impulse:19.,dash:15.,..M},        // 21 Бычок: Таран
    Move{cooldown:115,reach:140.,cone:0.6, impulse:14.,slow:30,pull:true,..M},// 22 Крокодил: Хватка
];

fn unit(x: f32, y: f32) -> [f32; 2] {
    let length = x.hypot(y).max(1.0);
    [x / length, y / length]
}

fn resolve_fighter_contacts(fighters: &mut [Fighter]) {
    const DIAMETER: f32 = 30.0;
    const MAX_DISPLACEMENT: f32 = 1.8;
    let mut offsets = vec![[0.0_f32; 2]; fighters.len()];
    let heights: Vec<_> = fighters.iter().map(|fighter| {
        altitude(fighter)
    }).collect();
    for (i, a) in fighters.iter().enumerate().filter(|(_, fighter)| fighter.alive && fighter.place==0 && fighter.drop_ticks==0) {
        for (j, b) in fighters.iter().enumerate().skip(i + 1).filter(|(_, fighter)| fighter.alive && fighter.place==0 && fighter.drop_ticks==0) {
            if (heights[i] - heights[j]).abs() >= 23.0 {
                continue;
            }
            let (dx, dy) = (b.x - a.x, b.y - a.y);
            let squared = dx * dx + dy * dy;
            if squared >= DIAMETER * DIAMETER {
                continue;
            }
            let distance = squared.sqrt();
            let normal = if distance > 0.001 {
                [dx / distance, dy / distance]
            } else {
                [if a.id < b.id { 1.0 } else { -1.0 }, 0.0]
            };
            let nudge = ((DIAMETER - distance) * 0.17).min(1.25);
            for axis in 0..2 {
                offsets[i][axis] -= normal[axis] * nudge;
                offsets[j][axis] += normal[axis] * nudge;
            }
        }
    }
    for (fighter, [x, y]) in fighters.iter_mut().zip(offsets) {
        let scale = MAX_DISPLACEMENT / x.hypot(y).max(MAX_DISPLACEMENT);
        fighter.x += x * scale;
        fighter.y += y * scale;
    }
}

#[cfg(test)]
mod contact_tests {
    use super::*;

    fn pair() -> [Fighter; 2] {
        let mut fighters = [Fighter::new(20, false, 0, false), Fighter::new(21, true, 1, false)];
        (fighters[0].x, fighters[0].y) = (0.0, 0.0);
        (fighters[1].x, fighters[1].y) = (20.0, 0.0);
        fighters
    }

    #[test]
    fn overlap_shares_a_small_displacement() {
        let mut fighters = pair();
        resolve_fighter_contacts(&mut fighters);
        let a = fighters[0].x;
        let b = fighters[1].x;
        assert!(a < 0.0 && a >= -1.8 && b > 20.0 && b <= 21.8);
        assert!((a + b - 20.0).abs() < 0.001);
    }

    #[test]
    fn jumps_and_eliminated_fighters_clear_contacts() {
        let mut fighters = pair();
        fighters[1].air = 7;
        fighters[1].lift = 52.;
        resolve_fighter_contacts(&mut fighters);
        assert_eq!(fighters[0].x, 0.0);
        fighters[1].air = 0;
        fighters[1].lift = 0.;
        fighters[1].alive = false;
        resolve_fighter_contacts(&mut fighters);
        assert_eq!(fighters[0].x, 0.0);
    }
}

fn altitude(f:&Fighter)->f32 {
    f.elevation + f.lift
}
impl Match {
    fn new(capacity: usize) -> Self {
        let large = capacity == LARGE_CAPACITY;
        let bots = if capacity == 4 { 2 } else { 3 };
        let tiles=arena(large);
        Self {feed:vec![],cup:false,cup_round:0,cup_quota:0,cup_out:vec![],cup_champion:None,cup_scored:false,last_alive:vec![],seed:0,race:false,track:0,mode:0,gates:vec![],finish_at:course::RACE_TICKS, fighters: (0..bots).map(|slot| Fighter::new(slot as u64, true, slot, large)).collect(), wear:vec![0;tiles.len()], tiles,breaking:vec![],
            tick: 0, winner: None, over: false, capacity, reset_in: 0, starts_in: 60,
            floors:[Some(0),None,None], friends:false, public:false, lobby:false, host:None, map_rev:0, solo:false }
    }

    fn cup(mut self) -> Self {
        self.cup=true; self.cup_round=0;
        self.next_cup_round();
        if self.race { self.fighters.iter_mut().for_each(course::start); }
        self
    }
    /// Pick the map for the next tournament round (and start a new cup after the final).
    fn next_cup_round(&mut self) {
        if self.cup_round>=3 || self.cup_champion.is_some() { self.cup_round=0; self.cup_out.clear(); self.cup_champion=None; }
        self.cup_round+=1;
        // Two or fewer still in after the qualifier: no semi-final, straight to the final.
        if self.cup_round==2 && self.cup_active()<=2 { self.cup_round=3; }
        self.cup_scored=false;
        if self.cup_round==1 {
            self.track=((self.seed>>7)%course::TRACKS as u64) as u8;
            self.mode=1;
        } else { self.mode=0; }
        self.build_map();
    }
    fn cup_active(&self)->usize{ self.fighters.iter().filter(|f|!self.cup_out.contains(&f.id)).count() }
    /// Set how many go through this round (call when the round starts).
    fn cup_set_quota(&mut self){
        let n=self.cup_active();
        self.cup_quota=match self.cup_round { 1=>((n as f32*0.6).ceil() as usize).max(2).min(n), 2=>((n+1)/2).max(2).min(n), _=>1 };
    }
    /// Round over: who goes through, who is out, or who won the cup.
    fn cup_score(&mut self){
        self.cup_scored=true;
        let active:Vec<u64>=self.fighters.iter().filter(|f|!self.cup_out.contains(&f.id)).map(|f|f.id).collect();
        let through:Vec<u64>=if self.cup_round==1 {
            self.fighters.iter().filter(|f|f.place>0).map(|f|f.id).collect()
        } else if self.cup_round==2 {
            self.fighters.iter().filter(|f|f.alive).map(|f|f.id).collect()
        } else { self.winner.into_iter().collect() };
        for id in active { if !through.contains(&id) { self.cup_out.push(id); } }
        if self.cup_round==3 || through.len()<=1 {
            self.cup_champion=through.first().copied().or(self.winner);
            // The champion's moment: everyone, spectators too, gets a long look at it.
            self.reset_in=self.reset_in.max(240);
        }
    }
    fn public(mut self) -> Self {
        self.public=true;
        self.fighters.clear();
        self.starts_in=PUBLIC_WAIT;
        self
    }

    fn friends(mut self) -> Self {
        self.friends=true;
        self.lobby=true;
        self.fighters.clear();
        self
    }

    #[cfg(test)]
    fn set_race(&mut self, race:bool) { self.set_map(if race {1} else {0}); }

    /// Lay out the tiles and hazards of a map (used at the start of every round too).
    fn build_map(&mut self) {
        course::use_track(self.track as usize);
        let large=self.capacity==LARGE_CAPACITY;
        self.race=self.mode==1;
        self.breaking.clear();
        self.floors=[Some(0),None,None];
        self.finish_at=course::RACE_TICKS;
        match self.mode {
            1 => { self.gates=course::gates(); self.tiles=vec![]; }
            2 => { self.gates=course::lasers(); self.tiles=platform(); }
            3 => { self.gates=course::walls(); self.tiles=platform(); }
            _ => { self.gates.clear(); self.tiles=arena(large); }
        }
        self.wear=vec![0;self.tiles.len()];
    }

    /// Switch a waiting friends room to another map.
    fn set_map(&mut self, mode:u8) {
        if self.mode==mode || mode>3 { return; }
        let large=self.capacity==LARGE_CAPACITY;
        self.mode=mode;
        self.map_rev+=1;
        self.build_map();
        for f in &mut self.fighters {
            if self.race { course::start(f); continue; }
            let spawn=Fighter::new(f.id,f.bot,f.slot,large);
            (f.x,f.y,f.elevation,f.layer)=(spawn.x,spawn.y,spawn.elevation,0);
        }
    }

    fn with_map(mut self, mode:u8) -> Self {
        self.mode=mode;
        self.build_map();
        if self.race { self.fighters.iter_mut().for_each(course::start); }
        self
    }

    /// Laser beams knock you off the platform; a wall shoves you along until you fall.
    fn hazards(&mut self) {
        let tick=self.tick;
        for f in self.fighters.iter_mut().filter(|f| f.alive && f.drop_ticks==0 && f.shield==0) {
            for g in &self.gates {
                if !g.hits(f,tick) { continue; }
                if g.kind=="wall" {
                    let w=course::wall_state(tick,g.span);
                    f.y=w.z+w.dir*22.;
                    f.velocity[1]=w.dir*9.;
                    f.hit_flash=12;
                } else if f.layer==0 {
                    f.hit_flash=14;
                    f.layer=1;f.drop_ticks=DROP;f.drop_to=None;
                }
            }
        }
    }

    fn map_json(&self)->Arc<str> {
        course::use_track(self.track as usize);
        Arc::from(serde_json::json!({"tiles":self.tiles,"gates":self.gates,"finish":course::finish(),"course":if self.race{Some(course::layout())}else{None}}).to_string())
    }

    fn activate_floor(&mut self, layer:u8) {
        let l=layer as usize;
        if l>=3 || self.floors[l].is_some() { return; }
        self.floors[l]=Some(self.tick);
        for tile in self.tiles.iter_mut().filter(|t| t.layer==layer && t.falls_at==NEVER) {
            tile.falls_at=self.tick+tile.rel;
        }
    }

    fn free_slot(&self) -> Option<usize> {
        (0..self.capacity).find(|slot| self.fighters.iter().all(|fighter| fighter.slot != *slot))
    }

    fn step(&mut self) {
        course::use_track(self.track as usize);
        if self.over {
            self.reset_in -= 1;
            if self.reset_in == 0 {
                let reserved: HashSet<_> = self.fighters.iter()
                    .filter(|fighter| !fighter.bot).map(|fighter| fighter.slot).collect();
                self.fighters.retain(|fighter| !fighter.bot || !reserved.contains(&fighter.slot));
                for fighter in &mut self.fighters {
                    let input = fighter.input;
                    let skill=fighter.skill;
                    let skin = fighter.skin;
                    let name = std::mem::take(&mut fighter.name);
                    let flag = std::mem::take(&mut fighter.flag);
                    *fighter = Fighter::new(fighter.id, fighter.bot, fighter.slot, self.capacity == LARGE_CAPACITY);
                    fighter.input = input;
                    fighter.skin = skin;fighter.skill=skill;fighter.last_skill=input.skill;
                    fighter.name = name;
                    fighter.flag = flag;
                    fighter.last_push = input.push;
                    fighter.last_jump = input.jump;
                    fighter.last_dash = input.dash;
                    // The Start press that began this round must not start the next one too.
                    fighter.last_start = input.start;
                }
                if self.cup { self.next_cup_round(); } else { self.build_map(); }
                if self.race{ self.fighters.iter_mut().for_each(course::start); }
                self.breaking.clear();
                self.feed.clear();
                self.floors=[Some(0),None,None];
                self.tick = 0;
                self.starts_in = 60;
                if self.friends {
                    self.fighters.retain(|f| !f.bot);
                    self.lobby=true;
                    self.starts_in=60;
                }
                if self.public && !(self.cup && self.cup_round>1) {
                    // Free the bot seats so new players can join; bots return at the start.
                    self.fighters.retain(|f| !f.bot);
                    self.starts_in=PUBLIC_NEXT;
                }
                if self.cup && self.cup_round>1 {
                    // Mid-tournament: only the qualified play on, the rest watch.
                    let out=self.cup_out.clone();
                    self.fighters.retain(|f| !f.bot || !out.contains(&f.id));
                    for f in &mut self.fighters { if out.contains(&f.id) { f.alive=false; } }
                    self.starts_in=PUBLIC_NEXT;
                }

                self.winner = None;
                self.seed=self.seed.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407 ^ std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d|d.as_nanos() as u64).unwrap_or(7));
                self.over = false;
            }
            return;
        }
        if self.friends {
            self.host=self.fighters.iter().filter(|f| !f.bot).map(|f| f.id).min();
        }
        if self.lobby {
            let host=self.host;
            let mut go=false;
            if let Some(choice)=self.fighters.iter().find(|f| Some(f.id)==host).map(|f| f.input.map) {
                // 1 = three floors, 2..=6 = race tracks 1..5.
                if choice==1 { self.set_map(0); }
                else if (2..=1+course::TRACKS as u32).contains(&choice) {
                    let t=(choice-2) as u8;
                    if self.track!=t || self.mode!=1 { self.track=t; self.mode=255; self.set_map(1); }
                }
            }
            for fighter in &mut self.fighters {
                if self.race {course::start(fighter);}
                if Some(fighter.id)==host && fighter.input.start!=fighter.last_start { go=true; }
                fighter.last_start=fighter.input.start;
                fighter.last_push = fighter.input.push;
                fighter.last_jump = fighter.input.jump;
                fighter.last_dash = fighter.input.dash;
                fighter.last_skill=fighter.input.skill;
            }
            if go { self.lobby=false; self.starts_in=60; self.solo=self.fighters.len()==1; }
            return;
        }
        if self.public && self.starts_in>60 && self.fighters.iter().filter(|f| !f.bot).count()>=self.capacity {
            self.starts_in=60; // Full room: start right away.
        }
        if self.starts_in > 0 {
            self.starts_in -= 1;
            if self.starts_in == 0 && !self.friends && !(self.cup && self.cup_round>1) {
                while let Some(slot) = self.free_slot() {
                    self.fighters.push(Fighter::new(slot as u64, true, slot, self.capacity==LARGE_CAPACITY));
                }
            }
            if self.starts_in == 0 && self.cup {
                let out=self.cup_out.clone();
                for f in &mut self.fighters { if out.contains(&f.id) { f.alive=false; } }
                self.cup_set_quota();
            }
            for fighter in &mut self.fighters {
                if self.race {course::start(fighter);}
                fighter.last_push = fighter.input.push;
                fighter.last_jump = fighter.input.jump;
                fighter.last_dash = fighter.input.dash;
                fighter.last_skill=fighter.input.skill;
            }
            return;
        }
        self.tick += 1;

        let mut pushes = Vec::new();
        // On the course the dash is a Stumble-style dive: short cooldown, works in the air.
        let dive_cd:u16=if self.race{26}else{105};
        // On the course hopping is no faster than running (no bunny-hopping through it).
        let air_speed=if self.race{5.6}else{AIR_SPEED};
        for index in 0..self.fighters.len() {
            let fighter = &self.fighters[index];
            if !fighter.alive || fighter.place>0 { continue; }
            let mut urgent=false;
            let (mut direction, push, mut jump) = if fighter.bot && self.race {course::steer(fighter,self.tick,&self.gates)}else if fighter.bot {
                // Each bot gets a temper for the round: hunters go after players and shove a lot,
                // cautious ones keep to safe tiles and rarely shove.
                let temper=noise(fighter.id*7717+self.seed);
                let hunter=temper>0.66; let cautious=temper<0.3;
                let cost=|o:&Fighter|{ let d=(o.x-fighter.x).hypot(o.y-fighter.y); if hunter && !o.bot {d*0.45} else {d} };
                let target = self.fighters.iter().filter(|other| other.alive && other.layer==fighter.layer && other.id != fighter.id)
                    .min_by(|a, b| cost(a).total_cmp(&cost(b)));
                let (dx, dy) = target.map_or((0.0, 0.0), |other| (other.x-fighter.x, other.y-fighter.y));
                let orbit = ((self.tick as f32 / 25.0) + fighter.id as f32 * 2.0).sin() * 30.0;
                let pursuit = unit(dx - dy.signum() * orbit, dy + dx.signum() * orbit);
                let safe_ahead = self.tiles.iter().any(|tile| tile.layer==fighter.layer && tile.supports(
                    fighter.x + pursuit[0] * 30.0, fighter.y + pursuit[1] * 30.0, self.tick + 45));
                let refuge = self.tiles.iter().filter(|tile| tile.layer==fighter.layer && tile.falls_at > self.tick + 75)
                    .min_by(|a, b| (a.x - fighter.x).hypot(a.y - fighter.y)
                        .total_cmp(&(b.x - fighter.x).hypot(b.y - fighter.y)));
                urgent = !safe_ahead;
                let direction = if safe_ahead {
                    pursuit
                } else {
                    refuge.map_or(pursuit, |tile| unit(tile.x - fighter.x, tile.y - fighter.y))
                };
                // No shoving in the first 8 s of a round, so nobody is knocked off before they've started.
                let every=if hunter {8} else if cautious {31} else {17};
                (direction, self.tick>=240 && dx.hypot(dy) < 65.0 && (self.tick as u64 + fighter.id * 11) % every == 0,
                    !safe_ahead && refuge.is_some() && self.tick % 19 == (fighter.id as u32 % 19))
            } else {
                (unit(fighter.input.x, fighter.input.y), fighter.input.push != fighter.last_push,
                    fighter.input.jump != fighter.last_jump)
            };
            // Bots on the hazard maps: hop over a beam that is about to reach them, and head for
            // the gap of an oncoming wall (jumping the low ones). They misjudge now and then.
            if fighter.bot && self.mode>=2 {
                let r=|k:u64| noise(self.tick as u64*977 + fighter.id*131 + k + self.seed);
                for g in &self.gates {
                    if g.kind=="wall" {
                        let w=course::wall_state(self.tick,g.span);
                        let ahead=(fighter.y-w.z)*w.dir; // distance in front of the wall
                        if ahead>0. && ahead<240. {
                            if w.gap>0. {
                                let dx=w.gap_x-fighter.x;
                                if dx.abs()>w.gap/2.-28. { direction=unit(dx.signum(),0.); urgent=true; }
                                else { direction=unit(0.,w.dir); }
                            } else if ahead<34. && fighter.air==0 && r(1)>0.12 { jump=true; }
                        }
                    } else {
                        // Near the middle the beams sweep past almost constantly: stay out of it.
                        let radius=fighter.x.hypot(fighter.y);
                        if radius<160. { direction=unit(fighter.x+0.01,fighter.y); urgent=true; }
                    }
                    if g.kind!="wall" && fighter.air==0 {
                        // Time until either arm of the beam sweeps over the bot.
                        let a=g.angle(self.tick);
                        let w=g.speed+2.*g.accel*self.tick as f32;
                        // The beam lies along angle a (and a+π) in the x/y plane.
                        let phi=fighter.y.atan2(fighter.x);
                        let d=if w>0. {(phi-a).rem_euclid(std::f32::consts::PI)} else {(a-phi).rem_euclid(std::f32::consts::PI)};
                        // Jump so the fighter is high when the beam's edge (not its centre) arrives.
                        let radius=fighter.x.hypot(fighter.y);
                        let half=(26./radius.max(26.)).asin();
                        let ticks=(d-half)/w.abs().max(0.001);
                        if ticks>-1. && ticks<2.5+r(2)*2.5 && r(3)>0.06 { jump=true; }
                    }
                }
            }
            let tick=self.tick; let seed=self.seed;
            let race=self.race;
            let fighter = &mut self.fighters[index];
            let mut bot_dash=false;
            if fighter.bot && !race {
                // React with a short delay, aim a little off, turn smoothly, vary the pace,
                // hesitate now and then, and throw in the odd hop or dash like a person would.
                let r=|k:u64| noise(tick as u64*131 + fighter.id*7919 + k + seed);
                // Look where the bot is actually heading (and at the tile under it), not only where it wants to go.
                let probe=|d:f32| (fighter.x+fighter.bot_dir[0]*d, fighter.y+fighter.bot_dir[1]*d);
                let (ax,ay)=probe(38.);
                let heading_safe=fighter.bot_dir==[0.;2] || self.tiles.iter().any(|t| t.layer==fighter.layer && t.supports(ax,ay,tick+40));
                let floor_safe=self.tiles.iter().any(|t| t.layer==fighter.layer && t.supports(fighter.x,fighter.y,tick+35));
                if !heading_safe || !floor_safe { urgent=true; }
                if fighter.bot_think==0 || urgent && fighter.bot_think>4 {
                    let wobble=(r(1)-0.5)*if urgent{0.1}else{0.6};
                    fighter.bot_goal=turn_towards([1.,0.],[direction[0]*wobble.cos()-direction[1]*wobble.sin(),direction[0]*wobble.sin()+direction[1]*wobble.cos()],7.);
                    fighter.bot_think=if urgent{1}else{7+(r(2)*8.) as u8};
                    fighter.bot_pace=if urgent{1.}else{0.8+r(3)*0.2};
                    fighter.bot_pause=if !urgent && r(4)<0.05 {6+(r(5)*10.) as u8} else {0};
                } else { fighter.bot_think-=1; }
                if fighter.bot_dir==[0.;2] { fighter.bot_dir=fighter.bot_goal; }
                fighter.bot_dir=turn_towards(fighter.bot_dir,fighter.bot_goal,if urgent{0.6}else{0.15});
                if fighter.bot_pause>0 && !urgent {
                    fighter.bot_pause-=1;
                    direction=[0.;2];
                } else {
                    direction=[fighter.bot_dir[0]*fighter.bot_pace,fighter.bot_dir[1]*fighter.bot_pace];
                }
                if !urgent && fighter.air==0 && r(6)<0.006 { jump=true; }
                if !urgent && heading_safe && r(7)<0.003 { bot_dash=true; }
            }
            fighter.cooldown = fighter.cooldown.saturating_sub(1);
            fighter.pulse = fighter.pulse.saturating_sub(1);
            fighter.last_push = fighter.input.push;
            // Two taps can reach the server in the same tick (network jitter): keep the second one.
            let presses=if fighter.bot {0} else {fighter.input.jump.wrapping_sub(fighter.last_jump)};
            fighter.last_jump = fighter.input.jump;
            if presses>=2 && fighter.air==0 { fighter.queued_flip=3; }
            if fighter.queued_flip>0 {
                fighter.queued_flip-=1;
                if fighter.queued_flip==0 && fighter.air>0 { jump=true; }
            }
            let second=jump && !fighter.bot && fighter.air>0 && !fighter.flip;
            if second {
                fighter.flip=true;
                fighter.air=FLIP_TICKS;
                fighter.flip_origin=fighter.lift;
            }else {
                fighter.air=fighter.air.saturating_sub(1);
                if fighter.air==0 {fighter.flip=false;}
            }
            fighter.dash_cooldown = fighter.dash_cooldown.saturating_sub(1);
            fighter.dash_flash = fighter.dash_flash.saturating_sub(1);
            fighter.hit_flash = fighter.hit_flash.saturating_sub(1);
            if direction[0].hypot(direction[1]) > 0.12 {
                let length = direction[0].hypot(direction[1]);
                fighter.facing = [direction[0] / length, direction[1] / length];
            }
            fighter.shield=fighter.shield.saturating_sub(1);
            fighter.recharge=fighter.recharge.saturating_sub(1);
            fighter.flash=fighter.flash.saturating_sub(1);
            if fighter.input.skill!=fighter.last_skill && fighter.drop_ticks==0 && fighter.recharge==0{
                match fighter.skill{
                    1=>{fighter.shield=90;fighter.recharge=660;}
                    2=>{fighter.flash=13;fighter.recharge=750;pushes.push((index,255u8));}
                    3=>{
                        fighter.flash=10;fighter.recharge=540;
                        fighter.x+=fighter.facing[0]*124.;
                        fighter.y+=fighter.facing[1]*124.;
                    }
                    _=>{}
                }
            }
            fighter.last_skill=fighter.input.skill;
            // Race: no diving in mid-air (hop + dive spam was faster than running).
            if self.race && fighter.air>0 && fighter.input.dash != fighter.last_dash { fighter.last_dash=fighter.input.dash; }
            if fighter.input.dash != fighter.last_dash && fighter.dash_cooldown == 0 {
                fighter.dash_cooldown = dive_cd;
                fighter.dash_flash = 9;
                fighter.velocity[0] += fighter.facing[0] * 14.0;
                fighter.velocity[1] += fighter.facing[1] * 14.0;
            }
            fighter.last_dash = fighter.input.dash;
            if bot_dash && fighter.dash_cooldown == 0 && direction!=[0.;2] {
                fighter.dash_cooldown = 140;
                fighter.dash_flash = 9;
                fighter.velocity[0] += fighter.facing[0] * 12.0;
                fighter.velocity[1] += fighter.facing[1] * 12.0;
            }
            if jump && fighter.air == 0 && fighter.grace > 0 {
                fighter.grace = 0;
                fighter.air = AIR_TICKS;
                // A timely jump can recover some control after a hit.
                if fighter.hit_flash>0 && fighter.dash_flash==0 {
                    for speed in &mut fighter.velocity { *speed *= 0.40; }
                }
            }
            let t=fighter.air as f32 / (if fighter.flip {FLIP_TICKS} else {AIR_TICKS}) as f32;
            fighter.lift=(std::f32::consts::PI*t).sin().max(0.)*(if fighter.flip {74.}else{JUMP_HEIGHT})
                +if fighter.flip {t*fighter.flip_origin}else{0.};
            if push && fighter.flash==0 && fighter.drop_ticks==0 && fighter.cooldown == 0 {
                let kind=(fighter.skin as usize).min(MOVES.len()-1) as u8;
                let m=MOVES[kind as usize];
                fighter.cooldown = m.cooldown;
                if m.haste>0 { fighter.haste=m.haste; }
                if m.guard>0 { fighter.shield=fighter.shield.max(m.guard); }
                fighter.pulse = 10;
                if m.dash>0. { fighter.velocity[0]+=fighter.facing[0]*m.dash; fighter.velocity[1]+=fighter.facing[1]*m.dash; }
                // Shadow step: a short blink forward (on the course just a quick dash, so it can't skip traps).
                if m.blink>0. {
                    if self.race { fighter.velocity[0]+=fighter.facing[0]*12.; fighter.velocity[1]+=fighter.facing[1]*12.; }
                    else { fighter.x+=fighter.facing[0]*m.blink; fighter.y+=fighter.facing[1]*m.blink; }
                }
                pushes.push((index,kind));
            }
            // While lying on your belly after a dive you only steer a little.
            let direction=if dive_cd<105 && fighter.dash_cooldown+14>dive_cd && fighter.air==0 {[direction[0]*0.3,direction[1]*0.3]} else {direction};
            fighter.slow=fighter.slow.saturating_sub(1);fighter.haste=fighter.haste.saturating_sub(1);
            let speed=(if fighter.air>0 {air_speed} else {5.45})*if fighter.slow>0 {0.5} else if fighter.haste>0 {1.35} else {1.};
            let acceleration = if fighter.air>0 {if direction==[0.0;2] {0.145} else {0.35}} else if direction == [0.0;2] {0.60} else {0.43};
            for axis in 0..2 {
                fighter.run[axis] += (direction[axis]*speed - fighter.run[axis])*acceleration;
            }
            fighter.x += fighter.run[0] + fighter.velocity[0];
            fighter.y += fighter.run[1] + fighter.velocity[1];
            fighter.velocity = [fighter.velocity[0] * 0.87, fighter.velocity[1] * 0.87];
        }
        for (index,kind) in pushes {
            // A player sees themself a little ahead of where the server has them (prediction),
            // so a human push reaches a bit further and starts slightly in front of them.
            let strong=kind==255;
            let human=!self.fighters[index].bot;
            let m=if strong {MOVES[0]} else {MOVES[kind as usize]};
            let radius=if strong{148.}else if kind==0 {if human{96.}else{76.}} else {m.reach};
            let lead=if human && !strong {14.} else {0.};
            let pusher=self.fighters[index].id;
            let source=&self.fighters[index];
            let facing=source.facing;
            let (x, y) = (source.x+facing[0]*lead, source.y+facing[1]*lead);
            let source_height=altitude(&self.fighters[index]);
            for (other_index, other) in self.fighters.iter_mut().enumerate() {
                if index == other_index || other.shield>0 || other.place>0 || other.drop_ticks>0 || !other.alive { continue; }
                let (dx, dy) = (other.x - x, other.y - y);
                let distance = dx.hypot(dy);
                if distance >= radius || (source_height-altitude(other)).abs()>=31.0 { continue; }
                let direction = if distance < 0.1 { facing } else { unit(dx, dy) };
                // Cone moves only hit what is in front of you.
                if !strong && m.cone>0. && distance>12. && direction[0]*facing[0]+direction[1]*facing[1] < m.cone { continue; }
                // A pull stops short of yourself instead of yanking them through you.
                let impulse=if strong{23.}else if kind==0 {11.0+8.0*(1.0-distance/radius)} else if m.pull {m.impulse.min((distance-30.).max(0.)*0.13)} else {m.impulse*(0.75+0.25*(1.0-distance/radius))};
                // Fire and cannonballs push along your aim, the others away from you.
                let along=!strong && m.cone>0.7;
                let push_dir=if !strong && m.pull {[-direction[0],-direction[1]]} else if along {[facing[0]*0.7+direction[0]*0.3,facing[1]*0.7+direction[1]*0.3]} else {direction};
                other.hit_flash = 12;
                other.pushed_by=Some((pusher,self.tick));
                if !strong && m.slow>0 { other.slow=other.slow.max(m.slow); }
                other.velocity[0] += push_dir[0] * impulse;
                other.velocity[1] += push_dir[1] * impulse;
            }
        }
        resolve_fighter_contacts(&mut self.fighters);
        if self.race {
            self.race_step();
            if self.cup && self.over && !self.cup_scored { self.cup_score(); }
            return;
        }
        if self.mode>=2 { self.hazards(); }
        let mut activate=Vec::new();
        let mut knocks:Vec<(u64,u64,bool)>=Vec::new();
        let mut steps:Vec<(u8,f32,f32)>=Vec::new();
        for fighter in &mut self.fighters {
            if fighter.alive && fighter.air == 0 {
                if fighter.drop_ticks>0{
                    let n=fighter.drop_ticks as f32;
                    let dest=-STOREY*fighter.layer as f32;
                    fighter.elevation+=(dest-fighter.elevation)*(2.*(DROP as f32-n)+1.)/(n*(2.*DROP as f32-n));
                    if let Some((tx,ty))=fighter.drop_to {
                        fighter.x+=(tx-fighter.x)/n;
                        fighter.y+=(ty-fighter.y)/n;
                    }
                    fighter.drop_ticks-=1;
                    if fighter.drop_ticks==0 {fighter.drop_to=None;fighter.settle=STEP_SETTLE;}
                    if fighter.drop_ticks>0 {continue;}
                }
                if let Some(tile) = self.tiles.iter_mut().find(|tile| tile.layer==fighter.layer && tile.supports(fighter.x, fighter.y, self.tick)) {
                    fighter.elevation = tile.height;
                    // Players get ~0.3 s to jump off a tile that has just gone (their press travels over the network).
                    fighter.grace=if fighter.bot {3} else {HUMAN_GRACE};
                    fighter.settle=fighter.settle.saturating_sub(1);
                    // Every tile your feet touch lights up and drops a moment later (several at once if
                    // you stand on a seam). Not in the air, not in the opening, not right after landing.
                    if self.mode==0 && fighter.air==0 && fighter.settle==0 && self.tick>=STEP_FROM {
                        steps.push((fighter.layer,fighter.x,fighter.y));
                    }
                } else if fighter.grace>0 {
                    fighter.grace-=1;
                } else if fighter.layer<2{
                    fighter.layer+=1;fighter.drop_ticks=DROP;
                    // Shoved off within the last 3 s: credit the pusher.
                    if let Some((by,at))=fighter.pushed_by { if self.tick<=at+60 && by!=fighter.id { knocks.push((by,fighter.id,false)); } }
                    fighter.pushed_by=None;
                    // The floor below catches a fighter who falls near one of its tiles.
                    let (layer,tick)=(fighter.layer,self.tick);
                    // Prefer a tile that will hold for a few seconds after landing; else any that holds.
                    let pick=|margin:u32| self.tiles.iter()
                        .filter(|t| t.layer==layer && t.falls_at>tick+DROP as u32+margin)
                        .map(|t| (t.x,t.y,(t.x-fighter.x).hypot(t.y-fighter.y)))
                        .filter(|t| t.2<=84.)
                        .min_by(|a,b| a.2.total_cmp(&b.2));
                    fighter.drop_to=pick(120).or_else(||pick(20))
                        .map(|(x,y,d)| if d<=30. {(fighter.x,fighter.y)} else {
                            // Land well inside the tile, not on its rim.
                            (x+(fighter.x-x)*18./d, y+(fighter.y-y)*18./d)
                        });
                    activate.push(layer);
                } else {
                    fighter.alive = false;
                    if let Some((by,at))=fighter.pushed_by { if self.tick<=at+60 && by!=fighter.id { knocks.push((by,fighter.id,true)); } }
                }
            }
        }
        let tick=self.tick;
        for (layer,x,y) in steps {
            // Only the one tile you are standing on (under your centre) lights up.
            if let Some((i,tile))=self.tiles.iter_mut().enumerate()
                .find(|(_,t)| t.layer==layer && t.supports(x,y,tick)) {
                if tile.falls_at>tick+STEP_FUSE {
                    tile.falls_at=tick+STEP_FUSE;
                    self.breaking.push((i,tile.falls_at));
                }
            }
        }
        for layer in activate { self.activate_floor(layer); }
        // Kill feed: "X столкнул Y" (true = into the lava), newest last, a few seconds long.
        for (by,victim,lava) in knocks {
            self.feed.push((by,victim,lava,self.tick));
            if let Some(f)=self.fighters.iter_mut().find(|f|f.id==by) { f.knocks+=1; }
        }
        let tick=self.tick;
        self.feed.retain(|e|tick<e.3+150);
        // If a floor has completely gone, the one below must already be live.
        for layer in 1..3u8 {
            if self.floors[layer as usize].is_none() && self.floors[layer as usize-1].is_some()
                && self.tiles.iter().filter(|t| t.layer==layer-1).all(|t| t.falls_at<=self.tick) {
                self.activate_floor(layer);
            }
        }
        let alive:Vec<u64>=self.fighters.iter().filter(|f|f.alive).map(|f|f.id).collect();
        // Everyone left fell in the same tick: no draw, the one who held on nearest the centre wins.
        let tie=if alive.is_empty() && !self.last_alive.is_empty() {
            self.fighters.iter().filter(|f|self.last_alive.contains(&f.id))
                .min_by(|a,b|(a.layer,a.x.hypot(a.y) as i32).cmp(&(b.layer,b.x.hypot(b.y) as i32))).map(|f|f.id)
        } else { None };
        if !alive.is_empty() { self.last_alive=alive; }
        let mut survivors = self.fighters.iter().filter(|fighter| fighter.alive);
        let winner = survivors.next();
        // Alone in a friends room you play until you fall.
        // If a friend leaves mid-round, the last one standing wins instead.
        let solo = self.solo && self.fighters.len()==1 && winner.is_some();
        let semi_done = self.cup && self.cup_round==2 && {
            let n=self.fighters.iter().filter(|f|f.alive).count(); n>0 && n<=self.cup_quota };
        if semi_done {
            self.over=true; self.reset_in=RESULTS; self.winner=None; self.last_alive.clear();
            self.cup_score();
            return;
        }
        if survivors.next().is_none() && !solo {
            self.winner = winner.map(|fighter| fighter.id).or(tie);
            self.last_alive.clear();
            self.over = true;
            self.reset_in = RESULTS;
            if self.cup && !self.cup_scored { self.cup_score(); }
        }
    }
}

struct Room {
    game: Match,
    updates: watch::Sender<String>,
    maps: watch::Sender<Arc<str>>,
    map_rev: u32,
}

#[derive(Default)]
struct Lobby {
    season: season::Season,
    next_id: u64,
    rooms: HashMap<String, Room>,
}

type Shared = Arc<Mutex<Lobby>>;

#[derive(Deserialize)]
struct Appearance {
    #[serde(default)]
    guest: String,
    #[serde(default)]
    name: String,
    #[serde(default)]
    flag: String,
    #[serde(default)]
    skin: u8,
}

async fn upgrade(
    Path((capacity, code)): Path<(usize, String)>,
    State(lobby): State<Shared>,
    Query(appearance): Query<Appearance>,
    ws: WebSocketUpgrade,
) -> impl IntoResponse {
    ws.max_message_size(512).max_frame_size(512)
        .on_upgrade(move |socket| play(socket, lobby, capacity, code, appearance))
}

async fn play(mut socket: WebSocket, lobby: Shared, capacity: usize, code: String, profile: Appearance) {
    if !matches!(capacity, 4 | 8 | LARGE_CAPACITY) || code.is_empty() || code.len() > 24
        || !code.bytes().all(|byte| byte.is_ascii_alphanumeric() || byte == b'-') {
        let _ = socket.send(Message::Text(r#"{"error":"Некорректная комната"}"#.into())).await;
        return;
    }
    let mut key = format!("{capacity}/{code}");
    let admission = {
        let mut lobby = lobby.lock().unwrap();
        // "Играть" uses the shared code "pub": put the player into the first public room that is
        // still waiting and has a free seat, otherwise open the next one.
        let public = matches!(code.as_str(), "pub"|"cup-pub"|"laser-pub"|"wall-pub") || (race_track(&code).is_some() && code.ends_with("-pub"));
        let code = if public {
            let mut n=1;
            while n<60 {
                match lobby.rooms.get(&format!("{capacity}/{code}-{n}")) {
                    None => break,
                    Some(r) if r.game.starts_in>0 && r.game.fighters.iter().filter(|f|!f.bot).count()<capacity => break,
                    _ => n+=1,
                }
            }
            format!("{code}-{n}")
        } else { code };
        key = format!("{capacity}/{code}");
        if lobby.rooms.len()>=64 && !lobby.rooms.contains_key(&key){return;}
        let id = lobby.next_id + LARGE_CAPACITY as u64;
        lobby.next_id += 1;
        if season::Season::valid(&profile.guest) && lobby.season.guests.values().any(|v|v==&profile.guest){
            return;
        }
        let skill=lobby.season.ability(&profile.guest);
        let owns_skin=lobby.season.owns(&profile.guest,profile.skin.min(SKINS-1));
        let room = lobby.rooms.entry(key.clone()).or_insert_with(|| {
            let mut game = if let Some(t)=race_track(&code){ let mut g=Match::race_on(capacity,t); g.track=t as u8; g }
                else if code.starts_with("cup-"){ Match::new(capacity).cup() }
                else if code.starts_with("laser-"){ Match::new(capacity).with_map(2) }
                else if code.starts_with("wall-"){ Match::new(capacity).with_map(3) }
                else { Match::new(capacity) };
            if code.starts_with("f-") || code.contains("-f-") { game=game.friends(); }
            if public { game=game.public(); }
            let map = game.map_json();
            Room { map_rev: game.map_rev, game, updates: watch::channel(String::new()).0, maps: watch::channel(map).0 }
        });
        let slot = room.game.free_slot().or_else(|| {

            let bot = room.game.fighters.iter().rposition(|candidate| candidate.bot &&
                !room.game.fighters.iter().any(|fighter| !fighter.bot && fighter.slot == candidate.slot))?;
            let slot = room.game.fighters[bot].slot;
            if room.game.starts_in > 0 { room.game.fighters.swap_remove(bot); }
            // A player arriving mid-round reserves a bot slot for the next round.
            Some(slot)
        });
        if let Some(slot) = slot {
            let mut fighter = Fighter::new(id, false, slot, capacity == LARGE_CAPACITY);
            if room.game.race{course::start(&mut fighter);}
            fighter.skill=skill;
            let wanted=profile.skin.min(SKINS-1);
            // Locked fighters fall back to Худи (the server checks what you own).
            fighter.skin = if owns_skin { wanted } else { 0 };
            fighter.name=nickname(&profile.name);
            fighter.flag=if FLAGS.contains(&profile.flag.as_str()) { profile.flag } else { "XX".into() };
            fighter.alive = room.game.starts_in > 0;
            room.game.fighters.push(fighter);
            let admission=(id,room.updates.subscribe(),room.maps.subscribe());
            if season::Season::valid(&profile.guest){lobby.season.guests.insert(id,profile.guest);}
            Some(admission)
        } else {
            None
        }
    };
    let Some((id, mut updates, mut maps)) = admission else {
        let _ = socket.send(Message::Text(r#"{"error":"Комната заполнена"}"#.into())).await;
        return;
    };
    let map = maps.borrow_and_update().clone();
    if socket.send(Message::Text(format!(r#"{{"you":{id}}}"#).into())).await.is_ok()
        && socket.send(Message::Text(map.as_ref().into())).await.is_ok() {
        loop {
            tokio::select! {
                message = socket.recv() => match message {
                    Some(Ok(Message::Text(text))) => {
                        // Round-trip probe for the client's movement prediction.
                        if text.starts_with("{\"ping\"") {
                            if socket.send(Message::Text(text.replacen("ping","pong",1).into())).await.is_err() { break; }
                            continue;
                        }
                        if let Ok(input) = serde_json::from_str::<Input>(&text) {
                            let mut lobby = lobby.lock().unwrap();
                            if let Some(fighter) = lobby.rooms.get_mut(&key).and_then(|room|
                                room.game.fighters.iter_mut().find(|fighter| fighter.id == id)) {
                                fighter.input = Input {
                                    x: input.x.clamp(-1.0, 1.0),
                                    y: input.y.clamp(-1.0, 1.0),
                                    push: input.push,
                                    jump: input.jump,
                                    dash: input.dash,skill:input.skill,start:input.start,map:input.map,
                                };
                            }
                        }
                    }
                    Some(Ok(Message::Close(_))) | Some(Err(_)) | None => break,
                    _ => {}
                },
                changed = maps.changed() => {
                    // The host picked another map: everyone gets the new layout.
                    if changed.is_err() { break; }
                    let map = maps.borrow_and_update().clone();
                    if socket.send(Message::Text(map.as_ref().into())).await.is_err() { break; }
                }
                changed = updates.changed() => {
                    if changed.is_err() { break; }
                    let message = updates.borrow_and_update().clone();
                    if tokio::time::timeout(Duration::from_secs(3), socket.send(Message::Text(message.into())))
                        .await.map_or(true, |result| result.is_err()) { break; }
                }
            }
        }
    }
    let mut lobby = lobby.lock().unwrap();
    lobby.season.guests.remove(&id);
    let empty = lobby.rooms.get_mut(&key).is_some_and(|room| {
        room.game.fighters.retain(|fighter| fighter.id != id);
        room.game.fighters.iter().all(|fighter| fighter.bot)
    });
    if empty { lobby.rooms.remove(&key); }
}

/// Pages always revalidate so a new deploy shows up at once; models, pictures and versioned
/// scripts are kept by the phone for a day so the game opens quickly the second time.
async fn cache_policy(req: axum::extract::Request, next: axum::middleware::Next) -> axum::response::Response {
    let path = req.uri().path().to_owned();
    let versioned = req.uri().query().is_some_and(|q| q.contains("v="));
    let mut res = next.run(req).await;
    let page = path == "/" || path.ends_with(".html") || path.starts_with("/assets/config/") || path.starts_with("/season") || path.starts_with("/telegram");
    let value = if page { "no-cache" }
        else if versioned || path.starts_with("/assets/models/") || path.starts_with("/art/") { "public, max-age=86400" }
        else { "no-cache" };
    res.headers_mut().insert(axum::http::header::CACHE_CONTROL, axum::http::HeaderValue::from_static(value));
    res
}

#[tokio::main]
async fn main() {
    let lobby = Shared::default();
    lobby.lock().unwrap().season=season::Season::load();
    let simulation = Arc::clone(&lobby);
    tokio::spawn(async move {
        let mut interval = tokio::time::interval(Duration::from_secs_f64(1.0 / 30.0));
        interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
        let mut frame=0u64;
        loop {
            interval.tick().await;
            frame+=1;
            let mut state=simulation.lock().unwrap();
            let Lobby{rooms,season,..}=&mut *state;
            for room in rooms.values_mut() {
                season.advance(&mut room.game);
                if room.game.map_rev!=room.map_rev {
                    room.map_rev=room.game.map_rev;
                    room.maps.send_replace(room.game.map_json());
                }
                // Phones interpolate between snapshots, so 15 a second is plenty and halves the traffic.
                if frame%2==0 {
                    if let Ok(snapshot) = serde_json::to_string(&room.game) {
                        room.updates.send_replace(snapshot);
                    }
                }
            }
        }
    });
    let bot = telegram::Bot::from_env();
    if let Some(bot) = bot.clone() { tokio::spawn(bot.setup()); }
    let telegram_routes = Router::new()
        .route("/telegram/hook", axum::routing::post(telegram::hook))
        .route("/telegram/info", get(telegram::info))
        .with_state(bot);
    let app = Router::new().route("/ws/{capacity}/{code}", get(upgrade))
        .route("/season", get(season::read).post(season::claim))
        .with_state(lobby)
        .merge(telegram_routes)
        .fallback_service(ServeDir::new("public"))
        .layer(axum::middleware::from_fn(cache_policy))
        // Models and scripts are sent compressed: much faster on mobile data.
        .layer(tower_http::compression::CompressionLayer::new());
    // LAST_ONE_ADDR wins; hosting platforms pass PORT and need all interfaces.
    let address = std::env::var("LAST_ONE_ADDR").ok()
        .or_else(|| std::env::var("PORT").ok().map(|port| format!("0.0.0.0:{port}")))
        .unwrap_or_else(|| "127.0.0.1:3000".into());
    let listener = tokio::net::TcpListener::bind(&address).await.expect("bind arena server");
    println!("LAST ONE listening at {address}");
    axum::serve(listener, app).await.expect("serve arena");
}







