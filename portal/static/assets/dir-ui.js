/* Static links do all navigation. This small enhancement isolates connected tracks. */
(()=>{
  function paint(link){
    const map=link.closest('.dm-diagram');if(!map)return;
    const id=link.dataset.mapModule;
    for(const el of map.querySelectorAll('[data-map-edge]')){
      const on=el.dataset.from===id || el.dataset.to===id;
      el.classList.toggle('dm-on',on);el.classList.toggle('dm-off',!on);
    }
    link.classList.add('dm-on');
  }
  function clear(link){
    const map=link.closest('.dm-diagram');if(map)for(const el of map.querySelectorAll('.dm-on,.dm-off'))el.classList.remove('dm-on','dm-off');
  }
  for(const [event,fn] of [['focusin',paint],['focusout',clear],['pointerover',paint],['pointerout',clear]]){
    document.addEventListener(event,e=>{
      const link=e.target.closest?.('.dm-diagram [data-map-module]');
      if(link && !link.contains(e.relatedTarget))fn(link);
    });
  }
})();
