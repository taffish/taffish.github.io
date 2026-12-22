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
