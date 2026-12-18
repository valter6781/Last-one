"use strict";
// Phones held upright with rotation lock: draw the whole game sideways so it is always landscape.
// Touch handlers use lastOneLocal() to turn screen movement into game movement.
(()=>{
  const coarse=matchMedia("(pointer:coarse)").matches || (navigator.maxTouchPoints>0 && Math.min(screen.width,screen.height)<900);
  if(coarse)document.documentElement.classList.add("phone");
  const tgTop=()=>parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--tg-top"))||0;
  function layout(){
    const main=document.querySelector("main");
    if(!main)return;
    const w=innerWidth,h=innerHeight;
    const force=coarse && h>w*1.05;
    document.body.classList.toggle("force-landscape",force);
    if(force){
      const top=tgTop();
      main.style.width=(h-top)+"px";
      main.style.height=w+"px";
      main.style.top=top+"px";
    }else{
      main.style.width=main.style.height=main.style.top="";
    }
    window.dispatchEvent(new Event("last-one-layout"));
  }
  window.lastOneRotated=()=>document.body.classList.contains("force-landscape");
  // Screen delta → delta inside the rotated game.
  window.lastOneLocal=(dx,dy)=>window.lastOneRotated()?[dy,-dx]:[dx,dy];
  window.lastOneLayout=layout;
  addEventListener("resize",layout);
  addEventListener("orientationchange",()=>setTimeout(layout,250));
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",layout);else layout();
})();
