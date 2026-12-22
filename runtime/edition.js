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

;
// Installation controls only. Directory search has its own scoped initializer.
(()=>{
  const mount=()=>document.querySelectorAll('[data-copy-install]').forEach(button=>button.hidden=false);
  document.addEventListener('click',async event=>{
    const button=event.target.closest('[data-copy-install]');
    if(!button)return;
    const code=button.parentElement.querySelector('code'),status=button.parentElement.querySelector('[data-copy-status]');
    if(!code||!status)return;
    const zh=document.documentElement.lang.startsWith('zh');
    try{
      await navigator.clipboard.writeText(code.textContent);
      status.textContent=zh?'已复制。':'Copied.';
    }catch{
      const range=new Range();range.selectNodeContents(code);
      const s=getSelection();s.removeAllRanges();s.addRange(range);
      status.textContent=zh?'已选中命令，请手动复制。':'Selected. Copy manually.';
    }
  });
  mount();
  window.addEventListener('atlas-content-mounted',mount);
})();

;
/* Progressive local DOM search. A parameter always links to its declaring process. */
(()=>{
  'use strict';
  const {field,scoped}=window.HubRank;
  const signals=node=>node.dataset.refSignals?JSON.parse(node.dataset.refSignals):[];
  // Only reorder sibling results. Keep section headings, details state and
  // direct links intact; equal scores and clearing restore the authored order.
  function order(items){
    if(items.length<2)return;
    const ranked=items.slice().sort((a,b)=>b.score-a.score);
    const parent=items[0].node.parentNode;
    let next=null;
    for(let i=ranked.length-1;i>=0;i--){
      const el=ranked[i].node;
      if(el.nextElementSibling!==next)parent.insertBefore(el,next);
      next=el;
    }
  }
  function mount(){
    window.__rdResize?.disconnect();
    const root=document.querySelector('.app-shell');if(!root||root.dataset.refReady)return;
    root.dataset.refReady='true';
    const header=document.querySelector('.site-header'),bar=root.querySelector('[data-ref-toolbar]');
    if(!bar)return;
    function size(){root.style.setProperty('--rd-header',(getComputedStyle(header).position==='sticky'?Math.ceil(header.getBoundingClientRect().height):0)+'px');root.style.setProperty('--rd-tools',Math.ceil(bar.getBoundingClientRect().height)+'px');}
    if(window.ResizeObserver){window.__rdResize=new ResizeObserver(size);window.__rdResize.observe(header);window.__rdResize.observe(bar);}size();
    if(root.querySelector('[data-guide]')||!root.querySelector('[data-manual-query]'))return;
    const search=root.querySelector('[data-manual-query]'), clear=root.querySelector('[data-ref-clear]'),
      filter=root.querySelector('[data-ref-filter]'),status=root.querySelector('[data-ref-status]'),
      empty=root.querySelector('[data-ref-empty]'),toolbar=root.querySelector('[data-ref-toolbar]');
    const zh=document.documentElement.lang.startsWith('zh'), isTasks=root.dataset.reference!=='commands';
    let active=false;
    const kinds=Array.from(root.querySelectorAll('[data-ref-kind]'));
    const factsByGroup=new WeakMap();
    function entryFacts(node){
      if(!factsByGroup.has(node))factsByGroup.set(node,signals(node));
      return factsByGroup.get(node);
    }
    const sections=(kinds.length?kinds:[root.querySelector('#ref-results')]).map(section=>({
      node:section,groups:Array.from(section.querySelectorAll('[data-ref-group]'),node=>({
        node,facts:entryFacts(node),common:field(node.dataset.refHead,node.dataset.refGroup),detail:node.querySelector('details'),previous:false,
        rows:Array.from(node.querySelectorAll('[data-ref-row]'),row=>({
          node:row,facts:row.dataset.inUses?row.dataset.inUses.split(',').map(i=>entryFacts(node)[i]):[],index:field(row.dataset.refHead,row.dataset.refRow+' '+(row.querySelector('.qi-name,a')||row).textContent,row.dataset.short)
        }))
      }))
    }));
    function draw(){
      const has=!!search.value.trim(),{match:score}=scoped(search.value,window.HubIntent);
      let n=0,matchedGroups=0;
      for(const s of sections){
        s.score=-1;
        for(const g of s.groups){
          g.score=score(g.common,null,g.facts);
          let visible=0;
          for(const r of g.rows){
            r.score=score(g.common,r.index,r.facts);
            r.node.hidden=r.score<0;
            if(!r.node.hidden)visible++;
            g.score=Math.max(g.score,r.score);
          }
          g.node.hidden=g.score<0;
          if(!g.node.hidden)matchedGroups++;
          s.score=Math.max(s.score,g.score);
          n+=visible;
          if(g.detail){
            if(has&&!active)g.previous=g.detail.open;
            if(has)g.detail.open=visible>0;
            else if(active)g.detail.open=g.previous;
          }
          order(g.rows);
        }
        if(kinds.length)s.node.hidden=s.score<0;
        order(s.groups);
      }
      order(sections);
      status.textContent=!has?'':isTasks?(zh?'匹配用法：'+n:'Matching usages: '+n):(zh?'匹配命令：'+matchedGroups+'，参数字段：'+n:'Matching commands: '+matchedGroups+' · input fields: '+n);
      clear.hidden=!search.value;empty.hidden=!has||matchedGroups>0;active=has;
    }
    filter.hidden=false;
    search.addEventListener('input',draw);clear.addEventListener('click',()=>{search.value='';draw();search.focus()});
  }
  mount();window.addEventListener('atlas-content-mounted',mount);
})();


