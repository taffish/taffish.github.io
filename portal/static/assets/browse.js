function mountAtlas_browse(){
/* A progressive enhancement: every App and version has an actual link before this script runs. */
(() => {
  "use strict";
  const page = document.querySelector("[data-browse]");
  if (!page || !window.HubRank) return;
  const form = page.querySelector("[data-filters]"), el = form.elements;
  const list = page.querySelector("[data-app-list]"), cards = [...list.querySelectorAll("article[data-app]")];
  const pager = page.querySelector("[data-pager]"), size = pager.querySelector("[data-size]");
  const params = new URLSearchParams(location.search), zh = page.dataset.lang === "zh";
  const t=(cn,en)=>zh?cn:en;
  const ranking=window.directoryRanking;
  const entries=cards.map(card=>({card,match:ranking.bind(card,t)}));
  const positive = n => Math.max(1, parseInt(n, 10) || 1);
  let current = positive(params.get("page"));
  const target = params.get("pkg"), version = params.get("ver");
  if (target) {
    const card = cards.find(x => x.dataset.app === target);
    const links = card ? [...(card.querySelector("template[data-version-links]")?.content || card).querySelectorAll("a[data-v]")] : [];
    const exact = links.find(n => n.dataset.v === (version || card?.dataset.default));
    if (exact) { location.replace(new URL(exact.getAttribute("href"), document.baseURI).href); return; }
    const warn = document.createElement("p");
    warn.setAttribute("role", "status"); warn.className = "p-caption";
    warn.textContent = zh ? "链接指定的应用或版本不在此快照中；未自动替换为其他版本。" :
      "The requested App or version is absent from this snapshot. No substitute was selected.";
    form.before(warn);
  }
  el.q.value = params.get("q") || "";
  for (const key of ["kind","sort","topic"]) {
    const s = el.namedItem(key), v = params.get(key);
    if (v && [...s.options].some(o => o.value === v)) s.value = v;
  }
  for (const key of ["deps","container","help"]) el.namedItem(key).checked = params.get(key) === "1";
  const validSize = n => ["25","50","100"].includes(n);
  const sizeKey = "taffish_hub_page_size";
  let preference;
  try { preference = localStorage.getItem(sizeKey); } catch {}
  if (validSize(params.get("per_page"))) size.value = params.get("per_page");
  else if (validSize(preference)) size.value = preference;
  function rememberSize(){
    preference = size.value;
    try { localStorage.setItem(sizeKey,preference); } catch {}
    refresh();
  }
  // Human topic values are used in query strings. Read exact membership from the
  // options, not a substring in prose or an inferred cross-version label.
  const topics = new Map([...el.topic.options].map(o => [o.value, o.dataset.token || ""]));
  const refresh=e=>{current=1;draw(e?.target===el.q)};
  const reflect = window.mountHubDirectory(form,"kind",refresh,()=>{size.value="25";rememberSize()});
  const draw=ranking.search(form,cards.map(c=>c.dataset.app),t,render);
  function render(query,update) {
    el.sort.options[0].textContent=query.text?t("相关度","Relevance"):t("默认排序","Default");
    const active = entries.filter(entry => {
      const {card}=entry;
      const d=card.dataset;
      return (el.kind.value === "all" || d.kind === el.kind.value)
        && (!el.topic.value || d.topics.split(" ").includes(topics.get(el.topic.value)))
        && (!el.deps.checked || d.deps === "1") && (!el.container.checked || d.image === "1")
        && (!el.help.checked || d.help === "1") && (entry.score=entry.match(query))>=0;
    });
    if(el.sort.value==="relevance"&&query.text)active.sort((a,b)=>b.score-a.score);
    if(el.sort.value==="recent")active.sort(({card:a},{card:b})=>
      b.dataset.date.localeCompare(a.dataset.date)||a.dataset.app.localeCompare(b.dataset.app));
    const per=Number(size.value), total=Math.max(1,Math.ceil(active.length/per));
    current=Math.min(current,total);
    const start=(current-1)*per;
    cards.forEach(c=>c.hidden=true);
    active.slice(start,start+per).forEach(({card})=>{card.hidden=false;list.append(card);});
    const labels = ["help","deps","container"].filter(k=>el.namedItem(k).checked)
      .map(k=>el.namedItem(k).closest("label").textContent.trim());
    if(el.topic.value)labels.unshift(el.topic.value);
    reflect(!!(query.text||el.kind.value!=="all"||labels.length||el.sort.value!=="relevance"),labels);
    const summary = zh ? `匹配 ${active.length} 个应用` : `${active.length} matching App${active.length===1?"":"s"}`;
    page.querySelector("[data-browse-status]").textContent = [...labels,summary].join(" · ");
    page.querySelector("[data-empty]").hidden = !!active.length; pager.hidden=!active.length;
    pager.querySelector("[data-prev]").disabled=current<=1;
    pager.querySelector("[data-next]").disabled=current>=total;
    pager.querySelector("[data-page]").textContent = `${current} / ${total}`;
    if (update && location.protocol !== "file:") {
      const p=new URLSearchParams();
      if (el.q.value.trim()) p.set("q",el.q.value.trim());
      if (el.kind.value!=="all") p.set("kind",el.kind.value);
      if (el.sort.value!=="relevance") p.set("sort",el.sort.value);
      if (el.topic.value) p.set("topic",el.topic.value);
      for(const key of ["deps","container","help"]) if(el.namedItem(key).checked) p.set(key,"1");
      if(current>1) p.set("page",String(current));
      if(per!==25 || current>1 || params.has("per_page")) p.set("per_page",String(per));
      history.replaceState(null,"", location.pathname+(p.toString()?"?"+p.toString():"")+location.hash);
    }
  }
  form.hidden=false;
  form.addEventListener("submit",e=>{e.preventDefault();current=1;draw();});
  form.addEventListener("input",refresh);
  size.addEventListener("change",rememberSize);
  function move(delta) {
    current=Math.max(1,current+delta);draw();
    page.querySelector(".dk-bar").scrollIntoView({block:"start"});
    list.querySelector("article:not([hidden]) h2 a")?.focus({preventScroll:true});
  }
  pager.querySelector("[data-prev]").addEventListener("click",()=>move(-1));
  pager.querySelector("[data-next]").addEventListener("click",()=>move(1));
  draw(false,false);
})();

}
mountAtlas_browse();
if(typeof window!=='undefined')window.addEventListener('atlas-content-mounted',mountAtlas_browse);
