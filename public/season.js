"use strict";
(()=>{
  const el=id=>document.getElementById(id);
  const key="last-one-player";
  let guest=localStorage.getItem(key);
  if(!/^[0-9a-f]{32}$/.test(guest||"")){
    guest=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,"0")).join("");
    localStorage.setItem(key,guest);
  }
  const titles={shop:"Магазин",task:"Задания",pass:"Пропуск сезона 1",rank:"Рейтинг сезона 1"};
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
  function render(){
    const {me,goals,xp,rewards,top,rank}=data;
    const lv=data.level||{now:0,from:0,next:25,pending:0};
    el("purse").textContent="Ур. "+lv.now+"   ·   🪙 "+me.coins;
    const targets=[5,30],values=[me.wins,Math.floor((me.played||0)/1800)];
    const ready=targets.some((n,i)=>values[i]>=n&&!me.milestones?.[i])||goals.some((n,i)=>me.actions[i]>=n&&!me.daily[i]);
    const step=data.pass_step||1000;
    const unlocked=me.premium && rewards.some((_,i)=>me.xp>=(i+1)*step&&!me.rewards[i]);
    document.querySelectorAll("[data-page]").forEach(n=>{
      n.classList.toggle("on",n.dataset.page===page);
      n.classList.toggle("available",n.dataset.page==="task"&&ready||n.dataset.page==="pass"&&(unlocked||lv.pending>0));
    });
    if(!dialog.open)return;
    el("season-title").textContent=titles[page];
    content.replaceChildren();
    if(page==="task"){
      content.append(box("summary","Сезонные задания · по 250 монет"));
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
      // Player level: free for everyone, every level pays coins.
      const head=box("quest"),cap=box("caption","Уровень "+lv.now+" · "+(me.xp-lv.from)+"/"+(lv.next-lv.from)+" XP");
      cap.append(bar(me.xp-lv.from,lv.next-lv.from));
      head.append(cap,reward(0,false,lv.pending>0,lv.pending>0?"Забрать 🪙 "+lv.pending:"Копи XP","level"));
      content.append(head);
      const level=Math.min(rewards.length,Math.floor(me.xp/step));
      content.append(box("summary","Ступень пропуска "+level+" / "+rewards.length+"    ·    "+me.xp+" XP    ·    🪙 "+me.coins),bar(me.xp,rewards.length*step));
      if(!me.premium){
        const buy=node("button","pass-buy","В магазин · Пропуск за "+(data.prices?.[0]??4000).toLocaleString("ru-RU")+" монет");
        buy.onclick=()=>{page="shop";render();};
        content.append(buy);
      }
      const grid=box("rewards");
      rewards.forEach((amount,i)=>{
        const card=box("level"+(i<level?" reached":""),((i+1)*step).toLocaleString("ru-RU")+" XP");
        const pf=(data.pass_fighters||[]).find(([step])=>step===i);
        if(pf) card.append(box("gold pass-fighter","🎁 Боец: "+({12:"Кибер-кид",20:"Пантера",11:"Дракон Кун"}[pf[1]]||"")));
        card.append(box("gold","🪙 "+amount),reward(i,me.rewards[i],me.premium&&level>i,me.premium&&level>i?"Забрать":"Закрыто"));
        grid.append(card);
      });
      content.append(grid);
    }else if(page==="shop"){
      content.append(box("summary","🪙 "+me.coins+" монет · Победа +"+(data.pay?.[0]??50)+" · Другое место +"+(data.pay?.[1]??10)+" · Столкнул соперника +"+(data.pay?.[2]??5)));
      const catalog=[
        ["Пропуск сезона 1","15 уровней наград. Накопленный опыт сохранится."],
        ["Щит","Защищает от толчков и препятствий на 3 с. Перезарядка 22 с."],
        ["Ударная волна","Отбрасывает соперников в радиусе 15 м. Перезарядка 25 с."],
        ["Телепорт","Мгновенно переносит на 12 м вперёд. Перезарядка 18 с."]
      ];
      catalog.forEach(([title,desc],i)=>{
        const card=box("shop-item"),info=box("caption",title);
        const cost=data.prices?.[i]??[4000,2500,3500,4500][i];
        const owned=i===0?me.premium:me.owned?.[i-1],on=i===0?me.premium:me.equipped===i;
        info.append(node("small","",desc));
        const btn=reward(i,false,owned||me.coins>=cost,owned?(on?"Активен":"Выбрать"):"🪙 "+cost,owned?"equip":"buy");
        if(on){btn.disabled=true;btn.textContent=i?"Выбрано":"Активен";}
        if(!owned&&me.coins>=cost){
          btn.onclick=()=>{
            btn.textContent="Купить?";
            btn.onclick=()=>{btn.disabled=true;refresh({kind:"buy",index:i});};
          };
        }
        card.append(box("item-icon",["♛","⬟","✹","➤"][i]),info,btn);
        content.append(card);
      });
      content.append(box("summary","Можно взять одну способность. В матче нажми её кнопку или X. После покупки способность выбирается автоматически."));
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
    }catch{
      if(id===version&&dialog.open)content.replaceChildren(box("summary","Связь потеряна. Открой раздел ещё раз."));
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
