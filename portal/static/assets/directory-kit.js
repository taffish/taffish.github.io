// The directory and the Flow list share the same evidence and identity rules.
// Direct matches use existing rows. Task queries share the Hub search index;
// no per-App descriptions or usage pages are fetched here.
window.directoryRanking = (() => {
  function index(app,versions,fields){
    const {norm,identity,target}=window.HubRank;
    const {command}=fields;
    const buckets=['task','tags','summary','deps','reports','other'].map((kind,i)=>({
      kind, score:9-i, values:(fields[kind]||[]).map(norm).filter(Boolean)
    }));
    const filters=[app,command].map(norm);
    const releases=new Map(versions.map(v=>[norm(v),v]));
    const versionKeys=[...releases.keys()];
    // Exact dependency names can explain a hit more precisely than tags.
    const deps=new Map((fields.deps||[]).map(d=>[norm(d).replace(/^taf-/,''),d]));
    return function match(q){
      if(!q.text)return {score:0};
      if(q.version){
        const version=releases.get(target(q.text,app,command));
        return version?{score:400,version}:null;
      }
      if(q.apps){
        // Do not let a partial text hit or a version absent from this directory
        // masquerade as evidence for the requested task.
        const hit=q.apps.get(app);
        if(!hit||!Number.isFinite(hit.score)||!hit.version||releases.get(norm(hit.version))!==hit.version)return null;
        const score=hit.order==null?hit.score:q.apps.size-hit.order;
        return {score,version:hit.version,source:hit.source,hint:hit.hint};
      }
      const named=q.text.match(/^(?:taf-)?([\w.-]+)\s+([^!-].*)$/);
      if(named&&norm(named[1])===norm(app)&&!q.terms.some(w=>/^(?:--?|v?\d[\w.+-]*-r\d+$)/.test(w)))return {score:180,kind:'named'};
      const direct=identity(q.text,app,command);
      if(direct)return {score:100*direct};
      const version=releases.get(q.text);
      if(version)return {score:90,version};
      if(/^\d[\w.+-]*-r\d+$/.test(q.text))return null;
      let score=0, kind='', dep;
      for(const term of q.terms){
        if(filters.some(x=>x.includes(term))){score+=16;continue}
        const hit=buckets.find(b=>b.values.some(s=>s.includes(term)));
        if(!hit&&!versionKeys.some(v=>v.includes(term)))return null;
        score+=hit?.score||3;
        kind ||= hit?.kind||'version';
        dep ||= deps.get(term.replace(/^taf-/,''));
      }
      return {score:score/q.terms.length,kind,dep};
    };
  }
  function query(value){
    const {norm,tokens,parse}=window.HubRank;
    const text=norm(value);
    return {text,terms:tokens(text),version:parse(text).version};
  }
  function search(form,names,t,render){
    const exact=new Set(names.map(window.HubRank.norm));
    const input=form.elements.q, status=form.querySelector('[role=status]');
    let timer, ticket=0, cached, pending;
    return function request(typing=false,update=true){
      const seq=++ticket,raw=input.value,q=query(raw);
      clearTimeout(timer);
      if(pending?.raw!==raw)pending=null;
      const current=()=>seq===ticket&&form.isConnected&&raw===input.value;
      function finish(result){
        render(result,update);
        if(result.unavailable)status.textContent+=' · '+t('任务索引不可用，仅匹配目录文字','Task index unavailable; matching directory text only');
        form.setAttribute('aria-busy','false');
      }
      if(!q.text||q.version||exact.has(q.text)||exact.has(q.text.replace(/^taf-/,''))||/^\d[\w.+-]*-r\d+$/.test(q.text)||
          q.terms.some(w=>/^--?[a-z0-9]/.test(w))||!window.HubIntent?.parse(raw)){
        return finish(q);
      }
      if(cached?.raw===raw)return finish(cached.result);
      form.setAttribute('aria-busy','true');
      status.closest('.dk-active').hidden=false;
      status.textContent=t('正在匹配任务…','Finding tasks…');
      async function run(){
        if(!current())return;
        let result;
        try{
          if(pending?.raw!==raw)pending={raw,promise:window.hubLookup.query(raw)};
          const {intent,apps}=await pending.promise;
          if(!current())return;
          if(intent&&typeof apps?.get!=='function')throw new Error('Missing task index');
          result=intent?{...q,apps,raw}:q;
          cached={raw,result};
        }catch{
          if(!current())return;
          result={...q,unavailable:true};
        }finally{
          if(current())pending=null;
        }
        finish(result);
      }
      if(typing)timer=setTimeout(run,140);
      else return run();
    };
  }
  function bind(row,t){
    const base=row.querySelector('[data-app-link]'),href=base.getAttribute('href');
    const refs=row.querySelector('template[data-version-links]')?.content||row;
    const releases=[...refs.querySelectorAll('a[data-v]')].map(a=>a.dataset.v);
    const match=index(row.dataset.app,releases,JSON.parse(row.dataset.text));
    const labels={
      named:t('按应用名找到，具体选项请查原版帮助','App name match · see original help for options'),
      task:t('任务或格式匹配','Task or format match'),tags:t('关键词匹配','Keyword match'),
      summary:t('简介匹配','Summary match'),deps:t('依赖名称匹配','Dependency match'),
      reports:t('报告名称匹配','Report title match'),version:t('版本匹配','Version match'),
      other:t('仓库或命令匹配','Repository or command match')
    };
    const hint=document.createElement('span');
    hint.className='rank-hint';hint.hidden=true;
    row.querySelector('.fd-heading,.p-app-name').append(hint);
    return q=>{
      const result=match(q), version=result?.version;
      let label=labels[result?.kind]||'',usageURL;
      if(result?.dep)label=t('直接依赖：','Direct dependency: ')+result.dep;
      if(version){
        const link=new URL(href,document.baseURI);
        const shown=link.searchParams.get('version');
        link.searchParams.set('version',version);
        base.href=link.href;
        label=t('打开版本 ','Open version ')+version;
        if(result.source==='usage'){
          label=t('匹配用法 · ','Matched usage · ')+version;
          link.searchParams.set('view','help');
          link.searchParams.set('find',q.raw.trim().slice(0,180));
          usageURL=link.href;
        }else if(result.source==='metadata')label=t('相关应用 · ','Related app · ')+version;
        const hintText=window.HubIntent?.explain(result.hint,document.documentElement.lang.startsWith('zh'));
        if(hintText)label+=' · '+hintText;
        if(shown&&shown!==version)label+=t(' · 此处概览为 ',' · Overview: ')+shown;
      }else if(base.getAttribute('href')!==href)base.setAttribute('href',href);
      if(hint.textContent!==label||hint.querySelector('a')?.href!==usageURL){
        hint.hidden=!label;
        if(usageURL){
          const a=document.createElement('a');
          a.href=usageURL;a.textContent=label;
          hint.replaceChildren(a);
        }else hint.textContent=label;
        if(result?.source){
          hint.dataset.source=result.source;
          hint.dataset.version=version;
        }else{
          delete hint.dataset.source;
          delete hint.dataset.version;
        }
      }
      return result?.score??-1;
    };
  }
  return {query,index,bind,search};
})();

