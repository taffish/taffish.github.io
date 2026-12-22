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
