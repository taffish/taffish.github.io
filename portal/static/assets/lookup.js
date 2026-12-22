function mountAtlas_lookup(){
/* Browser-local ranked lookup. Ordinary HTML paths remain usable without this enhancement. */
(() => {
  "use strict";
  const has=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  const bucket=key=>{
    let h=2166136261;
    for(const b of new TextEncoder().encode(key)) h=Math.imul(h^b,16777619)>>>0;
    return h&255;
  };
  function terms(value) {
    const words=String(value).normalize("NFKC").trim().slice(0,180).match(/[\u3400-\u9fff]+|--?[A-Za-z][\w-]*|[A-Za-z0-9][A-Za-z0-9._+-]*/gu)||[], out=[];
    for (let t of words) {
      if (/^[\u3400-\u9fff]{2,}$/u.test(t)) {
        for(let n=0;n<t.length-1;n++)out.push(t.slice(n,n+2));
      } else if(t.startsWith("-")) out.push("!"+t);
      else { t=t.toLowerCase().replace(/\.+$/u,""); if(t)out.push(t); }
    }
    return [...new Set(out)].slice(0,30);
  }
  function unpack(encoded) {
    const bytes=atob(encoded);const out=new Map();let id=0;
    for(let i=0;i<bytes.length;){
      let delta=0,shift=0,byte;
      do { byte=bytes.charCodeAt(i++);delta+=(byte&127)*2**shift;shift+=7; } while(byte&128);
      id+=delta;out.set(id,bytes.charCodeAt(i++));
    }
    return out;
  }
  function combine(chunks,def) {
    if(!chunks.length)return [];
    const [first,...rest]=chunks.sort((a,b)=>a.size-b.size);
    const ids=[];
    for(const [id,weight] of first) {
      let score=weight;
      if(rest.every(c=>c.has(id)&&(score+=c.get(id))>0))ids.push([id,score+(def.has(id)?3:0)]);
    }
    return ids.sort((a,b)=>b[1]-a[1]||a[0]-b[0]).map(x=>x[0]);
  }
  const keyFor=r=>r[0]+"\n"+r[1]; // combined with App identity to group version matches only
  // Keep option case intact. Only an exact application/launcher may scope an
  // explicit version: another app with the same release is not a fallback.
  function plan(value,meta,rank){
    const words=terms(value);
    const parsed=rank.parse(words[0]);
    const app=parsed.name;
    const direct=meta.v.some(([name])=>rank.norm(name)===app);
    if(parsed.version)words.splice(0,1,app,parsed.version);
    else if(direct||words[0]?.startsWith("taf-")&&meta.v.some(([name])=>rank.norm(name).startsWith(app)))words[0]=app;
    const versions=meta.v.map(v=>rank.norm(v[1])),known=new Set(versions);
    const requested=new Set(),tokens=[];
    for(const word of words){
      const version=word.replace(/^v(?=\d[\w.+-]*-r\d+$)/,"");
      if(known.has(version)||/^\d[\w.+-]*-r\d+$/.test(version))requested.add(version);
      else tokens.push(word);
    }
    const scoped=direct||!!parsed.version||!!rank.parse(value).version;
    const selected=requested.size?versions.flatMap((v,i)=>requested.has(v)&&(!scoped||rank.norm(meta.v[i][0])===app)?[i]:[]):null;
    const standalone=!tokens.length&&!!requested.size;
    if(standalone)tokens.push("~versions");
    tokens.push(...[...requested].map(v=>"@"+v));
    return {tokens,selected,standalone,app,direct};
  }
  // Relevance tiers sit above posting weights. A record mentioning another
  // App in its title is still discoverable, but never owns that App's name.
  function promote(postings,meta,plan,rank){
    const {app,direct,tokens}=plan;
    if(!app||!(/^[a-z0-9]/.test(app))||tokens[0]!==app)return;
    const ranks=new Map(),solo=tokens.length===1,onlyApp=tokens.slice(1).every(t=>t.startsWith("@"));
    for(const [id,[name]] of meta.v.entries()){
      if(!ranks.has(name))ranks.set(name,rank.identity(app,name,""));
      const tier=ranks.get(name);
      if(tier===4)postings.set(id,onlyApp?1000:400);
      else if(solo&&app.length>=2&&tier>=2)postings.set(id,tier===3?300:65);
    }
    if(!direct&&(!solo||app.length<2))return;
    let start=meta.v.length;
    for(const [count,v] of meta.owners||[]){
      const tier=ranks.get(meta.v[v][0]);
      if(tier===4||(!direct&&tier===3)){
        for(let id=start;id<start+count;id++)
          postings.set(id,(tier===4?400:115)+(onlyApp?(postings.get(id)||0):0));
      }
      start+=count;
    }
  }
  if(typeof module!=="undefined"&&module.exports)module.exports={bucket,terms,unpack,combine,keyFor,plan,promote};
  if(typeof document==="undefined")return;
  // Anchor shard URLs to this script, not the depth of the current dictionary page.
  const data=(mountAtlas_lookup.base??=new URL("search/",document.currentScript.src));
  const {cache,waiting}=(globalThis.__atlasLookupCache??={cache:new Map(),waiting:new Map()});
  globalThis.AtlasLookupData=(key,v)=>{if(waiting.has(key)){cache.set(key,v);waiting.get(key).resolve(v);waiting.delete(key);}};
  function load(key) {
    if(!/^(?:meta|lex|[pr]\d+|t[a-z]+)$/.test(key))return Promise.reject(Error("unknown search shard"));
    if(key!=="meta"&&!cache.has("meta"))return load("meta").then(()=>load(key));
    if(cache.has(key))return Promise.resolve(cache.get(key));if(waiting.has(key))return waiting.get(key).promise;
    let resolve,reject;const promise=new Promise((r,j)=>{resolve=r;reject=j;});
    const s=document.createElement("script");
    const fail=()=>{if(waiting.has(key)){waiting.delete(key);reject(Error("unavailable search shard"));}s.remove();};
    waiting.set(key,{promise,resolve});s.onerror=fail;s.onload=()=>{if(!cache.has(key))fail();else s.remove();};
    const src=new URL(key+".js",data);
    if(key!=="meta"){
      const digest=cache.get("meta").integrity?.[key];
      if(!digest){fail();return promise;}
      s.integrity=digest;src.searchParams.set("v",digest.slice(7,23));
    }
    s.src=src.href;document.head.append(s);return promise;
  }
  let defaults;
  async function query(value) {
    const meta=await load("meta");
    const rank=window.HubRank,request=plan(value,meta,rank);
    const {tokens:q,selected,standalone}=request;
    if(!q.length||selected?.length===0)return {ids:[],selected,meta,standalone};
    let text=String(value).normalize("NFKC").trim();
    if(request.direct)text=text.replace(/^\S+\s*/u,'');
    if(selected)text=text.replace(/^v?\d[\w.+-]*-r\d+\s+/iu,'');
    const {task:intent,flags}=meta.intents&&window.HubIntent?rank.scoped(text,window.HubIntent):{};
    if(intent){
      // Combine qualifiers only on a single release's usage record.
      const rows=meta.intents.includes(intent.key)?await load('t'+intent.key):[];
      const allowed=await Promise.all([...new Set(flags)].map(async flag=>{
        const key='option:'+flag,shard=await load("p"+bucket(key));
        return has(shard,key)?unpack(shard[key]):new Map();
      }));
      const rest=rows.flatMap(([id,indices,...evidence])=>{
        if(!allowed.every(set=>set.has(id)))return [];
        const vs=indices.filter(i=>(!request.direct||rank.norm(meta.v[i][0])===request.app)&&(!selected||selected.includes(i)));
        return vs.length?[[id,vs,...evidence]]:[];
      });
      return {meta,selected,standalone,intent,...window.HubIntent.rank(intent,rest,meta)};
    }
    defaults??=unpack(meta.default);
    const chunks=await Promise.all(q.map(async t=>{
      const keys=[t];if(/^[a-z0-9]/u.test(t)&&t.length>=2&&t.length<19)keys.push("^"+t);
      const sets=await Promise.all(keys.map(async k=>{
        const data=await load("p"+bucket(k));return has(data,k)?unpack(data[k]):new Map();
      }));
      const merged=sets[0];for(const other of sets.slice(1))for(const [id,w] of other)merged.set(id,Math.max(w,merged.get(id)||0));return merged;
    }));
    promote(chunks[0],meta,request,rank);
    const ids=combine(chunks,defaults);
    if(!ids.length&&request.direct&&!q.some(k=>k.startsWith("!"))){
      const related=meta.v.flatMap(([name],i)=>rank.norm(name)===request.app&&(!selected||selected.includes(i))?[i]:[]);
      return {ids:related,selected,meta,standalone,fallback:true};
    }
    return {ids,selected,meta,standalone};
  }
  window.hubLookup={load,query,terms};
  const box=document.querySelector("[data-atlas-search]");if(!box)return;
  const base=new URL(box.dataset.root,document.baseURI), zh=box.dataset.lang==="zh";
  const tr=(a,b)=>zh?a:b, form=box.querySelector("form"), input=box.querySelector("input"), list=box.querySelector("ul");
  const status=box.querySelector(".lookup-status"), more=box.querySelector(".lookup-more");
  const names={app:tr("应用","App"),usage:tr("用法","Task"),parameter:tr("参数","Parameter"),command:tr("命令","Command")};
  let ticket=0,pending, ids=[],cursor=0, groups=new Map(), m,selected=null,intent,notes,fallback;
  const cmp=(a,b)=>a.localeCompare(b,"en",{numeric:true});
  const dest=(v,rel)=>hubURL(new URL(rel? v[2].slice(0,v[2].lastIndexOf("/")+1)+rel.replace(/#(usage|parameter)-(.+)$/, '?$1=$2#$1-$2') : v[2],base));
  function render() {
    const frag=document.createDocumentFragment();
    let last='',direct=0;
    for(const {r,vs,note} of groups.values()){
      const versions=[...vs].map(i=>m.v[i]).sort((a,b)=>Number(b[3])-Number(a[3])||cmp(b[1],a[1]));
      const v=versions[0],li=document.createElement("li"),a=document.createElement("a"),p=document.createElement("small");
      a.textContent=r[zh?4:5];a.href=dest(v,r[1]);a.dataset.app=v[0];a.dataset.kind=r[0];a.dataset.version=v[1];
      p.textContent=names[r[0]]+" · "+v[0]+" "+v[1]+(r[2]?" / "+r[2]:"");li.append(a,p);
      if(intent||fallback){
        const app=r[0]==="app",source=app?"metadata":"usage";
        if(!app)direct++;
        if(last!==source){
          const head=document.createElement("strong");
          head.className="lookup-tier";head.dataset.tier=source;
          head.textContent=app?tr("相关应用","Related apps"):tr("匹配用法","Matching uses");
          li.prepend(head);last=source;
        }
        li.dataset.tier=source;
        p.className="rank-hint";p.dataset.source=source;
        if(app)p.textContent=v[1];
        const hint=window.HubIntent.explain(note,zh);
        if(!app)p.textContent+=" · "+window.HubIntent.describe(intent,zh);
        if(hint)p.textContent+=" · "+hint;
        if(app&&!hint)p.textContent+=" · "+tr("应用简介与标签","App description and tags");
      }
      if(versions.length>1){
        const d=document.createElement("details"),s=document.createElement("summary");
        s.textContent=tr("其他匹配版本","Other matching versions")+" ("+(versions.length-1)+")";d.append(s);
        for(const other of versions.slice(1)){const b=document.createElement("a");b.href=dest(other,r[1]);b.textContent=other[1];d.append(b,document.createTextNode(" "));}li.append(d);
      }
      frag.append(li);
    }
    list.replaceChildren(frag);list.hidden=!groups.size;more.hidden=cursor>=ids.length;
    if(intent&&groups.size){
      const related=groups.size-direct;
      status.textContent=direct?
        tr("已列出 "+direct+" 组用法","Showing "+direct+" usage group"+(direct===1?"":"s"))+
          (related?tr(" · 另有 "+related+" 个相关应用，仅供参考"," · "+related+" related apps for reference"):""):
        tr("没有直接匹配的用法。以下应用资料仅供参考，请核对原版帮助。","No matching use. Check the original help for these related apps.");
    }else status.textContent=groups.size?tr("已列出 "+groups.size+" 组匹配，按应用与词条合并版本。",groups.size+" matching groups shown. Versions are grouped by app and entry."):tr("未找到匹配的 App、用法或参数。","No matching Apps, usage entries or parameters.");
  }
  async function page(mine) {
    const goal=groups.size+12;
    // Fetch just metadata blocks containing the next hits, not the full catalog.
    while(groups.size<goal&&cursor<ids.length&&mine===ticket) {
      const batch=ids.slice(cursor,cursor+Math.min(12,goal-groups.size));
      const parts=await Promise.all(batch.map(id=>load("r"+Math.floor(id/m.b))));
      if(mine!==ticket)return;
      cursor+=batch.length;
      batch.forEach((id,i)=>{
        const r=parts[i][id%m.b], chosen=r[6].filter(v=>!selected||selected.includes(v));
        if(!chosen.length)return;
        const family=m.v[chosen[0]][0]+"\n"+keyFor(r)+"\n"+r[zh?4:5];
        if(!groups.has(family))groups.set(family,{r,vs:new Set(),note:notes?.get(id)});
        const g=groups.get(family);chosen.forEach(v=>g.vs.add(v));
      });
    }
    if(mine===ticket)render();
  }
  function error(mine){
    if(mine===ticket)status.textContent=tr("暂时无法读取搜索数据。可使用下方浏览入口，或再试一次。","Search data could not be loaded. Browse the links below or try again.");
  }
  async function search(mine) {
    if(!terms(input.value).length||mine!==ticket)return;
    try {
      const result=await query(input.value);
      if(mine!==ticket)return;
      ({ids,selected,meta:m,intent,notes,fallback}=result);cursor=0;groups=new Map();await page(mine);
    }catch{error(mine);}
  }
  function queue(immediate=false){
    clearTimeout(pending);const mine=++ticket;ids=[];cursor=0;groups=new Map();list.replaceChildren();list.hidden=more.hidden=true;
    status.textContent=terms(input.value).length?tr("正在查找…","Searching…"):"";
    if(input.value.trim())pending=setTimeout(()=>search(mine),immediate?0:150);
  }
  form.hidden=false; input.addEventListener("input",()=>queue());
  form.addEventListener("submit",ev=>{ev.preventDefault();queue(true);});
  more.addEventListener("click",async()=>{const mine=ticket;more.disabled=true;try{await page(mine);}catch{error(mine);}finally{more.disabled=false;}});
})();

}
mountAtlas_lookup();
if(typeof window!=='undefined')window.addEventListener('atlas-content-mounted',mountAtlas_lookup);