// Each page owns its controls. Carry only a one-shot, same-tab return address
// to the App reader. Never serialize form fields (in particular, Flow search).
window.mountHubDirectory = (() => {
  let open = false;
  function remember(e){
    if(e.defaultPrevented||e.button||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
    const a=e.target.closest?.('a[href]');
    if(!a||a.origin!==location.origin||!/^\/(zh|en)\/app\.html$/.test(a.pathname)||
        (a.target&&a.target!=='_self')||a.hasAttribute('download'))return;
    try{
      sessionStorage.setItem('hub.lexicon.visit',JSON.stringify({from:location.href,to:a.href,at:Date.now()}));
    }catch{}
  }
  return function mount(form,facet,change,reset=change){
    form.closest('[data-browse],[data-flow-browser]')?.addEventListener('click',remember);
    const field=form.elements.namedItem(facet);
    const controls=[...form.querySelectorAll('[data-'+facet+'-choice]')];
    const toggle=form.querySelector('[data-filter-toggle]');
    const panel=form.querySelector('[data-filter-panel]');
    const badge=toggle.querySelector('[data-filter-count]');
    const status=form.querySelector('.dk-active');
    function show(value){
      open=value;
      panel.hidden=!open;
      toggle.setAttribute('aria-expanded',String(open));
    }
    show(open);
    toggle.addEventListener('click',()=>show(!open));
    form.addEventListener('keydown',e=>{
      if(e.key==='Escape'&&open&&e.target!==form.elements.q){
        show(false);
        toggle.focus();
      }
    });
    for(const button of controls)button.addEventListener('click',()=>{
      const value=button.getAttribute('data-'+facet+'-choice');
      if(field.value===value)return;
      field.value=value;
      change();
    });
    // The reset event runs before the browser restores form values. A microtask
    // can still see the old state for a real pointer or keyboard activation.
    form.addEventListener('reset',e=>setTimeout(()=>{
      if(!e.defaultPrevented && form.isConnected)reset();
    },0));
    form.querySelector('[data-reset]').addEventListener('click',()=>{
      form.reset();
      form.elements.q.focus({preventScroll:true});
    });
    return (showStatus,labels)=>{
      for(const b of controls)b.setAttribute('aria-pressed',String(b.getAttribute('data-'+facet+'-choice')===field.value));
      badge.hidden=!labels.length;
      badge.textContent=labels.length;
      status.hidden=!showStatus;
    };
  };
})();
