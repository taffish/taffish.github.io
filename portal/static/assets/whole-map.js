/* Same document and static fragment links remain usable without JavaScript. */
(()=>{
  'use strict';
  let dispose=()=>{}, reading=null;
  function mount(){
    dispose();dispose=()=>{};
    const stopAll=[];
    for(const block of document.querySelectorAll('[data-whole-map]')){
      const abort=new AbortController(), on=(el,event,fn)=>el.addEventListener(event,fn,{signal:abort.signal});
      const one=s=>block.querySelector(s), all=s=>Array.from(block.querySelectorAll(s));
      const keys=new Map(all('[data-metro-route]').map(el=>[el.dataset.metroRoute,el]));
      const notes=new Map(all('[data-wm-note]').map(el=>[el.dataset.wmNote,el]));
      const stations=all('[data-fm-station]'),tracks=all('.metro-track'),pulses=all('.metro-travel');
      const toolbar=one('[data-wm-toolbar]'),prev=one('[data-wm-prev]'),next=one('[data-wm-next]'),play=one('[data-wm-play]');
      const caption=one('[data-whole-caption]'),title=caption.querySelector('strong'),text=caption.querySelector('p'),link=caption.querySelector('a');
      const reduce=window.matchMedia('(prefers-reduced-motion: reduce)'), zh=document.documentElement.lang.startsWith('zh');
      const t=(a,b)=>zh?a:b;
      const key=hubPath(location.href).replace(/\/(?:zh|en)\/apps\//,'/apps/');
      let route='all',stage=null,timer=null;
      if(reading?.key===key&&keys.has(reading.route)){
        route=reading.route;stage=notes.has(reading.stage)?reading.stage:null;
      }
      const list=()=>keys.get(route)?.dataset.stops?.split(' ')||[];
      const stop=()=>{if(timer!==null){clearInterval(timer);timer=null;}};
      const quiet=()=>{for(const p of pulses)p.classList.remove('is-moving');};
      function paint(animate=false){
        quiet();
        const seq=list(),pos=seq.indexOf(stage),key=keys.get(route),note=notes.get(stage);
        for(const [id,el] of keys)el.setAttribute('aria-current',String(id===route));
        for(const el of stations){
          el.classList.toggle('is-current',el.dataset.fmStation===stage);
          el.classList.toggle('is-muted',route!=='all'&&!el.dataset.routes.split(' ').includes(route));
        }
        for(const el of tracks)el.classList.toggle('is-muted',route!=='all'&&el.dataset.route!==route);
        toolbar.hidden=route==='all';
        prev.disabled=pos<1;next.disabled=!seq.length||pos===seq.length-1;play.disabled=reduce.matches;
        play.setAttribute('aria-pressed',String(timer!==null));
        play.textContent=timer!==null?t('暂停','Pause'):t('播放讲解','Play tour');
        caption.hidden=!note&&route==='all';
        if(!caption.hidden){
          title.textContent=note?.dataset.label||key.querySelector('span')?.textContent||'';
          text.textContent=note?.textContent||key.dataset.note||'';
          const station=stations.find(el=>el.dataset.fmStation===stage);
          link.href=(station||key).getAttribute('href');
        }
        if(!animate||reduce.matches||document.hidden)return;
        const moving=pulses.filter(el=>(route==='all'||route===el.dataset.pulseRoute)&&(!stage||el.parentNode.dataset.to===stage));
        if(moving.length)block.getBoundingClientRect();
        for(const p of moving){
          const delay=stage?0:Math.max(0,seq.indexOf(p.parentNode.dataset.from))*70;
          p.style.setProperty('--delay',delay+'ms');p.classList.add('is-moving');
        }
      }
      function choose(id){stop();route=id;stage=null;paint(route!=='all');}
      const modified=e=>e.button||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey;
      for(const [id,el] of keys)on(el,'click',e=>{if(modified(e))return;e.preventDefault();choose(id);});
      for(const el of stations)on(el,'click',e=>{
        if(modified(e))return;e.preventDefault();stop();stage=el.dataset.fmStation;
        if(route!=='all'&&!list().includes(stage))route='all';
        paint(true);
      });
      function step(n){const seq=list();if(!seq.length)return;const i=Math.max(0,Math.min(seq.length-1,seq.indexOf(stage)+n));
        stage=seq[i];if(i===seq.length-1)stop();paint(true);}
      on(prev,'click',()=>{stop();step(-1);});on(next,'click',()=>{stop();step(1);});
      on(play,'click',()=>{
        if(timer!==null){stop();paint();return;}
        if(reduce.matches||!list().length)return;
        if(stage===list().at(-1))stage=null;
        timer=setInterval(()=>{if(document.hidden||!block.isConnected){stop();return;}step(1);},3000);
        if(stage===null)step(1);else paint();
      });
      on(reduce,'change',()=>{stop();paint();});on(document,'visibilitychange',()=>{if(document.hidden){stop();paint();}});
      on(window,'pagehide',()=>{stop();paint();});
      stopAll.push(()=>{reading={key,route,stage};stop();quiet();abort.abort();});
      paint();
    }
    if(!stopAll.length)reading=null;
    dispose=()=>{for(const fn of stopAll)fn();};
  }
  mount();window.addEventListener('atlas-content-mounted',mount);
})();
