/* Progressive local DOM search. A parameter always links to its declaring process. */
(()=>{
  'use strict';
  const norm=s=>s.normalize('NFKC').toLowerCase();
  function mount(){
    window.__rdResize?.disconnect();
    const root=document.querySelector('.app-shell');if(!root||root.dataset.refReady)return;
    root.dataset.refReady='true';
    const header=document.querySelector('.site-header'),bar=root.querySelector('[data-ref-toolbar]');
    if(!bar)return;
    function size(){root.style.setProperty('--rd-header',(getComputedStyle(header).position==='sticky'?Math.ceil(header.getBoundingClientRect().height):0)+'px');root.style.setProperty('--rd-tools',Math.ceil(bar.getBoundingClientRect().height)+'px');}
    if(window.ResizeObserver){window.__rdResize=new ResizeObserver(size);window.__rdResize.observe(header);window.__rdResize.observe(bar);}size();
    if(!root.querySelector('[data-manual-query]'))return;
    const search=root.querySelector('[data-manual-query]'), clear=root.querySelector('[data-ref-clear]'),
      filter=root.querySelector('[data-ref-filter]'),status=root.querySelector('[data-ref-status]'),
      empty=root.querySelector('[data-ref-empty]'),toolbar=root.querySelector('[data-ref-toolbar]');
    const zh=document.documentElement.lang.startsWith('zh'), isTasks=root.dataset.reference!=='commands';
    let active=false;
    const groups=Array.from(root.querySelectorAll('[data-ref-group]'),node=>({
      node,common:norm(node.dataset.refGroup),detail:node.querySelector('details'),previous:false,
      shorts:node.dataset.refGroup.split(/\s+/).filter(t=>/^-[A-Za-z0-9]$/.test(t)),
      rows:Array.from(node.querySelectorAll('[data-ref-row]'),row=>[row,norm(row.dataset.refRow+' '+(row.querySelector('.qi-name,a')||row).textContent),(row.dataset.short||'').split(' ')])
    }));
    function draw(){
      const raw=search.value.trim().normalize('NFKC').split(/\s+/).filter(Boolean),short=raw.filter(t=>/^-[A-Za-z0-9]$/.test(t)),tokens=raw.filter(t=>!short.includes(t)).map(norm),has=!!raw.length;
      let n=0, matchedGroups=0;const matches=(text,opts)=>tokens.every(t=>text.includes(t))&&short.every(t=>opts.includes(t));
      for(const g of groups){
        const groupMatch=matches(g.common,g.shorts);let visible=0;
        for(const [row,txt,opts] of g.rows){const yes=groupMatch||matches(g.common+' '+txt,opts.concat(g.shorts));row.hidden=!yes;if(yes)visible++;}
        g.node.hidden=!(groupMatch||visible);
        if(!g.node.hidden)matchedGroups++;
        n+=visible;
        if(g.detail){
          if(has&&!active)g.previous=g.detail.open;
          if(has)g.detail.open=visible>0;
          else if(active)g.detail.open=g.previous;
        }
      }
      for(const section of root.querySelectorAll('[data-ref-kind]'))section.hidden=!section.querySelector('[data-ref-group]:not([hidden])');
      status.textContent=!has?'':isTasks?(zh?'匹配用法：'+n:'Matching usages: '+n):(zh?'匹配命令：'+matchedGroups+'，参数字段：'+n:'Matching commands: '+matchedGroups+' · input fields: '+n);
      clear.hidden=!search.value;empty.hidden=!has||matchedGroups>0;active=has;
    }
    filter.hidden=false;
    search.addEventListener('input',draw);clear.addEventListener('click',()=>{search.value='';draw();search.focus()});
  }
  mount();window.addEventListener('atlas-content-mounted',mount);
})();
