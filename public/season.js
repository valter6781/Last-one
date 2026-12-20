"use strict";
(()=>{
  const el=id=>document.getElementById(id);
  const key="last-one-player";
  let guest=localStorage.getItem(key);
  if(!/^[0-9a-f]{32}$/.test(guest||"")){
    guest=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,"0")).join("");
    localStorage.setItem(key,guest);
  }
  const titles={shop:"Магазин",task:"Задания",pass:"Боевой пасс",rank:"Рейтинг сезона 1"};
  const tasks=["Заверши раунд","Прыгни 5 раз","Сделай 3 нырка","Используй свой приём 3 раза","Попади в тройку лучших"];
  const dialog=el("season"),content=el("season-content");
  let page="task",data,version=0;
  function node(tag,cls,text){
    const n=document.createElement(tag);
    n.className=cls;n.textContent=text??"";return n;
  }
  const box=(cls,text)=>node("div",cls,text);
  function bar(n,max){
    const line=node("progress","score");line.max=max;line.value=n;return line;
  }
  function reward(i,done,available,label,kind=page){
    const btn=node("button","reward",done?"Получено":label);
    btn.disabled=done||!available;
    btn.onclick=()=>{btn.disabled=true;refresh({kind,index:i});};
    return btn;
  }
  // ---- Battle pass and fighter shop (big screens) ----
  const fighters=()=>window.lastOneFighters||[];
  const fmt=n=>Number(n||0).toLocaleString("ru-RU");
  const coin=()=>node("i","coin","");
  function silver(n){ const s=node("span","silver"); s.append(coin(),document.createTextNode(" "+fmt(n))); return s; }
  function portrait(index){ const f=fighters()[index]; const img=node("img","port"); img.alt=f?.label||""; img.src="/art/portraits/"+(f?.id||"hoodie")+".webp?v=7"; return img; }
  function wallet(me){
    const w=box("wallet"); const plus=node("button","plus","+"); plus.title="Магазин"; plus.onclick=()=>{page="shop";render();};
    const shop=node("button","to-shop","🛍 Магазин"); shop.onclick=()=>{page="shop";render();};
    const back=node("button","to-shop",page==="shop"?"🎟 Пасс":"🏠 Меню"); back.onclick=()=>{ if(page==="shop"){page="pass";render();} else dialog.close(); };
    const close=node("button","bp-close","✕"); close.setAttribute("aria-label","Закрыть"); close.onclick=()=>dialog.close();
    const sv=box("silver-pill"); sv.append(silver(me.coins),plus); w.append(sv,page==="shop"?back:shop,close); return w;
  }
  let passView="track";
  function renderPass(me,lv){
    dialog.classList.add("wide");
    const rewards=data.rewards;
    const step=data.pass_step||100, xp=me.pass_xp||0, total=rewards.length;
    const level=Math.min(total,Math.floor(xp/step));
    const pf=new Map((data.pass_fighters||[]).map(([s,f])=>[s,f]));
    const head=box("bp-head");
    const title=box("bp-title","БОЕВОЙ ПАСС"); title.append(node("small","","Сезон 1 · осталось "+(data.season_days_left??14)+" дн."));
    head.append(title,wallet(me));
    const body=box("bp-body");
    // Left: what the pass gives and the buy button.
    const side=box("bp-side");
    const crew=box("bp-crew"); for(const [,f] of pf) crew.append(portrait(f));
    const silverTotal=rewards.reduce((a,b)=>a+b,0);
    side.append(crew,box("bp-epic","ЭПИЧЕСКИЕ НАГРАДЫ"),box("bp-sub","Персонажи и серебро!"));
    const sum=box("bp-sum"); const l1=box(""); l1.append(silver(silverTotal),document.createTextNode(" серебра")); sum.append(box("bp-sum-t","В пассе:"),l1,box("","+ "+pf.size+" эпических бойца")); side.append(sum);
    const price=data.prices?.[0]??6000;
    const buy=node("button","bp-buy",me.premium?"✓ Пасс куплен":"");
    if(!me.premium){ buy.append(box("","КУПИТЬ ПАСС"),silver(price)); buy.disabled=me.coins<price;
      if(me.coins<price) buy.title="Нужно ещё "+fmt(price-me.coins)+" серебра";
      buy.onclick=()=>{ buy.textContent="Точно купить за "+fmt(price)+"?"; buy.onclick=()=>{buy.disabled=true;refresh({kind:"buy",index:0});}; };
    } else buy.disabled=true;
    side.append(buy);
    if(!me.premium && me.coins<price) side.append(box("bp-need","Нужно ещё "+fmt(price-me.coins)+" серебра"));
    body.append(side);
    const main=box("bp-main");
    if(passView==="tasks"){
      const list=box("bp-tasks");
      (data.pass_tasks||[]).forEach(([text,goal],i)=>{
        const have=me.pass_prog?.[i]||0, done=me.pass_done?.[i];
        const row=box("bp-task"+(done?" done":"")); const cap=box("caption",text); cap.append(bar(have,goal));
        row.append(cap,box("stat",Math.min(have,goal)+" / "+goal),reward(i,done,have>=goal,"+"+(data.pass_task_xp||100)+" XP","passtask"));
        list.append(row);
      });
      main.append(list);
    }else if(passView==="history"){
      const list=box("bp-tasks");
      const got=rewards.map((a,i)=>[a,i]).filter(([,i])=>me.rewards[i]);
      if(!got.length) list.append(box("summary","Пока ничего не получено. Набирай XP пасса и забирай награды."));
      got.forEach(([a,i])=>{ const row=box("bp-task done"); row.append(box("caption","Ступень "+(i+1)+" · "+((i+1)*step)+" XP"),pf.has(i)?box("stat","Боец: "+(fighters()[pf.get(i)]?.label||"")):silver(a)); list.append(row); });
      main.append(list);
    }else{
      const wrap=box("bp-trackwrap");
      const left=node("button","bp-arrow","‹"), right=node("button","bp-arrow right","›");
      const track=box("bp-track");
      rewards.forEach((amount,i)=>{
        const reached=xp>=(i+1)*step, got=me.rewards[i];
        const cell=box("bp-cell");
        const fighter=pf.get(i), chest=i===total-1;
        const card=box("bp-card"+(fighter!==undefined?" fighter":"")+(chest?" chest":"")+(reached?" reached":"")+(got?" got":""));
        if(!(me.premium&&reached)&&!got) card.append(box("bp-lock","🔒"));
        if(fighter!==undefined){ card.append(portrait(fighter),box("bp-name","БОЕЦ:"),box("bp-label",(fighters()[fighter]?.label||"").toUpperCase())); }
        else if(chest){ card.append(box("bp-icon","🧰"),box("bp-label","ГЛАВНЫЙ ПРИЗ"),box("bp-name","+"+fmt(amount)+" серебра")); }
        else { const c=box("bp-coins"); c.append(coin(),coin()); card.append(c,box("bp-label",fmt(amount)+" серебра")); }
        const btn=reward(i,got,me.premium&&reached,me.premium&&reached?"Забрать":"Закрыто","pass");
        if(got) btn.textContent="✓ Есть";
        card.append(btn);
        cell.append(card,box("bp-xp"+(level===i?" now":""),((i+1)*step)+" XP"));
        track.append(cell);
      });
      const scroll=d=>track.scrollBy({left:d*track.clientWidth*.7,behavior:"smooth"});
      left.onclick=()=>scroll(-1); right.onclick=()=>scroll(1);
      wrap.append(left,track,right); main.append(wrap);
      // Start at the step you are on.
      requestAnimationFrame(()=>{ const c=track.children[Math.max(0,level-1)]; if(c) track.scrollLeft=Math.max(0,c.offsetLeft-track.offsetLeft-8); });
    }
    body.append(main);
    const foot=box("bp-foot");
    const tb=node("button","bp-foot-btn"+(passView==="tasks"?" on":""),"📋 Задания пасса");
    const ready=(data.pass_tasks||[]).some(([,g],i)=>(me.pass_prog?.[i]||0)>=g&&!me.pass_done?.[i]);
    if(ready) tb.classList.add("available");
    tb.onclick=()=>{passView=passView==="tasks"?"track":"tasks";render();};
    const next=Math.min(total,level+1)*step;
    const prog=box("bp-progress"); prog.append(document.createTextNode("Ваш прогресс: "),node("b","",fmt(xp)),bar(Math.min(xp,next),next),document.createTextNode(" / "+fmt(next)+" XP"));
    const hb=node("button","bp-foot-btn"+(passView==="history"?" on":""),"История наград");
    hb.onclick=()=>{passView=passView==="history"?"track":"history";render();};
    foot.append(tb,prog,hb);
    // Player level stays here too: every level pays silver.
    const lvRow=box("bp-level"); lvRow.append(document.createTextNode("Уровень игрока "+lv.now+" · "),bar(me.xp-lv.from,lv.next-lv.from));
    if(lv.pending>0) lvRow.append(reward(0,false,true,"Забрать "+fmt(lv.pending),"level"));
    content.append(head,body,foot,lvRow);
  }
  function renderShop(me){
    dialog.classList.add("wide");
    const head=box("bp-head");
    const title=box("bp-title","МАГАЗИН БОЙЦОВ"); title.append(node("small","","Новые скины и персонажи"));
    head.append(title,wallet(me));
    const grid=box("shop-grid");
    const prices=data.fighter_prices||[];
    const order=prices.map((p,i)=>[p,i]).filter(([p])=>p!==0).sort((a,b)=>(a[0]===-1)-(b[0]===-1)||a[0]-b[0]);
    for(const [price,i] of order){
      const f=fighters()[i]; const owned=data.beta_fighters||(me.fighters||[]).includes(i);
      const tier=price===-1?"pass":price>=6000?"legend":price>=500?"epic":price>=400?"rare":"common";
      const card=box("shop-card "+tier);
      card.append(box("shop-name",(f?.label||"").toUpperCase()),portrait(i));
      const pill=box("shop-price"); if(price===-1) pill.textContent="🎟 В пассе"; else pill.append(silver(price));
      card.append(pill);
      const btn=node("button","shop-buy","");
      if((me.fighters||[]).includes(i)){btn.textContent="✓ ЕСТЬ";btn.disabled=true;}
      else if(price===-1){btn.textContent="В ПАССЕ";btn.onclick=()=>{page="pass";render();};}
      else if(data.beta_fighters){btn.textContent="ОТКРЫТ";btn.disabled=true;btn.title="В бете все бойцы открыты";}
      else{
        btn.textContent="КУПИТЬ"; btn.disabled=me.coins<price;
        if(me.coins<price) btn.title="Нужно ещё "+fmt(price-me.coins);
        btn.onclick=()=>{ btn.textContent="ТОЧНО?"; btn.onclick=()=>{btn.disabled=true;refresh({kind:"fighter",index:i}).then(()=>window.lastOneSound?.play("win"));}; };
      }
      card.append(btn); grid.append(card);
      void owned;
    }
    content.append(head);
    if(data.beta_fighters) content.append(box("summary","🧪 Бета-тест: все бойцы пока открыты бесплатно. Цены — как будет после беты."));
    content.append(grid);
    // Abilities, as before.
    content.append(node("h3","shop-h","Способности"),box("summary","Серебро: победа +"+(data.pay?.[0]??50)+" · другое место +"+(data.pay?.[1]??10)+" · столкнул соперника +"+(data.pay?.[2]??5)));
    const catalog=[["Щит","Защищает от толчков и препятствий на 3 с. Перезарядка 22 с."],["Ударная волна","Отбрасывает соперников в радиусе 15 м. Перезарядка 25 с."],["Телепорт","Мгновенно переносит на 12 м вперёд. Перезарядка 18 с."]];
    catalog.forEach(([t,desc],k)=>{
      const i=k+1, cost=data.prices?.[i]??0, owned=me.owned?.[i-1], on=me.equipped===i;
      const card=box("shop-item"), info=box("caption",t); info.append(node("small","",desc));
      const btn=reward(i,false,owned||me.coins>=cost,owned?(on?"Выбрано":"Выбрать"):"",owned?"equip":"buy");
      if(!owned){ btn.textContent=""; btn.append(silver(cost)); }
      if(on) btn.disabled=true;
      if(!owned&&me.coins>=cost){ btn.onclick=()=>{ btn.textContent="Купить?"; btn.onclick=()=>{btn.disabled=true;refresh({kind:"buy",index:i});}; }; }
      card.append(box("item-icon",["⬟","✹","➤"][k]),info,btn); content.append(card);
    });
  }
  function render(){
    const {me,goals,xp,rewards,top,rank}=data;
    const lv=data.level||{now:0,from:0,next:25,pending:0};
    { const pu=el("purse"); pu.replaceChildren(document.createTextNode("Ур. "+lv.now+" · "),silver(me.coins)); }
    const targets=[5,30],values=[me.wins,Math.floor((me.played||0)/1800)];
    const ready=targets.some((n,i)=>values[i]>=n&&!me.milestones?.[i])||goals.some((n,i)=>me.actions[i]>=n&&!me.daily[i]);
    const step=data.pass_step||1000;
    const unlocked=me.premium && rewards.some((_,i)=>(me.pass_xp||0)>=(i+1)*step&&!me.rewards[i]) || (data.pass_tasks||[]).some(([,g],i)=>(me.pass_prog?.[i]||0)>=g&&!me.pass_done?.[i]);
    document.querySelectorAll("[data-page]").forEach(n=>{
      n.classList.toggle("on",n.dataset.page===page);
      n.classList.toggle("available",n.dataset.page==="task"&&ready||n.dataset.page==="pass"&&(unlocked||lv.pending>0));
    });
    if(!dialog.open)return;
    dialog.classList.remove("wide");
    el("season-title").textContent=titles[page];
    content.replaceChildren();
    if(page==="task"){
      content.append(box("summary","Сезонные задания · по 250 серебра"));
      ["Выиграй 5 раз","Играй 30 минут"].forEach((t,i)=>{
        const item=box("quest"),label=box("caption",t);
        label.append(bar(values[i],targets[i]));
        item.append(label,box("stat",Math.min(targets[i],values[i])+" / "+targets[i]),reward(i,me.milestones?.[i],values[i]>=targets[i],"🪙 250","goal"));
        content.append(item);
      });
      content.append(box("summary","Ежедневные задания · обновление в 00:00 UTC"));
      tasks.forEach((t,i)=>{
        const item=box("quest"),label=box("caption",t);
        label.append(bar(me.actions[i],goals[i]));
        item.append(label,box("stat",me.actions[i]+" / "+goals[i]),reward(i,me.daily[i],me.actions[i]>=goals[i],"+"+xp[i]+" XP"));
        content.append(item);
      });
    }else if(page==="pass"){
      renderPass(me,lv);
    }else if(page==="shop"){
      renderShop(me);
    }else{
      content.append(box("summary","Место "+(rank??"—")+"    ·    "+me.points+" очк.    ·    Побед "+me.wins+" / "+me.rounds));
      if(top.length===0)content.append(box("summary","Заверши первый раунд, чтобы войти в рейтинг."));
      top.forEach((p,i)=>{
        const row=box("leader"+(p.self?" self":""));
        row.append(box("gold","#"+(i+1)),node("i","flag "+p.flag),box("nick",p.name),box("stat",p.points+" очк."));
        content.append(row);
      });
      // Track records: the fastest finish on each obstacle course, and your own best.
      const fmt=t=>Math.floor(t/1800)+":"+String(Math.floor(t/30)%60).padStart(2,"0")+"."+Math.floor(t%30/3);
      const names=["Классика","Конвейеры","Мигающие плиты","Стены-толкачи","Хаос"];
      if(data.records){
        content.append(node("h3","","Рекорды трасс"));
        data.records.forEach((list,t)=>{
          const row=box("leader");
          const best=list[0];
          row.append(box("gold",(t+1)+""),box("nick",names[t]+(best?" · "+best.name:"")),box("stat",best?fmt(best.time):"—"),box("stat",me.best&&me.best[t]?"ты "+fmt(me.best[t]):""));
          content.append(row);
        });
      }
      if(me.history.length)content.append(node("h3","","Последние раунды"));
      for(const r of me.history)content.append(box("record",r.place+" / "+r.size+"    ·    "+r.seconds+" с    ·    +"+r.points+" очк.    ·    +"+r.xp+" XP"));
    }
  }
  // Daily gift: a popup in the menu once a day; the streak grows for a week.
  let giftBox=null;
  function showGift(){
    const g=data&&data.gift;
    if(!g||!g.ready||document.body.classList.contains("in-match")){ if(giftBox&&g&&!g.ready)giftBox.remove(),giftBox=null; return; }
    if(giftBox) return;
    giftBox=node("div","gift-card");
    const days=node("div","gift-days");
    for(let d=1;d<=7;d++){ const c=node("span",d<g.day?"done":d===g.day?"now":"",d===7?"🎁":String(d)); days.append(c); }
    const take=node("button","reward","Забрать 🪙 "+g.coins);
    take.onclick=()=>{take.disabled=true;window.lastOneSound?.play("win");refresh({kind:"gift",index:0}).then(()=>{giftBox?.remove();giftBox=null;});};
    giftBox.append(node("h2","","🎁 Подарок дня"),node("p","","День "+g.day+" подряд · заходи каждый день, подарок растёт"),days,take);
    document.body.append(giftBox);
  }
  async function refresh(claim){
    const id=++version;
    try{
      const response=await fetch("/season",{cache:"no-store",headers:{"x-player":guest,"Content-Type":"application/json"},
        method:claim?"POST":"GET",body:claim?JSON.stringify(claim):undefined});
      if(id!==version)return;
      if(response.status===409&&claim)return refresh();
      if(!response.ok)throw Error();
      const next=await response.json();
      if(id===version){data=next;render();showGift();window.lastOneSeasonData=next;window.dispatchEvent(new CustomEvent("season-data",{detail:next}));}
    }catch(e){
      if(id===version&&dialog.open)content.replaceChildren(box("summary","Связь потеряна. Открой раздел ещё раз."));
      console.error(e);
    }
  }
  document.querySelectorAll("[data-page]").forEach(btn=>btn.onclick=()=>{
    page=btn.dataset.page;
    if(!dialog.open)dialog.showModal();
    el("season-title").textContent=titles[page];
    if(data)render();else content.textContent="Загрузка…";
    refresh();
  });
  window.addEventListener("lobby-return",()=>refresh());
  // The fighter picker buys fighters through the same endpoint.
  window.lastOneClaim=(kind,index)=>refresh({kind,index});
  refresh();
})();
