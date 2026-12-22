// Consume one exact directory-to-reader visit without changing shareable App
// URLs. Never infer a source from an older visit or an arbitrary referrer.
(() => {
  const key = 'hub.lexicon.visit';
  const target = new URL(location.href);
  let from,label;
  const command=target.searchParams.has('command');
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return;
    sessionStorage.removeItem(key);
    const visit = JSON.parse(raw);
    const age = Date.now() - visit.at;
    const lang = target.pathname.match(/^\/(en|zh)\/app\.html$/)?.[1];
    if (!lang || !target.searchParams.get('app') || !target.searchParams.get('version') || visit.to !== target.href ||
        !Number.isFinite(visit.at) || age < 0 || age > 120000) return;
    from = new URL(visit.from);
    const prefix = '/' + lang + '/tasks/';
    if (!/^https?:$/.test(from.protocol) || from.origin !== target.origin || from.username || from.password) return;
    const directory=from.pathname.match(/^\/(?:(zh|en)\/)?(browse|flows)\/(?:index\.html)?$/);
    if(directory && !command && (!directory[1] || directory[1]===lang) && !from.searchParams.has('pkg')){
      label=directory[2]==='browse'?['返回应用目录','Back to apps']:['返回工作流','Back to workflows'];
    }else if(from.pathname.startsWith(prefix) &&
        /^(?:topics\/(?:[\w.+-]+\/){0,2}|by-app\/(?:[\w.+-]+\/)?)?(?:index\.html|page-\d+\.html)?$/.test(from.pathname.slice(prefix.length))){
      label=['返回词典结果','Back to dictionary results'];
    }else return;
  } catch {
    // A reader with disabled storage still gets the standard breadcrumbs.
    return;
  }

  function mount() {
    const trail = document.querySelector(command?'#content .book .term-trail':'#content .term-trail');
    if (!trail) return;
    const current = new URL(location.href);
    // A precise dictionary entry is scoped to its command and release. App
    // names open the whole App, so its tabs and version picker keep the link.
    const fields=command?['app','version','command']:['app','command'];
    if (!fields.every(name =>
      current.searchParams.get(name) === target.searchParams.get(name))) return;
    const link=command?document.createElement('a'):trail.querySelector('[data-reader-back]');
    if(!link)return;
    if(command){
      if(trail.querySelector('[data-lex-return]'))return;
      link.dataset.lexReturn='';
      trail.prepend(link,' · ');
    }
    link.href = from.href;
    link.textContent = '← '+label[document.documentElement.lang.startsWith('zh')?0:1];
  }
  window.addEventListener('atlas-content-mounted', mount);
  mount();
})();
