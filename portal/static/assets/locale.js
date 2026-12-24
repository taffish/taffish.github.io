(()=>{
// URLs retain version, command and reading state across direct loads and history.
const valid=s=>typeof s==='string'&&/^[a-z0-9][\w.+-]*$/i.test(s);
const parts=['index.html','help/index.html','help/commands/index.html','builder/index.html','flow-map/index.html'];
const names=['','help','commands','builder','flow-map'];
const url=value=>new URL(value,'https://preview.invalid/');
function livePath(value){
  const u=url(value),m=u.pathname.match(/^\/(en|zh)\/apps\/([^/]+)\/([^/]+)\/(.*)$/);
  if(!m)return u.pathname+u.search+u.hash;
  const [,lang,app,version,part]=m,command=part.match(/^commands\/([^/]+)\/index\.html$/);
  if(!valid(app)||!valid(version)||!command&&!parts.includes(part))throw Error('Invalid app link '+value);
  const q=new URLSearchParams({app,version});
  if(command)q.set('command',command[1]);else if(parts.indexOf(part))q.set('view',names[parts.indexOf(part)]);
  for(const [k,v] of u.searchParams)if(!q.has(k))q.set(k,v);
  return '/'+lang+'/app.html?'+q+u.hash;
}
function route(value){
  const u=url(value),q=u.searchParams,lang=u.pathname.match(/^\/(en|zh)\/app\.html$/)?.[1];
  const app=q.get('app'),version=q.get('version'),c=q.get('command'),view=q.get('view');
  if(!lang||!valid(app)||!valid(version)||c!==null&&(!valid(c)||view!==null)||view!==null&&!names.includes(view))throw Error('Unknown version or page');
  const part=c?'commands/'+c+'/index.html':parts[names.indexOf(view||'')];
  return {app,version,part,lang,base:'/'+lang+'/apps/'+app+'/'+version+'/'+part};
}
function virtualPath(value){
  const u=url(value);
  return u.pathname.endsWith('/app.html')?route(u).base:u.pathname;
}
function rewrite(body,base){
  return body.replace(/(?:href|data-css|data-source)="([^"]*)"/g,(whole,rel)=>{
    if(/^https?:|^#|^mailto:|^\.\.\/assets\//.test(rel))return whole;
    const u=new URL(rel.replaceAll('&amp;','&'),url(base));
    if(u.origin!=='https://preview.invalid')throw Error('Unexpected link');
    const target=livePath(u);
    return whole.slice(0,whole.indexOf('"')+1)+target.replaceAll('&','&amp;')+'"';
  });
}

window.hubPath=virtualPath;window.hubURL=livePath;

// Upgrade the actual href before directory filters capture it. Preserve native
// new-tab behavior and leave release lists, reader tabs and anchored links alone.
function releaseLinks(root){
  for(const a of root.querySelectorAll('a[href*="/apps/"]')){
    const path=a.getAttribute('href').match(/^\/(?:en|zh)\/apps\/([^/]+)\/([^/]+)\/$/);
    if(path&&valid(path[1])&&valid(path[2]))a.href=livePath(path[0]+'index.html');
  }
}
function mount(){
  releaseLinks(document);
  // The old ?pkg=&ver= bookmarks use inert links inside Browse templates.
  for(const t of document.querySelectorAll('template[data-version-links]'))releaseLinks(t.content);
}
if(!location.pathname.endsWith('/app.html')){
  mount();
  window.addEventListener('atlas-content-mounted',mount);
}
})();
// The canonical English page is regular HTML. Localized copies and duplicate
// builder lists use compressed, integrity-checked deltas against that page.
(() => {
  const cache = new Map();
  const digest = async text => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))), x=>x.toString(16).padStart(2,'0')).join('');
  const decode = async (doc, location) => {
    const node = doc.getElementById('lens-copy');
    if(!node) return doc;
    const u = new URL(node.dataset.from,location);
    if(u.origin!==window.location.origin)throw Error('Unexpected origin');
    let base=cache.get(u.href);
    if(!base){
      const r=await fetch(u,{mode:'same-origin',redirect:'error'});
      if(!r.ok)throw Error('Missing source');
      base=await r.text();
      if(cache.size>=4)cache.delete(cache.keys().next().value);
      cache.set(u.href,base);
    }
    const bytes=Uint8Array.from(atob(node.textContent.trim()),ch=>ch.charCodeAt(0));
    const steps=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
    const html=steps.map(x=>typeof x==='string'?x:base.slice(x[0],x[1])).join('');
    if(await digest(html)!==node.dataset.sum)throw Error('Version mismatch; refresh');
    return html;
  };
  window.lensPage=async r=>{
    const html=await r.text();
    if(!html.includes('id="lens-copy"'))return html;
    return decode(new DOMParser().parseFromString(html,'text/html'),r.url);
  };
  const node=document.getElementById('lens-copy');
  if(node)decode(document,location.href).then(html=>{
    // Recreate the same static document, with its normal ordered/deferred scripts.
    document.open();
    document.write(html);
    document.close();
  }).catch(()=>{
    document.getElementById('lens-fallback').hidden=false;
  });
})();

