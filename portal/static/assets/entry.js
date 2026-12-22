(() => {
  const self=document.currentScript;
  const base=new URL('../',self.src);
  const requested=new URL(location.href);const query=requested.searchParams;
  const valid=value=>value==='zh'||value==='en';
  let lang=query.get('lang');
  if(!valid(lang))try{
    for(const key of ['taffish-site-language','taffish_hub_locale','taffish-hub-locale','taffish-language']){
      const value=localStorage.getItem(key);
      if(valid(value)){lang=value;break}
    }
  }catch{}
  if(!valid(lang))lang='en';
  let route=self.dataset.entry || 'index.html';
  if(route==='index.html' && ['pkg','q','kind','sort','ver','page','per_page','deps','container','image'].some(k=>query.has(k)))route='browse/index.html';
  const u=new URL(lang+'/'+route,base);u.search=requested.search;u.hash=requested.hash;location.replace(u);
})();
