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
