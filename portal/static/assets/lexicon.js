// Browsing is static. On the first search/filter request, load only the facet
// table and the existing homepage records needed for the visible result page.
(()=>{
  'use strict';
  const model=window.HubLex;
  const {esc,link}=model;
  const names=['app','version','kind','format','stdin','result'];
  const number=n=>n.toLocaleString('en-US');
  function mount(){
    const root=document.querySelector('[data-lexicon]');
    if(!root||root.hasAttribute('data-ready')||!window.hubLookup)return;
    const find=s=>root.querySelector(s);
    const cn=document.documentElement.lang.startsWith('zh'),lang=cn?'zh':'en',t=(a,b)=>cn?a:b;
    const form=find('form'),field=k=>form.elements.namedItem(k),q=field('q');
    const home=!!field('view'),view=()=>field('view')?.value||'tasks';
    const scoped=root.dataset,compare=!!scoped.task;
    const matches=find('[data-matches]'),content=find('[data-static]'),summary=find('[data-summary]');
    const note=content.querySelector('aside.lx-notes');
    const lookup=window.hubLookup,query=new URL(location.href).searchParams;
    const base=new URL('/'+lang+'/',location.href);
    const commands=t('命令与参数','Commands and parameters');
    const tasks=[...root.querySelectorAll('[data-action]')];
    const actionNames=new Map(tasks.map(b=>[b.dataset.action,b.closest('details').querySelector('b').textContent]));
    const labels={tasks:t('任务','tasks'),formats:t('格式','formats'),apps:t('应用','apps')};
    let ticket=0,debounce,data,versions,loaded=false;
    let task=actionNames.has(query.get('task'))?query.get('task'):'';
    let page=Math.max(1,parseInt(query.get('n'),10)||1);
    let panel=query.get('show');
    const opts=(key,values)=>{
      const select=field(key);
      select.replaceChildren(select.options[0],...values.map(([v,label])=>new Option(label,v)));
    };
    const choose=(key,v)=>{const select=field(key);select.value=v||'';if(select.selectedIndex<0)select.selectedIndex=0;};
    function fillVersions(value){
      const app=field('app').value;
      const v=versions.filter(([a],i)=>a===app&&data.editions[i]).sort(model.compareVersion);
      opts('version',v.map(([,release])=>[release,release]));
      field('version').disabled=!app;
      choose('version',value);
    }
    async function facets(){
      if(loaded)return;
      const [lex,meta]=await Promise.all([lookup.load('lex'),lookup.load('meta')]);
      if(loaded||!root.isConnected)return;
      data=lex;versions=meta.v;
      const apps=[...new Set(versions.filter((v,i)=>data.editions[i]).map(v=>v[0]))].sort();
      opts('app',apps.map(a=>[a,a]));
      opts('format',data.formats.map(f=>[f,f.toUpperCase()]));
      const outputs={file:'文件',directory:'目录','side-effect':'其他副作用'};
      opts('result',data.results.map(k=>[k,cn&&Object.hasOwn(outputs,k)?outputs[k]:k]));
      for(const name of names)if(name!=='version'){
        choose(name,scoped[name]||query.get(name));
        field(name).disabled=!!scoped[name];
      }
      fillVersions(query.get('version'));
      loaded=true;
    }
    function updateAddress(){
      const url=new URL(location.href);
      for(const key of ['q','view','task','n','show',...names])url.searchParams.delete(key);
      if(q.value.trim())url.searchParams.set('q',q.value.trim());
      if(home&&view()!=='tasks')url.searchParams.set('view',view());
      if(task)url.searchParams.set('task',task);
      if(loaded)for(const k of names)if(!scoped[k]&&field(k).value)url.searchParams.set(k,field(k).value);
      if(panel)url.searchParams.set('show',panel);
      if(page>1)url.searchParams.set('n',page);
      if(url.href!==location.href)history.replaceState(history.state,'',url);
    }
    function remember(e){
      const a=e.target.closest('a[href]');
      if(!a||a.origin!==location.origin||e.defaultPrevented||e.button||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
      try{
        const visit={from:location.href,to:a.href,at:Date.now(),y:scrollY};
        if(a.pathname===base.pathname+'app.html')sessionStorage.setItem('hub.lexicon.visit',JSON.stringify(visit));
        sessionStorage.setItem('hub.lexicon.position',JSON.stringify(visit));
      }catch{}
    }
    function resume(){
      try{
        const key='hub.lexicon.position',saved=JSON.parse(sessionStorage.getItem(key));
        if(saved?.from!==location.href||Date.now()-saved.at>3600000)return;
        sessionStorage.removeItem(key);
        const a=[...root.querySelectorAll('a')].find(a=>a.href===saved.to);
        if(!a)return;
        for(let el=a.parentElement;el&&el!==root;el=el.parentElement)if(el.matches('details'))el.open=true;
        a.focus({preventScroll:true});
        scrollTo({top:saved.y,behavior:'instant'});
        if(a.getBoundingClientRect().top<60||a.getBoundingClientRect().bottom>innerHeight)a.scrollIntoView({block:'center',behavior:'instant'});
      }catch{}
    }

    function reportError(){
      matches.hidden=false;
      matches.setAttribute('aria-busy','false');
      matches.innerHTML='<p class="lx-error">'+t('搜索索引加载失败。可继续浏览下方目录。','Search unavailable. Browse the directory below.')+
        ' <button type="button" data-retry>'+t('重试','Retry')+'</button></p>';
      content.hidden=false;
      summary.textContent='';
      delete scoped.searching;
    }
    async function results(mine,jump){
      const query=q.value.trim(),valid=()=>mine===ticket&&root.isConnected;
      const filters=Object.fromEntries(names.map(k=>[k,field(k).value]));
      filters.task=scoped.task||task;
      matches.hidden=false;matches.setAttribute('aria-busy','true');
      const {ids,selected,meta,standalone,intent,apps,notes}=await lookup.query(query);
      if(!valid())return;
      const {use,direct}=model.select(data,versions,filters,query&&!standalone?ids:null,selected,compare);
      const per=25,both=use.length>0&&direct.length>0;
      const showRefs=both?(panel?panel==='refs':lookup.terms(query).some(token=>token.startsWith('!-'))):direct.length>0;
      const pages=Math.max(1,Math.ceil((showRefs?direct:use).length/per));
      page=Math.min(page,pages);
      updateAddress();
      const part=showRefs?[]:use.slice((page-1)*per,page*per),ref=showRefs?direct.slice((page-1)*per,page*per):[];
      const blocks=new Map();
      const visible=part.flatMap(group=>group.map(([id])=>id)).concat(ref.map(([id])=>id));
      await Promise.all([...new Set(visible.map(id=>Math.floor(id/meta.b)))].map(async n=>blocks.set(n,await lookup.load('r'+n))));
      if(!valid())return;
      const record=id=>blocks.get(Math.floor(id/meta.b))[id%meta.b];
      const url=(i,r)=>hubURL(new URL(versions[i][2].replace(/index\.html$/,'')+
        r.replace(/#(usage|parameter)-(.+)$/,'?$1=$2#$1-$2'),base));
      // A word may also be a format. Report its actual mention location, never
      // narrow a free-text query to file inputs based on that coincidence.
      const mentioned=intent?.types?.[0]||lookup.terms(query).find(token=>data.formats.includes(token));
      const cfg={record,versions,url,data,format:filters.format||mentioned,compare,guide:'guide' in scoped,lang,notes,explain:window.HubIntent.explain};
      const list=part.length?'<ul class="lookup-list">'+part.map(g=>model.listing(g,cfg)).join('')+'</ul>':'';
      const references=ref.map(([id,vs])=>{
        const r=record(id),v=vs[0];
        const title=r[cn?4:5],kind=r[0]==='command'?t('命令','Command'):t('参数','Parameter');
        const others=vs.slice(1).map(i=>link(url(i,r[1]),versions[i][1])).join(' · ');
        return '<li>'+link(url(v,r[1]),title)+'<small>'+esc(kind+' · '+versions[v][0]+' '+versions[v][1]+' · #'+r[2])+'</small>'+
          (others?'<details><summary>'+t('其他版本','Other versions')+'</summary>'+others+'</details>':'')+'</li>';
      }).join('');
      const block=references?'<ul class="lookup-list lx-refs">'+references+'</ul>':'';
      const tabs=both?'<div class="dk-choices lx-tabs" role="group" aria-label="'+t('匹配类型','Result type')+
        '"><button type="button" data-show="uses" aria-pressed="'+!showRefs+'">'+t('用法','Uses')+' '+number(use.length)+
        '</button><button type="button" data-show="refs" aria-pressed="'+showRefs+'">'+commands+' '+number(direct.length)+'</button></div>':'';
      const nav=pages>1?'<nav class="lookup-pager">'+
        (page>1?'<button type="button" data-page="'+(page-1)+'">'+t('上一页','Previous')+'</button>':'')+
        '<span>'+page+' / '+pages+'</span>'+
        (page<pages?'<button type="button" data-page="'+(page+1)+'">'+t('下一页','Next')+'</button>':'')+'</nav>':'';
      const total=use.length+direct.length;
      const count=[number(use.length)+(compare?t(' 条版本记录',' version entries'):t(' 个用法组',' usage groups'))];
      if(direct.length)count.push(number(direct.length)+t(' 条命令或参数',' reference entries'));
      summary.textContent=(both?[]:showRefs?[count.at(-1)]:count).concat(tags()).join(' · ');
      if(intent)summary.textContent+=' · '+window.HubIntent.describe(intent,cn)+t('（请核对条件）',' (check requirements)');
      matches.innerHTML=total?(tabs+(note?note.outerHTML:'')+block+list+nav):
        '<p data-lex-empty>'+t('没有匹配项。换个关键词，或减少筛选条件。','No matches. Try another term or remove a filter.')+'</p>';
      // Related Apps are navigational leads; never count them as uses or
      // let an App card bypass a use-specific filter.
      if(query&&page===1&&(intent||!total)&&!Object.values(filters).some(Boolean)){
        const leads=ids.filter(i=>i<meta.v.length&&(!selected||selected.includes(i)));
        const items=[...new Map(leads.map(i=>[meta.v[i][0],i]).reverse()).values()].reverse().slice(0,6);
        if(items.length){
          if(!total)matches.innerHTML='<p data-lex-empty>'+t('没有直接匹配的结构化用法。','No matching structured use.')+'</p>';
          matches.insertAdjacentHTML('beforeend','<section class="lx-leads"><h3>'+t('相关应用','Related apps')+
            '</h3><p>'+t('来自应用简介或标签，具体操作请核对原版帮助。','From descriptions or tags. Check the original help for the requested operation.')+
            '</p><ul class="lx-related">'+items.map(i=>{
              const why=window.HubIntent.explain(notes?.get(i),cn);
              return '<li>'+link(hubURL(new URL(meta.v[i][2],base)),meta.v[i][0]+' '+meta.v[i][1])+
                (why?'<small>'+esc(why)+'</small>':'')+'</li>';
            }).join('')+'</ul></section>');
        }
      }
      matches.setAttribute('aria-busy','false');
      if(jump){
        const first=matches.querySelector('li>a');
        first?.focus({preventScroll:true});
        find('.dk-active').scrollIntoView({block:'start',behavior:'instant'});
      }else resume();
    }

    const tags=()=>[...(task?[actionNames.get(task)]:[]),
      ...names.filter(k=>!scoped[k]&&field(k).value).map(k=>field(k).closest('label').firstChild.textContent+
        t('：',': ')+field(k).selectedOptions[0].textContent)];
    const reflect=mountHubDirectory(form,'view',()=>refresh(),()=>{
      task='';
      for(const key of ['q','task','n','view',...names])query.delete(key);
      if(loaded){
        for(const k of names)choose(k,scoped[k]);
        fillVersions('');
      }
      refresh();
    });
    async function refresh({restore=false,jump=false,typing=false,choosePanel=false}={}){
      const mine=++ticket;
      clearTimeout(debounce);
      if(!restore&&!jump){page=1;if(!choosePanel)panel=null;}
      for(const el of root.querySelectorAll('[data-section]'))el.hidden=el.dataset.section!==view();
      if(home){
        const n=find('[data-section="'+view()+'"]').querySelectorAll(view()==='tasks'?'details':'li').length;
        find('.lx-counter').textContent=number(n)+(cn?' 项':' '+labels[view()]);
      }
      try{
        if(q.value.trim()||task||(!loaded&&names.some(k=>query.has(k)))||!find('[data-filter-panel]').hidden)await facets();
        if(mine!==ticket||!root.isConnected)return;
        const active=tags(),search=!!q.value.trim()||active.length>0;
        reflect(search,active);
        content.hidden=search;
        matches.hidden=!search;
        root.toggleAttribute('data-searching',search);
        updateAddress();
        if(!search){
          matches.replaceChildren();
          if(restore)resume();
          return;
        }
        matches.setAttribute('aria-busy','true');
        summary.textContent=[t('正在查找…','Searching…'),...active].join(' · ');
        const run=()=>results(mine,jump).catch(()=>{if(ticket===mine)reportError();});
        if(typing)debounce=setTimeout(run,145);else await run();
      }catch{if(mine===ticket)reportError();}
    }
    if(home&&['tasks','formats','apps'].includes(query.get('view')))choose('view',query.get('view'));
    q.value=query.get('q')||'';
    q.maxLength=180;
    form.addEventListener('submit',e=>{e.preventDefault();refresh();});
    q.addEventListener('input',e=>{if(!e.isComposing)refresh({typing:true});else ++ticket;});
    q.addEventListener('compositionend',()=>refresh({typing:true}));
    form.addEventListener('change',e=>{
      if(e.target===q)return;
      if(e.target===field('app'))fillVersions('');
      refresh();
    });
    find('[data-filter-toggle]').addEventListener('click',()=>{
      if(!find('[data-filter-panel]').hidden)facets().catch(reportError);
    });
    for(const button of tasks){
      button.hidden=false;
      button.addEventListener('click',()=>{
        task=button.dataset.action;
        q.focus({preventScroll:true});
        refresh({jump:true});
      });
    }
    root.addEventListener('click',remember);
    matches.addEventListener('click',e=>{
      if(e.target.dataset.show){
        panel=e.target.dataset.show;
        refresh({choosePanel:true}).then(()=>find('[data-show][aria-pressed=true]')?.focus({preventScroll:true}));
      }
      if(e.target.hasAttribute('data-page')){
        page=Number(e.target.dataset.page);
        refresh({jump:true});
      }
      if(e.target.hasAttribute('data-retry'))refresh();
    });
    form.hidden=false;
    root.dataset.ready='';
    refresh({restore:true});
  }
  mount();
  window.addEventListener('atlas-content-mounted',mount);
})();
