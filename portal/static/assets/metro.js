/* Static route maps with an optional, explicitly selected educational tour. */
(()=>{'use strict';
let cleanup=()=>{};
function mount(){
  cleanup();cleanup=()=>{};
  const root=document.querySelector('[data-flow-map]'),sheet=root?.querySelector('.metro-sheet');
  if(!sheet)return;
  const q=s=>root.querySelector(s),all=s=>Array.from(root.querySelectorAll(s)), abort=new AbortController();
  const listen=(e,name,fn)=>e.addEventListener(name,fn,{signal:abort.signal});
  const cards=new Map(all('[data-fm-route-card]').map(n=>[n.dataset.fmRouteCard,n]));
  const stations=all('[data-fm-station]'),edges=all('[data-fm-edge]'),keys=all('[data-metro-route]');
  const nodes=new Map(all('[data-fm-node]').map(n=>[n.dataset.fmNode,n]));
  const title=q('[data-fm-caption] strong'),note=q('[data-fm-caption] p'),detail=q('[data-fm-caption] a');
  const play=q('[data-fm-play]'),prev=q('[data-fm-prev]'),next=q('[data-fm-next]'),status=q('[data-fm-status]'),extra=q('[data-metro-extra]');
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)'),t=(zh,en)=>document.documentElement.lang.startsWith('zh')?zh:en;
  let route='all',current=null,timer=null;
  const stops=()=>cards.get(route)?.dataset.stops.split(' ')||[];
  function stop(){clearInterval(timer);timer=null}
  function clearMotion(){for(const p of all('.metro-travel.is-moving'))p.classList.remove('is-moving')}
  function paint(){
    const seq=stops(),pos=seq.indexOf(current),node=nodes.get(current),card=cards.get(route);
    for(const k of keys)k.setAttribute('aria-current',String(k.dataset.metroRoute===route));
    for(const [id,el] of nodes){if(id===current)el.setAttribute('aria-current','step');else el.removeAttribute('aria-current')}
    for(const el of stations){el.classList.toggle('is-current',el.dataset.fmStation===current);el.classList.toggle('is-muted',!!card&&!el.dataset.routes.split(' ').includes(route))}
    for(const el of edges){
      el.classList.toggle('is-in',el.dataset.to===current&&(!card||el.dataset.routes.split(' ').includes(route)));
      for(const p of el.querySelectorAll('.metro-track'))p.classList.toggle('is-muted',!!card&&p.dataset.route!==route);
    }
    sheet.dataset.showExtra=String(extra?.checked===true);
    prev.disabled=!card||pos<=0;next.disabled=!card||pos>=seq.length-1;
    play.disabled=!card||reduced.matches;play.setAttribute('aria-pressed',String(!!timer));
    play.textContent=timer?t('暂停','Pause'):pos>=0&&pos===seq.length-1?t('重新播放','Replay'):t('播放讲解','Play tour');
    play.title=reduced.matches?t('已启用减少动态效果；可逐步阅读','Reduced motion is on; use step controls'):'';
    status.textContent=card?(pos<0?t('已选路线','Route selected'):t('第 ','Step ')+(pos+1)+' / '+seq.length):t('全图','All routes');
    title.textContent=node?node.querySelector('h3').textContent:card?card.querySelector('h3').textContent:t('先看全图，或点选一条路线','Explore the full map or select a route');
    note.textContent=(node?.querySelector('[data-node-detail]')||card?.querySelector('[data-route-note]'))?.textContent||'';
    detail.href=node?'#stage-'+current:card?'#route-'+route:'#map-steps';
    detail.textContent=node?t('查看本站工具与源码依据','Station tools and source'):card?t('查看本路线全部连接','See all connections for this route'):t('浏览全部步骤','Browse all stages');
  }
  function wave(node,runRoute=false){
    clearMotion();if(reduced.matches||document.hidden)return;
    const seq=stops(),moving=[];
    for(const e of edges){
      if(e.dataset.supplement==='true'&&!extra?.checked)continue;
      if(!runRoute&&e.dataset.to!==node)continue;
      for(const p of e.querySelectorAll('.metro-travel')){
        if(route!=='all'&&p.dataset.pulseRoute!==route)continue;
        moving.push(p);p.style.setProperty('--delay',runRoute?String(Math.max(0,seq.indexOf(e.dataset.from))*85)+'ms':'0ms');
      }
    }
    if(moving.length){sheet.getBoundingClientRect();for(const p of moving)p.classList.add('is-moving')}
  }
  function choose(r){stop();clearMotion();route=r;current=null;paint();if(r!=='all')wave(null,true)}
  for(const k of keys)listen(k,'click',e=>{if(e.button||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;e.preventDefault();choose(k.dataset.metroRoute)});
  for(const s of stations)listen(s,'click',e=>{if(e.button||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;e.preventDefault();stop();const k=s.dataset.fmStation;if(route!=='all'&&!stops().includes(k))route='all';current=k;paint();wave(k)});
  if(extra)listen(extra,'change',()=>{clearMotion();paint()});
  function step(dir){const seq=stops();if(!seq.length)return;const pos=Math.max(0,Math.min(seq.length-1,seq.indexOf(current)+dir));current=seq[pos];if(pos===seq.length-1)stop();paint();wave(current)}
  listen(prev,'click',()=>{stop();step(-1)});listen(next,'click',()=>{stop();step(1)});
  listen(play,'click',()=>{if(timer){stop();clearMotion();paint();return}if(reduced.matches||!stops().length)return;if(current===stops().at(-1))current=null;timer=setInterval(()=>{if(document.hidden||!sheet.isConnected){stop();return}step(1)},3000);if(current===null)step(1);else paint()});
  listen(reduced,'change',()=>{stop();clearMotion();paint()});listen(document,'visibilitychange',()=>{if(document.hidden){stop();clearMotion();paint()}});
  listen(window,'pagehide',()=>{stop();clearMotion();paint()});
  cleanup=()=>{stop();clearMotion();abort.abort()};q('[data-fm-controls]').hidden=false;
  q('[data-metro-extra-wrap]').hidden=!extra;paint();
}
mount();window.addEventListener('atlas-content-mounted',mount);
})();