;
/* Keep the Markdown URL usable by clients that do not run scripts.
   In a browser show it as inert text instead of forcing a file download. */
(()=>{
  const make=(tag,text,cls)=>{
    const el=document.createElement(tag);
    if(text)el.textContent=text;
    if(cls)el.className=cls;
    return el;
  };
  let busy;
  document.addEventListener('click',async e=>{
    const a=e.target.closest('a.ai-reading');
    if(!a||e.defaultPrevented||e.metaKey||e.ctrlKey||e.altKey||e.shiftKey||e.button||
      !/^https?:$/.test(location.protocol)||!window.HTMLDialogElement)return;
    const url=new URL(a.href);
    if(url.origin!==location.origin||!url.pathname.endsWith('.md'))return;
    e.preventDefault();
    if(busy)return;
    const zh=document.documentElement.lang.startsWith('zh');
    const t=(cn,en)=>zh?cn:en;
    const dialog=make('dialog','','ai-sheet'),ctrl=new AbortController();
    busy=dialog;
    dialog.setAttribute('aria-labelledby','ai-heading');
    const bar=make('div','','ai-bar');
    const title=make('h2',t('AI 阅读版','AI reference'));title.id='ai-heading';
    const close=make('button',t('关闭','Close'),'ai-close');
    close.addEventListener('click',()=>dialog.close());
    bar.append(title,close);
    const actions=make('div','','ai-actions');
    const copy=make('button',t('复制正文','Copy text'),'ai-copy');
    const raw=make('a',t('Markdown 原文','Raw Markdown'));raw.href=url.href;
    const copyLink=make('button',t('复制链接','Copy link'),'ai-copy-link');
    const status=make('span',t('正在读取…','Loading…'));status.setAttribute('role','status');
    const body=make('pre','','ai-body');body.tabIndex=0;
    const isLocal=['127.0.0.1','localhost','[::1]'].includes(url.hostname);
    const note=make('p',isLocal?t('本机预览链接仅本机可用。发给外部 AI 时，请复制英文正文。','Local preview only. Copy the text to share it with an external AI.'):
      t('英文 Markdown，按当前版本生成。','English Markdown for this exact version.'));
    const write=async text=>{
      try{await navigator.clipboard.writeText(text);status.textContent=t('已复制','Copied');}
      catch{
        if(text===url.href){status.textContent=url.href;return;}
        const r=new Range();r.selectNodeContents(body);const s=getSelection();s.removeAllRanges();s.addRange(r);
        status.textContent=t('已选中，请手动复制。','Selected. Copy manually.');
      }
    };
    copy.disabled=true;copy.onclick=()=>write(body.textContent);
    copyLink.onclick=()=>write(url.href);
    actions.append(copy,copyLink,raw,status);
    dialog.append(bar,note,actions,body);
    dialog.addEventListener('close',()=>{ctrl.abort();busy=null;dialog.remove();},{once:true});
    dialog.addEventListener('click',event=>{if(event.target!==dialog)return;
      const b=dialog.getBoundingClientRect();
      if(event.clientX<b.left||event.clientX>b.right||event.clientY<b.top||event.clientY>b.bottom)dialog.close();
    });
    document.body.append(dialog);dialog.showModal();
    try{
      const r=await fetch(url,{signal:ctrl.signal,redirect:'error',credentials:'same-origin'});
      if(!r.ok||r.headers.get('content-type')?.includes('text/html'))throw Error();
      const text=await r.text();
      if(!text.startsWith('# '))throw Error();
      body.textContent=text;
      status.textContent='';copy.disabled=false;
    }catch{status.textContent=t('无法加载。请检查原文链接。','Unavailable. Check the Markdown link.');}
  });
  window.addEventListener('atlas-content-mounted',()=>busy?.close());
})();

