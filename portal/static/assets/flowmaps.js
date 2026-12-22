/* Progressive narration, using only text/IDs already present in the static guide. */
(()=>{
  'use strict';
  let dispose=()=>{};
  function mount(){
    dispose();dispose=()=>{};
    const root=document.querySelector('[data-flow-map]');if(!root)return;
    const pick=k=>root.querySelector('[data-fm-'+k+']'), all=k=>Array.from(root.querySelectorAll('[data-fm-'+k+']'));
    const selector=pick('route'),play=pick('play'),next=pick('next'),prev=pick('prev'),status=pick('status'),caption=pick('caption');
    const cards=new Map(all('route-card').map(n=>[n.dataset.fmRouteCard,n])), nodes=new Map(all('node').map(n=>[n.dataset.fmNode,n]));
    const stations=all('station'),edges=all('edge');
    const zh=document.documentElement.lang.startsWith('zh'),t=(z,e)=>zh?z:e;
    const motion=matchMedia('(prefers-reduced-motion: reduce)');
    let timer=null,pos=-1,started=false;
    const listeners=new AbortController(), listen=(el,type,fn)=>el.addEventListener(type,fn,{signal:listeners.signal});
    function stops(){return cards.get(selector.value).dataset.stops.split(' ');}
    function stop(){if(timer!==null){clearInterval(timer);timer=null;}}
    function draw(){
      const r=selector.value, card=cards.get(r), path=stops(), id=path[pos],n=nodes.get(id);
      for(const s of [...stations,...edges])s.classList.toggle('fm-other',started&&!s.dataset.routes.split(' ').includes(r));
      // Illuminate all documented incoming connections for this stop/route,
      // never the pair of adjacent narration steps by implication.
      for(const e of edges)e.classList.toggle('fm-incoming',e.dataset.to===id&&e.dataset.routes.split(' ').includes(r));
      for(const s of stations)s.classList.toggle('fm-at',s.dataset.fmStation===id);
      for(const [i,node] of nodes){if(i===id)node.setAttribute('aria-current','step');else node.removeAttribute('aria-current');}
      play.textContent=timer!==null?t('暂停','Pause'):pos===path.length-1?t('重新播放','Replay'):t('播放讲解','Play tour');
      play.disabled=motion.matches;play.setAttribute('aria-pressed',String(timer!==null));
      play.title=motion.matches?t('已启用减少动态，请使用上一步或下一步','Reduced motion is enabled; use Previous and Next'):'';
      prev.disabled=pos<=0;next.disabled=pos>=path.length-1;
      status.textContent=pos<0?t('待开始 · ','Ready · ')+path.length+t(' 个讲解步骤',' stages'):t('第 ','Step ')+(pos+1)+' / '+path.length+' · '+n.querySelector('h3').textContent;
      caption.querySelector('strong').textContent=n?n.querySelector('h3').textContent:card.querySelector('h3').textContent;
      caption.querySelector('p').textContent=(n?n.querySelector('[data-node-detail]'):card.querySelector('[data-route-note]')).textContent;
      caption.querySelector('a').setAttribute('href',id?'#stage-'+id:'#map-steps');
    }
    function advance(step){
      started=true;pos=Math.min(stops().length-1,Math.max(0,pos+step));
      if(pos===stops().length-1)stop();
      draw();
    }
    listen(selector,'change',()=>{stop();pos=-1;started=true;draw();});
    listen(next,'click',()=>{stop();advance(1);});
    listen(prev,'click',()=>{stop();advance(-1);});
    listen(play,'click',()=>{
      if(timer!==null){stop();draw();return;}
      if(motion.matches)return;
      if(pos>=stops().length-1)pos=-1;
      if(pos<0)pos=0;
      started=true;
      timer=setInterval(()=>{if(!root.isConnected||document.hidden){stop();return;}advance(1);},3500);
      draw();
    });
    listen(motion,'change',()=>{stop();draw();});
    listen(document,'visibilitychange',()=>{if(document.hidden){stop();draw();}});
    listen(window,'pagehide',()=>{stop();draw();});
    dispose=()=>{stop();listeners.abort();};
    pick('controls').hidden=false;draw();
  }
  mount();window.addEventListener('atlas-content-mounted',mount);
})();
