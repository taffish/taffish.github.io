/* No scripts from the map. All content and destinations already exist in HTML. */
(()=>{
 let dispose=()=>{},memory=null;
 function mount(){
  dispose();const root=document.querySelector('[data-field-guide]');if(!root){memory=null;return}
  const key=root.dataset.fieldGuide,abort=new AbortController(),on=(e,t,f)=>e.addEventListener(t,f,{signal:abort.signal});
  const list=[...root.querySelectorAll('[data-route]')],pick=[...root.querySelectorAll('[data-pick]')],reduce=matchMedia('(prefers-reduced-motion: reduce)');
  let active=list.find(x=>'#'+x.id===location.hash)||(memory?.key===key&&list.find(x=>x.dataset.route===memory.route))||list[0];
  let node=memory?.key===key&&memory?.route===active.dataset.route?memory.node:null,timer=null;
  const lang=()=>document.documentElement.lang.startsWith('zh'),ids=()=>active.dataset.stops.split(' ');
  const stop=()=>{clearInterval(timer);timer=null};
  function paint(pulse=false){
   if(!ids().includes(node))node=ids()[0];const idx=ids().indexOf(node);
   for(const r of list){r.hidden=r!==active;r.querySelector('.fg-control').hidden=false}
   for(const a of pick)a.setAttribute('aria-current',String(a.dataset.pick===active.dataset.route));
   for(const box of active.querySelectorAll('[data-fiche]'))box.hidden=box.dataset.fiche!==node;
   for(const el of active.querySelectorAll('[data-station]')){if(el.dataset.station===node)el.setAttribute('aria-current','step');else el.removeAttribute('aria-current')}
   for(const e of active.querySelectorAll('.fg-edge')){
    const inbound=e.dataset.to===node;e.classList.toggle('is-in',inbound);e.classList.toggle('is-out',e.dataset.from===node);e.classList.remove('ping');
    if(inbound&&pulse&&!reduce.matches){e.getBoundingClientRect();e.classList.add('ping')}
   }
   const q=s=>active.querySelector(s);q('[data-prev]').disabled=idx===0;q('[data-next]').disabled=idx===ids().length-1;
   q('[data-play]').disabled=reduce.matches;q('[data-play]').setAttribute('aria-pressed',String(!!timer));
   q('[data-play]').textContent=timer?(lang()?'暂停':'Pause'):(lang()?'播放讲解':'Play tour');q('output').textContent=(idx+1)+' / '+ids().length;
   memory={key,route:active.dataset.route,node};
  }
  function step(i){const s=ids();node=s[Math.min(s.length-1,Math.max(0,s.indexOf(node)+i))];if(node===s.at(-1))stop();paint(true)}
  on(root,'click',ev=>{
   if(ev.button||ev.ctrlKey||ev.metaKey||ev.altKey||ev.shiftKey)return;
   const a=ev.target.closest('[data-pick],[data-station],[data-inspect],[data-prev],[data-next],[data-play]');if(!a||!root.contains(a))return;
   ev.preventDefault();
   if(a.hasAttribute('data-play')){
    if(timer){stop();paint();return}if(reduce.matches)return;
    if(node===ids().at(-1))node=ids()[0];
    timer=setInterval(()=>{if(document.hidden){stop();paint()}else step(1)},2300);paint();return;
   }
   stop();
   if(a.dataset.pick){active=list.find(r=>r.dataset.route===a.dataset.pick);node=null;history.replaceState(history.state,'','#'+active.id);paint();return}
   if(a.hasAttribute('data-prev')||a.hasAttribute('data-next')){step(a.hasAttribute('data-prev')?-1:1);return}
   node=a.dataset.station||a.dataset.inspect;paint(true);
   if(matchMedia('(max-width:760px)').matches&&a.dataset.station)active.querySelector('.fg-inspector').scrollIntoView({block:'start',behavior:'instant'});
  });
  on(reduce,'change',()=>{stop();paint()});on(document,'visibilitychange',()=>{if(document.hidden){stop();paint()}});
  dispose=()=>{stop();abort.abort()};on(window,'pagehide',stop);paint();
 }
 mount();window.addEventListener('atlas-content-mounted',mount);
})();