;
function mountAtlas_term_loader(){
/* No code from the interface is evaluated. Payloads are gzip JSON in a static
   base64 wrapper, shared between languages and usable via local file://. */
(()=>{
  const panel=document.querySelector('#try'), host=document.querySelector('#hub-form');
  const reveal=()=>{if(location.hash.startsWith('#parameter-')){const p=document.getElementById(location.hash.slice(1));if(p?.matches('details.parameter-entry'))p.open=true;}};
  reveal();if(!window.__atlasReveal){window.__atlasReveal=true;addEventListener('hashchange',reveal);}if(!panel||!host)return;
  const en=document.documentElement.lang.startsWith('en');
  let promise;
  if(panel.dataset.v1){
    const style=new URL(panel.dataset.css,location.href);
    const asset=name=>new URL('v1/'+name,style).href;
    const sheet=url=>new Promise(done=>{
      if(Array.from(document.styleSheets).some(s=>s.href===url))return done();
      const css=document.createElement('link');css.rel='stylesheet';css.href=url;
      css.onload=css.onerror=()=>done();document.head.append(css);
    });
    panel.settled=()=>promise;
    panel.startForm=key=>{
      if(!promise){
        host.atlasInitialKey=key;
        promise=Promise.all([import(asset('form-entry.mjs')),sheet(style.href),sheet(asset('form-extra.css'))])
          .then(([m])=>host.isConnected?m.mount(panel,host):null)
          .catch(err=>{
            if(host.isConnected)host.textContent=en?'Cannot verify this form. Read the reference.':'无法核实此表单，请查看本版静态词条。';
            console.error(err);
          });
      }
      return promise;
    };
    panel.open=false;
    return;
  }


})();

}
mountAtlas_term_loader();
if(typeof window!=='undefined')window.addEventListener('atlas-content-mounted',mountAtlas_term_loader);


;
// Native end-of-article link remains available without JS. Retain the reading affordance
// after switching language in place without reloading the article or the draft form.
(()=>{
  let obs;
  function mount(){
    obs?.disconnect();
    const top=document.querySelector('.term-title'),link=document.querySelector('.reading-top');
    if(!top||!link||!window.IntersectionObserver)return;
    obs=new IntersectionObserver(([entry])=>{link.classList.toggle('visible',!entry.isIntersecting&&entry.boundingClientRect.bottom<0);});
    obs.observe(top);
  }
  mount();addEventListener('atlas-content-mounted',mount);
})();

;
/* Each command is a static, no-script document. Its reader uses URL state only
   for pre-existing view keys, never form values, paths or executable text. */
