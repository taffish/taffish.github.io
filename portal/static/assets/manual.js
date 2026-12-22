/* All version links and help articles work without JavaScript. */
(()=>{
  if(window.HubVersionGuide)return;
  const init=()=>{
    for(const x of document.querySelectorAll('[data-manual-search], [data-copy-install]'))x.hidden=false;
  };
  document.addEventListener('click',async e=>{
    const btn=e.target.closest('[data-copy-install]');if(!btn)return;
    const code=btn.parentElement.querySelector('code'),out=btn.parentElement.querySelector('[data-copy-status]'),zh=document.documentElement.lang.startsWith('zh');
    if(!code||!out)return;
    try{await navigator.clipboard.writeText(code.textContent);out.textContent=zh?'已复制。':'Copied.'}
    catch{const r=document.createRange();r.selectNodeContents(code);const s=getSelection();s.removeAllRanges();s.addRange(r);out.textContent=zh?'已选中命令，可手动复制。':'Command selected. Copy it manually.'}
  });
  document.addEventListener('input',e=>{
    const input=e.target.closest('[data-manual-query]');if(!input)return;
    const tokens=input.value.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
    const tasks=input.closest('#tasks');let matches=0;
    for(const group of tasks.querySelectorAll('[data-manual-group]')){
      const rows=[...group.querySelectorAll('[data-manual-task]')];let n=0;
      for(const row of rows){row.hidden=!tokens.every(t=>row.dataset.manualTask.toLocaleLowerCase().includes(t));if(!row.hidden)n++}
      group.hidden=rows.length>0&&!n;matches+=n;
    }
    for(const section of tasks.querySelectorAll('[data-manual-kind]'))section.hidden=!section.querySelector('[data-manual-group]:not([hidden])');
    tasks.querySelector('[data-manual-empty]').hidden=matches>0||!tokens.length;
  });
  window.HubVersionGuide={init};init();
  window.addEventListener('atlas-content-mounted',init);
  document.addEventListener('DOMContentLoaded',init,{once:true});
  new MutationObserver(init).observe(document.body,{childList:true});
})();
