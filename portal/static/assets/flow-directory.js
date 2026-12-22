/* Enhance the existing, fully linked directory; never fetch per-App data here. */
(()=>{
  'use strict';
  let query='';
  const visibleByArea=new Map(), limit=24;
  const ranking=window.directoryRanking;
  function place(parent,nodes){
    nodes.forEach((node,i)=>{
      if(parent.children[i]!==node)parent.insertBefore(node,parent.children[i]||null);
    });
  }
  function mount(event){
    const root=document.querySelector('[data-flow-browser]');
    if(!root||root.dataset.ready||!window.HubRank)return;
    const el=s=>root.querySelector(s), all=s=>Array.from(root.querySelectorAll(s));
    const form=el('[data-flow-filters]'), names=['area','kind','format'];
    const field=k=>form.elements.namedItem(k);
    const flat=el('.fd-flat'), pager=el('[data-flow-pager]');
    const t=(zh,en)=>root.lang.startsWith('zh')?zh:en;
    const params=new URL(location.href).searchParams;
    let compact=params.get('view')==='all', page=Number(params.get('page'))||1;
    for(const k of names){
      field(k).value=params.get(k)||'';
      if(field(k).selectedIndex<0)field(k).selectedIndex=0;
    }
    field('reports').checked=params.get('reports')==='1';
    field('q').value=query;
    // No-script readers see every report. During locale switches the shared
    // navigation code restores each disclosure by its stable workflow anchor.
    if(!event)for(const docs of all('details.fd-samples'))docs.open=false;
    const reflect=window.mountHubDirectory(form,'area',filter);
    const groups=all('.fd-group').map(section=>{
      const area=section.dataset.area;
      const rows=[...section.querySelectorAll('.fd-row')].map((node,i)=>{
        if(node.id===location.hash.slice(1))visibleByArea.set(area,Math.max(3,i+1));
        return {area,node,match:ranking.bind(node,t),formats:JSON.parse(node.dataset.formats)};
      });
      return {section,area,rows,slot:section.querySelector('.fd-items'),toggle:section.querySelector('[data-expand]')};
    });
    const rows=groups.flatMap(g=>g.rows).sort((a,b)=>a.node.dataset.app.localeCompare(b.node.dataset.app,'en'));
    // The raw HTML opens the version landing even when scripts are blocked.
    if(window.hubURL)for(const a of all('.fd-versions a')){
      a.href=window.hubURL(a.pathname+'index.html');
    }
    function sync(){
      if(!/^https?:$/.test(location.protocol))return;
      const url=new URL(location.href), p=url.searchParams;
      const set=(k,v)=>v?p.set(k,v):p.delete(k);
      for(const k of names)set(k,field(k).value);
      set('reports',field('reports').checked?'1':'');
      set('view',compact?'all':'');
      set('page',compact&&page>1&&!query?page:'');
      // Keep free text in this document only, including during language changes.
      if(url.href!==location.href)history.replaceState(history.state,'',url);
    }
    const search=ranking.search(form,rows.map(r=>r.node.dataset.app),t,render);
    function update(typing=false){
      query=field('q').value;
      search(typing);
    }
    function render(q){
      const [area,kind,format]=names.map(k=>field(k).value);
      const reports=field('reports').checked;
      const filtering=!!(q.text||area||kind||format||reports);
      for(const r of rows){
        const keep=(!area||r.area===area)&&(!kind||r.node.dataset.kind===kind)&&
          (!format||r.formats.includes(format))&&(!reports||r.node.dataset.reports==='1');
        r.score=keep?r.match(q):-1;
      }
      const byRank=(a,b)=>b.score-a.score;
      const n=rows.filter(r=>r.score>=0).length, pages=Math.max(1,Math.ceil(n/limit));
      page=Number.isInteger(page)?Math.max(1,Math.min(page,pages)):1;
      for(const b of all('[data-view]'))b.setAttribute('aria-pressed',String((b.dataset.view==='all')===compact));
      const activeFilters=['kind','format'].filter(k=>field(k).value).map(k=>field(k).selectedOptions[0].textContent);
      if(reports)activeFilters.push(t('有示例报告','Has example reports'));
      reflect(filtering,activeFilters);
      el('[data-result]').textContent=[...activeFilters,t('匹配 '+n+' 个工作流',n+' matching workflow'+(n===1?'':'s'))].join(' · ');
      el('[data-flow-empty]').hidden=n>0;
      flat.hidden=!compact||!n;
      for(const g of groups){
        const ordered=q.text?[...g.rows].sort(byRank):g.rows;
        const hits=ordered.filter(r=>r.score>=0), count=hits.length;
        g.section.hidden=compact||!count;
        if(compact)continue;
        g.score=q.text?(hits[0]?.score??-1):0;
        place(g.slot,ordered.map(r=>r.node));
        g.section.querySelector('[data-count]').textContent=count;
        const start=filtering?limit:3;
        const shown=Math.max(start,visibleByArea.get(g.area)??0);
        const visible=new Set(hits.slice(0,shown));
        g.rows.forEach(r=>r.node.hidden=!visible.has(r));
        if(g.toggle){
          g.toggle.hidden=count<=start;
          g.toggle.setAttribute('aria-expanded',String(shown>start));
          const more=Math.min(limit,count-shown);
          g.toggle.dataset.groupLimit=String(more>0?shown+more:0);
          g.toggle.textContent=more<=0?t('收起','Show fewer'):t('再看 '+more+' 个工作流','Show '+more+' more');
        }
      }
      if(compact){
        const ordered=q.text?[...rows].sort(byRank):rows;
        place(flat,ordered.map(r=>r.node));
        let i=0;
        for(const r of ordered){
          r.node.hidden=r.score<0||Math.floor(i++/limit)!==page-1;
        }
      }else{
        place(flat.parentNode,[...groups].sort(byRank).map(g=>g.section));
      }
      pager.hidden=!compact||pages===1;
      pager.querySelector('[data-prev]').disabled=page===1;
      pager.querySelector('[data-next]').disabled=page===pages;
      el('[data-page]').textContent=page+' / '+pages;
      sync();
    }
    function filter(e){page=1;visibleByArea.clear();update(e?.target===field('q'))}
    form.addEventListener('submit',e=>{e.preventDefault();filter()});
    field('q').addEventListener('input',filter);
    form.addEventListener('change',e=>{if(e.target!==field('q'))filter()});
    for(const b of all('[data-view]'))b.addEventListener('click',()=>{
      if(compact===(b.dataset.view==='all'))return;
      compact=!compact;page=1;update();
    });
    for(const {area,toggle,section} of groups)toggle?.addEventListener('click',()=>{
      const next=Number(toggle.dataset.groupLimit);
      if(next)visibleByArea.set(area,next);else visibleByArea.delete(area);
      const hidden=[...section.querySelectorAll('.fd-row[hidden]')];
      update();
      if(!next)section.scrollIntoView({block:'nearest'});
      else hidden.find(row=>!row.hidden)?.querySelector('h3 a')?.focus({preventScroll:true});
    });
    for(const [name,step] of [['prev',-1],['next',1]])pager.querySelector('[data-'+name+']').addEventListener('click',()=>{
      page+=step;update();
      el('.dk-bar').scrollIntoView({block:'start'});
      el('.fd-flat .fd-row:not([hidden]) h3 a')?.focus({preventScroll:true});
    });
    root.dataset.ready='1';
    form.hidden=el('.fd-toggle').hidden=false;
    update();
  }
  mount();
  addEventListener('atlas-content-mounted',mount);
})();