(()=>{
'use strict';
let render=()=>{}, current;
const node=(tag,text,css)=>{const item=document.createElement(tag);item.textContent=text;if(css)item.className=css;return item;};
const link=(url,text,css)=>{const a=node('a',text,css);a.href=url.startsWith('index.html')?hubURL(hubPath(location.href)+url.slice(10)):url;return a;};
function mount(){
  const book=document.querySelector('.book');
  if(!book||current===book)return;
  current=book;
  const q=s=>book.querySelector(s), all=s=>Array.from(book.querySelectorAll(s));
  const zh=document.documentElement.lang.startsWith('zh'), t=(cn,en)=>zh?cn:en;
  const title=q('h1'), cmd=title.textContent, head=q('.term-title p'), ver=head.textContent, tools=q('.book-tools');
  const crumb=q('[data-book-crumb]'), panel=q('#try'), docTitle=document.title;
  const scenes=new Map(all('.book-index [data-scene-key]').map(a=>[new URL(a.href).searchParams.get('build'),a.dataset.sceneKey]));
  const usages=all('article.scenario'), fields=all('details.parameter-entry');
  let ticket=0;
  const single=(id,list)=>list.find(el=>el.id===id);
  const route=(v,k)=>hubURL(hubPath(location.href)+'?'+v+'='+k+'#'+(v==='build'?'try':v+'-'+k));
  const back=()=>link('index.html',cmd);
  function showMode(mode){
    for(const tab of all('.book-tabs a')){
      if(tab.dataset.tab===mode)tab.setAttribute('aria-current','page');else tab.removeAttribute('aria-current');
    }
  }
  // Copy only the displayed static sample, never the untouched example metadata.
  for(const pre of all('pre.example-command')){
    const copy=node('button',t('复制示例','Copy example'),'sample-copy');
    copy.type='button';
    copy.addEventListener('click',async()=>{
      try{await navigator.clipboard.writeText(pre.textContent);copy.textContent=t('已复制','Copied');}
      catch{const r=new Range();r.selectNodeContents(pre);getSelection().removeAllRanges();getSelection().addRange(r);copy.textContent=t('已选中，请手动复制','Selected · copy manually');}
    });
    pre.after(copy);
  }
  const jump=(url,replace=false)=>{
    try{history[replace?'replaceState':'pushState'](replace?history.state:{},'',url);}
    catch{location.assign(url);return;}
    for(const a of document.querySelectorAll('a[data-locale]')){
      const u=new URL(a.href);u.hash=location.hash;u.search=location.search;a.href=u.href;
    }
    // The editor already changed the scenario. Keep the focused select, title,
    // toolbar and current scroll position; only the guide link needs a new URL.
    if(replace&&book.dataset.view==='build'){
      const guide=tools.querySelector('a[href*="usage="]');
      const slug=new URL(location.href).searchParams.get('build');
      if(guide&&scenes.has(slug)){guide.href=route('usage',slug);return;}
    }
    render(!replace);
  };
  const draw=async(reset=false)=>{
    const turn=++ticket;
    const u=new URL(location.href);
    let mode='command', key='';
    for(const v of ['usage','parameter','build']){
      if(u.searchParams.has(v)){mode=v;key=u.searchParams.get(v);break;}
      if(u.hash.startsWith('#'+v+'-')){mode=v;key=u.hash.slice(v.length+2);break;}
    }
    if(mode==='command'&&u.hash==='#try'){mode='build';key=scenes.keys().next().value;}
    const scene=single('usage-'+key,usages), field=single('parameter-'+key,fields);
    if((mode==='parameter'&&!field)||(mode==='usage'&&!scene)||(mode==='build'&&(!scene||!scenes.has(key))))mode='missing';
    book.dataset.view=mode;
    tools.replaceChildren();crumb.replaceChildren();
    showMode(mode==='build'?'3':mode==='usage'?'1':'2');
    if(mode!=='command')crumb.append(' / ',back());
    head.textContent=mode==='command'?ver:cmd;
    for(const item of usages)item.classList.toggle('is-current',mode==='usage'&&item===scene);
    for(const item of fields){
      item.open=mode==='parameter'&&item===field;
      item.classList.toggle('is-current',item.open);
    }
    panel.open=mode==='build';
    if(mode==='command'){
      title.replaceChildren(node('code',cmd));
      if(scenes.size===1)tools.append(link(route('build',scenes.keys().next().value),t('生成命令','Build command'),'book-cta'));
    }else if(mode==='usage'){
      title.textContent=scene.querySelector('h3').textContent;
      tools.append(link(route('build',key),t('用此用法生成命令','Build this command'),'book-cta'));
      if(scenes.size>1)tools.append(link('index.html',t('其他用法','Other uses')));
    }else if(mode==='parameter'){
      const spelling=node('span','','op-title');
      for(const item of field.querySelector('.qi-name a').childNodes)spelling.append(item.cloneNode(true));
      title.replaceChildren(spelling);
      const label=field.querySelector('.fg-field-label')?.textContent;
      if(label)title.append(' ',node('span',label,'field-meaning'));
      tools.append(link('index.html#parameters',t('全部参数','All options')));
      for(const use of usages){
        if([...use.querySelectorAll('a')].some(a=>a.hash==='#'+field.id)){
          tools.append(link(route('usage',use.id.slice(6)),use.querySelector('h3').textContent));
        }
      }
    }else if(mode==='build'){
      title.replaceChildren(node('code',cmd));
      head.textContent=t('命令生成器','Command builder');
      tools.append(link(route('usage',key),t('查看此用法','Read this guide')),link('index.html',t('参数速查','All options')));
    }else{
      title.textContent=t('本版没有这个词条','Entry not found in this version');
      tools.append(back());
    }
    tools.hidden=!tools.childNodes.length;
    document.title=mode==='command'?docTitle:(mode==='build'?head.textContent:title.textContent)+' · '+docTitle;
    if(reset){
      title.tabIndex=-1;title.focus({preventScroll:true});
      if(u.hash==='#parameters')q('#parameters')?.scrollIntoView({block:'start'});
      else window.scrollTo({top:0,behavior:'instant'});
    }
    if(mode!=='build')return;
    // Never seed from arbitrary query text: the slug was checked against
    // the static scene index and maps to the interface's actual key.
    await panel.startForm?.(scenes.get(key));
    if(turn!==ticket||!book.isConnected)return;
    const select=q('#hf-scenario'), expected=scenes.get(key);
    if(!select)return;
    if(![...select.options].some(o=>o.value===expected)){
      q('#hub-form').textContent=t('此用法的表单不可用，请查看用法。','Form unavailable. Read the guide instead.');return;
    }
    if(select.value!==expected){select.value=expected;select.dispatchEvent(new Event('change',{bubbles:true}));}
    if(scenes.size===1)tools.prepend(node('strong',scene.querySelector('h3').textContent,'single-caption'));
  };
  render=draw;
  book.addEventListener('change',e=>{
    if(e.target.id!=='hf-scenario')return;
    const id=[...scenes].find(([slug,key])=>key===e.target.value)?.[0];
    if(id&&id!==new URL(location.href).searchParams.get('build'))jump(route('build',id),true);
  });
  book.addEventListener('click',e=>{
    const a=e.target.closest('a[href]');
    if(e.defaultPrevented||e.button||e.shiftKey||e.metaKey||e.ctrlKey||e.altKey||!a||a.target||a.hasAttribute('download'))return;
    const u=new URL(a.href);
    if(u.origin!==location.origin||hubPath(u)!==hubPath(location.href)||(!u.search&&u.hash&&!['#parameters','#try'].includes(u.hash)))return;
    e.preventDefault();
    if(book.dataset.view==='build'&&u.href===location.href)return;
    jump(u.href);
  });
  draw();
}
mount();
window.addEventListener('atlas-content-mounted',mount);
window.addEventListener('popstate',()=>{if(current?.isConnected)render();});
})();