/* Real links and two complete static documents; enhance only the language pair. */
(()=>{
  "use strict";
  const header=document.querySelector('.site-header'), localizedLinks=[];
  if(!header)return;
  function hashTarget() {
  try {
    return document.getElementById(decodeURIComponent(window.location.hash.slice(1)));
  } catch {
    return null;
  }
}

function targetLanguage(target) {
  return target?.closest("[data-language-panel]")?.dataset.languagePanel;
}

function translatedTarget(target, language) {
  if (!target || !targetLanguage(target)) return target;
  const link = Array.from(localizedLinks).find((item) =>
    [item.dataset.hrefEn, item.dataset.hrefZh].includes(`#${target.id}`),
  );
  const href = link?.dataset[language === "zh" ? "hrefZh" : "hrefEn"];
  return href?.startsWith("#") ? document.getElementById(href.slice(1)) : target;
}

function readingKey(element, index) {
  return element.dataset.readingKey || `block-${index}-${element.tagName}`;
}

function readingBounds(elements) {
  const rects = elements.filter((element) => element.getClientRects().length)
    .map((element) => element.getBoundingClientRect());
  if (!rects.length) return null;
  const top = Math.min(...rects.map((rect) => rect.top));
  return { top, height: Math.max(...rects.map((rect) => rect.bottom)) - top };
}

function pairedReadingElements(element, language) {
  const section = element.closest("section[id]");
  let source = [element];
  let target = [element];
  let chapter = null;
  if (targetLanguage(section)) {
    chapter = translatedTarget(section, language);
    const children = Array.from(section.children);
    const block = children.find((child) => child.contains(element));
    const key = block && readingKey(block, children.indexOf(block));
    source = key ? children.filter((child, index) => readingKey(child, index) === key) : [section];
    target = key ? Array.from(chapter.children).filter((child, index) => readingKey(child, index) === key) : [chapter];
    if (!target.length) return { source: [section], target: [chapter], chapter };
  } else {
    // History illustrations use adjacent language panels outside article bodies.
    const panel = element.closest("[data-language-panel]");
    if (panel) {
      const counterpart = Array.from(panel.parentElement.children)
        .find((child) => child.dataset.languagePanel === language);
      if (counterpart) {
        source = [panel];
        target = [counterpart];
      }
    }
  }
  // Match list items and table rows when both translations share that structure.
  if (source.length === 1 && target.length === 1) {
    const path = [];
    let child = element;
    while (child !== source[0] && child.parentElement) {
      const parent = child.parentElement;
      path.unshift({ index: Array.from(parent.children).indexOf(child), tag: child.tagName, count: parent.children.length });
      child = parent;
    }
    let counterpart = target[0];
    for (const step of path) {
      counterpart = counterpart?.children.length === step.count ? counterpart.children[step.index] : null;
      if (counterpart?.tagName !== step.tag) { counterpart = null; break; }
    }
    if (counterpart) return { source: [element], target: [counterpart], chapter };
  }
  return { source, target, chapter };
}

function captureReadingPosition(language) {
  const scroll = { x: window.scrollX, y: window.scrollY };
  if (scroll.y <= 1) return { scroll };
  const headerBottom = header?.getBoundingClientRect().bottom || 0;
  const line = headerBottom + 24;
  const selectors = "h1, h2, h3, p, pre, blockquote, li, img, figcaption, dt, dd, tr, [role='row']";
  const candidates = Array.from(document.querySelectorAll(selectors)).filter((element) =>
    element.closest("main, .site-footer") && !element.closest("aside, nav") && element.getClientRects().length,
  ).map((element) => ({ element, rect: element.getBoundingClientRect() })).filter(({ rect }) =>
    rect.height > 0 && rect.width > 0 && rect.bottom > headerBottom && rect.top < window.innerHeight &&
    rect.right > 0 && rect.left < window.innerWidth,
  );
  const distance = (rect) => Math.max(rect.top - line, line - rect.bottom, 0);
  candidates.sort((a, b) => distance(a.rect) - distance(b.rect) || a.rect.height - b.rect.height);
  const element = candidates[0]?.element;
  if (!element) return { scroll };
  const pair = pairedReadingElements(element, language);
  const bounds = readingBounds(pair.source);
  if (!bounds) return { scroll };
  const offset = line - bounds.top;
  // Keep event links at the heading or its opening paragraph, not after scrolling away.
  const linked = hashTarget();
  let anchor = null;
  if (linked?.matches("[id][data-reading-key]")) {
    if (element === linked) anchor = pair.target.find((item) => item.id);
    else if (linked.matches("h3") && element === linked.nextElementSibling)
      anchor = pairedReadingElements(linked, language).target[0];
  }
  return {
    scroll, line, target: pair.target, chapter: anchor || pair.chapter,
    offset, progress: offset >= 0 && offset <= bounds.height && bounds.height > 0 ? offset / bounds.height : null,
  };
}

function restoreReadingPosition(position) {
  const bounds = position.target && readingBounds(position.target);
  const offset = bounds && (position.progress === null ? position.offset : bounds.height * position.progress);
  const top = bounds ? window.scrollY + bounds.top + offset - position.line : position.scroll.y;
  window.scrollTo({ left: position.scroll.x, top, behavior: "instant" });
}


  function loadLanguage() {
  try {
    return window.localStorage.getItem("taffish-site-language") || window.localStorage.getItem("taffish-language");
  } catch {
    return null;
  }
}

function saveLanguage(language) {
  try {
    window.localStorage.setItem("taffish-site-language", language);
  } catch {
    return null;
  }
}


  const language=()=>document.documentElement.lang.startsWith('zh')?'zh':'en';
  let rendered=hubPath(location.href), generation=0;
  const pages=new Map(), links=()=>Array.from(header.querySelectorAll('a[data-locale]'));
  function urlFor(link){
    const u=new URL(link.getAttribute('href'),location.href);
    u.search=location.search;u.hash=location.hash;
    if(u.searchParams.has('lang'))u.searchParams.set('lang',link.dataset.locale);
    return u;
  }
  function refreshLinks(){for(const link of links())link.setAttribute('href',urlFor(link).href);}
  function getPage(u){
    if(u.pathname.endsWith('/app.html'))return window.liveDoc(u);
    const key=u.origin+u.pathname;
    if(!pages.has(key))pages.set(key,fetch(key,{credentials:'same-origin'}).then(async res=>{
      if(res.redirected || (res.url && res.url!==key) || !res.ok)throw Error('Cannot read translation');
      const doc=new DOMParser().parseFromString(await window.lensPage(res),'text/html');
      window.lensHeader(doc); if(!doc.querySelector('main#content')||!doc.querySelector('.site-header a[data-locale]'))throw Error('Missing translation');
      return doc;
    }).catch(e=>{pages.delete(key);throw e;}));
    if(pages.size>8)pages.delete(pages.keys().next().value);
    return pages.get(key);
  }
  // Identify the same element in separately rendered language documents, including
  // children within a stable entry, scenario, rule or parameter anchor.
  function identify(el){
    if(!el||!document.querySelector('main')?.contains(el))return null;
    const path=[];let n=el;
    while(!n.id&&n.parentElement){
      path.unshift([Array.prototype.indexOf.call(n.parentElement.children,n),n.tagName]);
      n=n.parentElement;
    }
    return {id:n.id,path};
  }
  function find(ref,partial=false){
    if(!ref)return null;
    let n=document.getElementById(ref.id);
    for(const [i,tag] of ref.path){if(n?.children[i]?.tagName!==tag)return partial?n:null;n=n.children[i];}
    return n;
  }
  function headerTexts(doc){
    for(const selector of ['.resource-links','.brand','#primary-navigation','.language-switch','.icon-link','.nav-toggle']){
      const old=document.querySelector(selector),next=doc.querySelector(selector);
      if(!old||!next)continue;
      for(const attr of ['href','aria-label','title'])if(next.hasAttribute(attr))old.setAttribute(attr,next.getAttribute(attr));
      if(old.matches('nav,.language-switch')){
        const a=[...old.querySelectorAll('a')],b=[...next.querySelectorAll('a')];
        a.forEach((item,i)=>{if(!b[i])return;
          for(const attr of ['href','aria-current','aria-label'])if(b[i].hasAttribute(attr))item.setAttribute(attr,b[i].getAttribute(attr));else item.removeAttribute(attr);
          item.replaceChildren(...[...b[i].childNodes].map(x=>x.cloneNode(true)));
        });
      }
    }
  }
  function hint(message){
    let node=document.getElementById('atlas-locale-status');
    if(!node){node=document.createElement('p');node.id='atlas-locale-status';node.setAttribute('role','status');header.after(node);}
    node.textContent=message;
  }
  async function switchPage(url,lang,historyMove=false){
    const ticket=++generation, stale=()=>ticket!==generation;
    if(!historyMove&&lang===language())return;
    let doc;
    try{doc=await getPage(url);if(!doc.documentElement.lang.startsWith(lang))throw Error('Wrong language');}
    catch{
      if(stale())return;
      if(historyMove&&hubPath(location.href)!==rendered)history.replaceState(history.state,'',hubURL(rendered+location.search+location.hash));
      hint(language()==='zh'?'载入译文失败，当前输入仍保留。请重试。':'Could not load the translation. Your inputs are unchanged; please retry.');return;
    }
    if(stale())return;
    const panel=document.getElementById('try');if(panel?.settled?.())await panel.settled();
    if(stale())return;
    const position=captureReadingPosition(lang), ref=position.target?.map(identify);
    const details=[...document.querySelectorAll('main details')].map(el=>[identify(el),el.open]);
    const host=document.getElementById('hub-form'), state=host?.atlasSnapshot?.();
    const focus=identify(document.activeElement), focusedLocale=document.activeElement?.dataset.locale;
    const selection=focus&&typeof document.activeElement.selectionStart==='number'?[document.activeElement.selectionStart,document.activeElement.selectionEnd]:null;
    const guide=document.querySelector('[data-guide]')?.guideState?.();
    const searchFields=['[data-atlas-search] input','[data-manual-query]'].map(s=>[s,document.querySelector(s)?.value]);
    if(!historyMove){rememberRoute();history.pushState(null,'',url.href);}
    rendered=hubPath(location.href);document.documentElement.lang=doc.documentElement.lang;document.title=doc.title;
    const meta='link[rel="canonical"],meta[name="description"],meta[property^="og:"],script[type="application/ld+json"]';
    for(const n of document.head.querySelectorAll(meta))n.remove();
    for(const n of doc.head.querySelectorAll(meta))document.head.append(document.importNode(n,true));
    for(const l of document.head.querySelectorAll('link[hreflang]')){
      const n=doc.head.querySelector('link[hreflang="'+l.hreflang+'"]');if(n)l.setAttribute('href',n.getAttribute('href'));
    }
    document.getElementById('atlas-locale-status')?.remove();
    headerTexts(doc);
    for(const selector of ['main','.atlas-foot','.skip']){
      const n=doc.querySelector(selector),o=document.querySelector(selector);if(n&&o)o.replaceWith(document.importNode(n,true));
    }
    const newHost=document.getElementById('hub-form'), newPanel=document.getElementById('try');
    if(newHost&&state)newHost.atlasResume=state;
    function restoreDetails(){for(const [r,open] of details){const el=find(r);if(el?.matches('details'))el.open=open;}}
    restoreDetails();
    window.dispatchEvent(new CustomEvent('atlas-content-mounted',{detail:{language:lang,guide}}));
    if(state||newPanel?.open)await newPanel?.startForm?.();
    if(stale())return;
    restoreDetails();
    if(!guide)for(const [s,value] of searchFields){const input=document.querySelector(s);if(input&&value){input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));}}
    refreshLinks();saveLanguage(lang);
    window.dispatchEvent(new CustomEvent('taffish-language-change',{detail:{language:lang}}));
    const f=find(focus)||links().find(l=>l.dataset.locale===focusedLocale);
    if(f){f.focus({preventScroll:true});if(selection&&f.setSelectionRange)try{f.setSelectionRange(...selection);}catch{}}
    if(ref)position.target=ref.map(r=>find(r,true)).filter(Boolean);
    restoreReadingPosition(position);
  }
  /* HUB_ROUTE_SWITCH_V2: all four section pages preload the same assets for
     this app. Different commands and other apps remain ordinary links. */
  const family = path => {
    const m=path.match(/^(.*\/)(zh|en)\/apps\/([^/]+)\/([^/]+)\/(index\.html|builder\/index\.html|help\/(commands\/)?index\.html)$/);
    return m ? {root:m[1],lang:m[2],app:m[3],version:m[4],
      mode:m[5]==='index.html'?'version':m[6]?'commands':m[5].startsWith('builder/')?'builder':'tasks'} : null;
  };
  const compatible=(a,b)=>a && b && a.root===b.root && a.app===b.app;
  // These assets are already loaded; the header survives navigation across
  // directory depths. Make its resource base independent of the selected tab.
  if(family(rendered)) {
    for(const el of document.head.querySelectorAll('link[href]:not([hreflang])'))el.href=el.href;
    for(const img of header.querySelectorAll('img[src]'))img.src=img.src;
  }
  let routeId=0;
  const savedRoutes=new Map();
  const tabMemory=new Map();
  const keyFor=path=>path.replace(/\/(?:zh|en)\/apps\//,'/apps/');
  const moreVersions=new Map();
  function rememberRoute(){
    if(!family(rendered)||hubPath(location.href)!==rendered)return;
    let id=history.state?.hubReading;
    if(!id){id=++routeId;history.replaceState({...history.state,hubReading:id},'');}
    const snap={guide:document.querySelector('[data-guide]')?.guideState?.(),query:document.querySelector('[data-manual-query]')?.value||'',
      y:scrollY,more:document.querySelector('.ref-more')?.open===true};
    const key=keyFor(rendered);
    savedRoutes.set(id,snap);
    const host=document.querySelector('.sole-use #hub-form');
    tabMemory.set(key,{...snap,draft:host?.atlasSnapshot?.()??host?.atlasResume});
    moreVersions.set(family(rendered).version,snap.more);
    if(savedRoutes.size>40)savedRoutes.delete(savedRoutes.keys().next().value);
  }
  // Store only a number in history; local search text never leaves memory.
  let frame=0;
  const later=()=>{
    if(!frame&&family(rendered))frame=requestAnimationFrame(()=>{frame=0;rememberRoute();});
  };
  document.addEventListener('guide-change',rememberRoute);
  window.addEventListener('scroll',later,{passive:true});
  document.addEventListener('input',e=>{if(e.target.matches('[data-manual-query]'))rememberRoute();});
  document.addEventListener('toggle',e=>{if(e.target.matches('.ref-more'))rememberRoute();},true);
  function safeTarget(doc,dest){
    const section=doc.querySelector(dest.mode==='version'?'.ref-overview':'[data-reference="'+dest.mode+'"]');
    const h=section?.querySelector('h1'), v=h?.querySelector('small');
    if(!section||!h||!v||!doc.documentElement.lang.startsWith(dest.lang)||
        h.firstChild?.textContent.trim()!==decodeURIComponent(dest.app)||
        v.textContent.trim()!==decodeURIComponent(dest.version))return false;
    // Same-language routes keep the existing site footer (including mailto).
    // Only validate and transfer the version-specific content and skip link.
    for(const selector of ['main','.skip']){
      const tree=doc.querySelector(selector);if(!tree)continue;
      if(tree.querySelector('script,iframe,object,embed,base,style,link'))return false;
      for(const n of [tree,...tree.querySelectorAll('*')]){
        for(const a of n.attributes){
          if(/^on/i.test(a.name)||a.name==='srcdoc')return false;
          if(/^(?:href|src|action|formaction|xlink:href)$/i.test(a.name)){
            const u=new URL(a.value,location.href);if(!['https:','http:'].includes(u.protocol))return false;
          }
        }
      }
    }
    return true;
  }
  async function openRoute(url,dest,historyMove){
    const ticket=++generation,previous=rendered;
    let doc;
    try{
      doc=await getPage(url);
      if(ticket!==generation)return;
      if(!safeTarget(doc,dest))throw Error('Unexpected document identity or active content');
    }catch{
      if(ticket!==generation)return;
      pages.delete(url.origin+url.pathname);
      // A click never committed a URL; on Back the address bar already moved.
      // Fetch it as a normal static page instead of labelling old data as new.
      if(historyMove){location.reload();return;}
      hint(language()==='zh'?'未能载入所选页面，仍显示原页。请重试，或在新标签页打开链接。':
        'Could not load the selected page; the previous page is still shown. Retry or open the link in a new tab.');
      return;
    }
    if(ticket!==generation||rendered!==previous)return;
    const current=family(previous);
    const loading=document.getElementById('try')?.settled?.();
    if(loading)await loading;
    if(ticket!==generation||rendered!==previous)return;
    const reading=historyMove?savedRoutes.get(history.state?.hubReading):null;
    const saved=tabMemory.get(keyFor(hubPath(url)));
    const guide=reading?.guide??(current.version===dest.version&&['tasks','builder'].includes(dest.mode)?
      document.querySelector('[data-guide]')?.guideState?.():null)??saved?.guide;
    const priorToolbar=document.querySelector('[data-ref-toolbar]')?.getBoundingClientRect().top;
    const priorY=scrollY;
    if(!historyMove){rememberRoute();history.pushState({hubReading:++routeId},'',url);}
    rendered=hubPath(location.href);
    document.documentElement.lang=doc.documentElement.lang;document.title=doc.title;
    for(const node of document.head.querySelectorAll('link[hreflang]')){
      const next=doc.head.querySelector('link[hreflang="'+node.hreflang+'"]');
      if(next)node.href=new URL(next.getAttribute('href'),url).href;
    }
    document.getElementById('atlas-locale-status')?.remove();
    headerTexts(doc);
    for(const selector of ['main','.skip']){
      const next=doc.querySelector(selector),old=document.querySelector(selector);
      if(next&&old)old.replaceWith(document.importNode(next,true));
    }
    const draftHost=document.querySelector('.sole-use #hub-form');
    if(draftHost && saved?.draft)draftHost.atlasResume=saved.draft;
    const more=document.querySelector('.ref-more');
    if(more)more.open=reading?.more??moreVersions.get(dest.version)??false;
    // Mount only trusted listeners loaded with the original document.
    window.dispatchEvent(new CustomEvent('atlas-content-mounted',{detail:{language:dest.lang,route:true,guide}}));
    if(draftHost&&reading){
      await draftHost.closest('#try')?.settled?.();
      if(ticket!==generation||!draftHost.isConnected)return;
    }
    if(!guide&&(reading||saved)){
      const input=document.querySelector('[data-manual-query]');
      const query=reading?.query??saved?.query;
      if(input&&query){input.value=query;input.dispatchEvent(new Event('input',{bubbles:true}));}
    }
    refreshLinks();saveLanguage(dest.lang);
    const picker=document.querySelector('select[data-version-picker]');
    const active=current.version===dest.version?document.querySelector('[data-ref-toolbar] nav [aria-current="page"]'):
      picker?.getClientRects().length?picker:document.querySelector('#versions [aria-current="page"]');
    if(active){if(!active.matches('a,button'))active.tabIndex=-1;active.focus({preventScroll:true});}
    if(url.hash){
      let id;try{id=decodeURIComponent(url.hash.slice(1));}catch{id=url.hash.slice(1);}
      document.getElementById(id)?.scrollIntoView({behavior:'instant'});
    }else if(reading){
      scrollTo({top:reading.y,behavior:'instant'});
    }else{
      // On a new tab keep the controls in view, not the old list's scroll offset.
      const t=document.querySelector('[data-ref-toolbar]'),h=header.getBoundingClientRect().height;
      const sameVersion=t&&priorToolbar!==undefined&&current.version===dest.version;
      // When switching below the fold, bring the new content to its start
      // without pushing its tab strip under the sticky site header.
      const top=sameVersion?Math.min(priorY,Math.max(0,t.offsetTop-h)):0;
      scrollTo({top,behavior:'instant'});
    }
    rememberRoute();
  }
  function routePop(u){
    const current=family(rendered),dest=family(hubPath(u));
    if(!compatible(current,dest)||(current.version===dest.version&&current.mode===dest.mode))return false;
    openRoute(u,dest,true);return true;
  }
  // Version links and the compact selector are generated from the same table.
  // Use the target URL as-is: it already selects the matching section, or
  // the overview if this release has no help. Never copy the old query.
  function followReaderLink(value){
    let url,dest;
    try{
      url=new URL(value,location.href);
      if(url.origin!==location.origin||url.username||url.password||!url.pathname.endsWith('/app.html'))return false;
      dest=family(hubPath(url));
    }catch{return false;}
    const current=family(rendered);
    if(!compatible(current,dest)||current.lang!==dest.lang)return false;
    if(hubPath(url)===rendered){
      if(url.hash)return false;
      generation++;return true;
    }
    openRoute(url,dest,false);return true;
  }
  document.addEventListener('click',e=>{
    if(e.defaultPrevented||e.button||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||!sameOriginPreview())return;
    const a=e.target.closest?.('#versions a[href],[data-ref-toolbar] nav a[href],a[data-reader-tab][href]');
    if(!a||a.hasAttribute('download')||(a.target&&a.target!=='_self'))return;
    if(followReaderLink(a.href))e.preventDefault();
  });
  document.addEventListener('change',e=>{
    const picker=e.target;
    if(!picker.matches('select[data-version-picker]')||e.defaultPrevented||!sameOriginPreview())return;
    const next=picker.value;
    // Do not label the old content as the next release while loading, or if
    // its identity check fails. The next verified document owns the new value.
    picker.selectedIndex=Math.max(0,Array.from(picker.options).findIndex(o=>o.defaultSelected));
    if(next)followReaderLink(next);
  });
  // Native navigation away from an edited terminal draft must not silently
  // destroy it. Avoid a permanent beforeunload handler on all other pages.
  const warnDraft=e=>{e.preventDefault();e.returnValue='';};
  function guardDraft(){
    const host=document.getElementById('hub-form');
    const edited=state=>!!state&&[...state.states.values()].some(s=>typeof s.manual==='string');
    const dirty=edited(host?.atlasSnapshot?.()??host?.atlasResume)||
      [...tabMemory].some(([key,row])=>key!==keyFor(rendered)&&edited(row.draft));
    if(dirty)addEventListener('beforeunload',warnDraft);
    else removeEventListener('beforeunload',warnDraft);
  }
  document.addEventListener('input',guardDraft);
  document.addEventListener('click',guardDraft);
  window.addEventListener('atlas-content-mounted',()=>queueMicrotask(guardDraft));
  window.addEventListener('taffish-language-change',guardDraft);

  function sameOriginPreview(){return /^https?:$/.test(location.protocol);}
  const rememberText=()=>{if(location.search||location.hash)refreshLinks();};
  rememberText();window.addEventListener('hashchange',refreshLinks);
  for(const a of links()){
    const warm=()=>{if(sameOriginPreview()&&a.dataset.locale!==language())getPage(urlFor(a)).catch(()=>{});};
    a.addEventListener('pointerenter',warm);a.addEventListener('focus',warm);
    a.addEventListener('click',event=>{
      if(event.button||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
      if(!sameOriginPreview()){
        refreshLinks();
        if(a.dataset.locale!==language()&&(document.getElementById('hub-form')?.atlasSnapshot||document.querySelector('[data-atlas-search] input')?.value||document.querySelector('[data-manual-query]')?.value)){
          // File documents have no shared HTTP origin. Do not discard an active
          // draft or send it through a URL or storage to simulate shared state.
          event.preventDefault();
          hint(language()==='zh'?'直接打开文件时不能在译文间保留试填。当前内容未改变；请在新标签打开语言链接，或用本地预览地址。':'A file preview cannot move this draft between languages. Your inputs are unchanged. Open the language link in a new tab, or use the local preview server.');
        }else saveLanguage(a.dataset.locale);
        return;
      }
      event.preventDefault();const url=urlFor(a);switchPage(url,a.dataset.locale);
    });
  }
  window.addEventListener('popstate',()=>{
    if(hubPath(location.href)===rendered){generation++;refreshLinks();return;}
    if(routePop(new URL(location.href)))return;
    const n=document.head.querySelector('link[hreflang="en"]');
    const oldBase=new URL(rendered,location.origin);
    const lang=location.pathname.split('/')[1];
    switchPage(new URL(location.href),lang,true);
  });
})();
