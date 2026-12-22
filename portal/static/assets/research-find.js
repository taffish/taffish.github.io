/* Small, bilingual supplement to the existing app / task / parameter search, no network. */
(()=>{
  'use strict';
  if(window.__hubResearchFind)return;
  window.__hubResearchFind=true;
  const clean=s=>s.normalize('NFKC').toLowerCase().replace(/[\s_./\-‐‑–—]+/gu,'').trim();
  function mount(){
    const input=document.querySelector('[data-atlas-search] input'),nav=document.querySelector('[data-research-hits]'),t=document.querySelector('[data-research-options]');
    if(!input||!nav||!t||input.dataset.researchBound)return;
    input.dataset.researchBound='true';
    const data=Array.from(t.content.querySelectorAll('a'),a=>({a,keys:a.dataset.key.split(' | ').map(clean)}));
    function update(){
      const q=clean(input.value),out=nav.querySelector('div');
      const found=q.length<2?[]:data.map(x=>({a:x.a,score:Math.min(...x.keys.map(k=>k===q?0:k.startsWith(q)?1:k.includes(q)?2:99))}))
          .filter(x=>x.score<99).sort((a,b)=>a.score-b.score).slice(0,6);
      out.replaceChildren(...found.map(x=>x.a.cloneNode(true)));nav.hidden=!found.length;
    }
    input.addEventListener('input',update);input.form?.addEventListener('submit',update);update();
  }
  mount();window.addEventListener('atlas-content-mounted',()=>queueMicrotask(mount));
})();
