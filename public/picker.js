"use strict";
// Inside the phone shell the native <select> pop-up is drawn by iOS in portrait, not with the game.
// Replace it with an in-game list for every select on the page (menu, settings, flags).
(()=>{
  if(!document.documentElement.classList.contains("embedded"))return;
  const setValue=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,"value").set;
  function choose(sel,value){
    setValue.call(sel,value); // works for React-controlled selects too
    sel.dispatchEvent(new Event("input",{bubbles:true}));
    sel.dispatchEvent(new Event("change",{bubbles:true}));
  }
  function open(sel){
    const host=sel.closest("dialog[open]")||document.body;
    const shade=document.createElement("div");shade.className="pick-shade";
    const box=document.createElement("div");box.className="pick-box";
    const title=sel.getAttribute("aria-label")||sel.closest("label")?.firstChild?.textContent?.trim()||"Выбор";
    const h=document.createElement("b");h.textContent=title;box.append(h);
    for(const opt of sel.options){
      const b=document.createElement("button");b.type="button";b.textContent=opt.text;
      if(opt.value===sel.value)b.className="on";
      b.disabled=opt.disabled;
      b.onclick=e=>{e.stopPropagation();shade.remove();choose(sel,opt.value);};
      box.append(b);
    }
    shade.onclick=()=>shade.remove();
    shade.append(box);host.append(shade);
  }
  // Selects ignore taps (CSS); a tap on the spot where a select sits opens our list.
  document.addEventListener("click",e=>{
    if(e.target.closest?.(".pick-shade"))return;
    for(const sel of document.querySelectorAll("select")){
      const r=sel.getBoundingClientRect();
      if(!sel.disabled && r.width && e.clientX>=r.left && e.clientX<=r.right && e.clientY>=r.top && e.clientY<=r.bottom){
        e.preventDefault();e.stopPropagation();open(sel);return;
      }
    }
  },true);
})();
