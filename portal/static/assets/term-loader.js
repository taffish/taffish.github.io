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
