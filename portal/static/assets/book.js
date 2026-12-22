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
