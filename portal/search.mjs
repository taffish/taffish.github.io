// Build a coherent search generation from current source records only.
// Posting IDs are dense and local to this build; stale generations are never read.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {localized} from './text.mjs';
import lex from './static/assets/lex-model.js';
import {taskLists} from './lexicon.mjs';
import {intent,overview,project,titleAndNames,facets,taskHints} from '../runtime/live/task-index.mjs';
export {titleAndNames,facets,taskHints};
const bucket=key=>{
  let h=2166136261;
  for(const b of new TextEncoder().encode(key)) h=Math.imul(h^b,16777619)>>>0;
  return h&255;
};
const envelope = key=>'globalThis.AtlasLookupData('+JSON.stringify(key)+',';
const emit = (write,key,payload)=>{
  const json=JSON.stringify(payload).replace(/[<>\u2028\u2029]/gu,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
  const text=envelope(key)+json+');\n';
  write('assets/search/'+key+'.js',text);
  return Buffer.byteLength(text);
};
function pack(items){
  const result=[];
  let prev=-1;
  for(const [id,weight] of items){
    assert.ok(Number.isSafeInteger(id)&&id>prev&&weight>0&&weight<256);
    let delta=id-Math.max(0,prev);
    while(delta>=128){result.push((delta&127)|128);delta>>>=7}
    result.push(delta,weight);
    prev=id;
  }
  return Buffer.from(result).toString('base64');
}
const cmp=(a,b)=>a===b?0:a<b?-1:1;
const sortKeys=([a],[b])=>cmp(a,b);
function terms(t){
  // Same normalization and option case sensitivity as lookup.js, without
  // truncating authored text to the query box's 180-character input limit.
  const all=String(t).normalize('NFKC').match(/[\u3400-\u9fff]+|--?[A-Za-z][\w-]*|[A-Za-z0-9][A-Za-z0-9._+-]*/gu)??[];
  return all.flatMap(term=>{
    if(/^[\u3400-\u9fff]{2,}$/u.test(term))return Array.from(term.slice(1),(_,n)=>term.slice(n,n+2));
    if(term.startsWith('-'))return ['!'+term];
    return [term.toLowerCase().replace(/\.+$/u,'')];
  });
}

export const comparisonFacts=lex.comparisonFacts;
export function commandNames(p){
  const pid=p.id.slice(1),base=Array.isArray(p.baseCommand)?p.baseCommand:[p.baseCommand??pid];
  return {base,names:[...base,...(p['taffish:form']?.aliases??[]),pid]};
}
const indexedPath=(version,rel)=>version[2].replace(/index\.html$/,'')+rel.replace(/#(usage|parameter)-(.+)$/,'?$1=$2#$1-$2');
const get=(m,k,make=()=>[])=>{if(!m.has(k))m.set(k,make());return m.get(k)};


// One lead per App, selected by the same ranking and edition preferences as
// the interactive search. This view exists only in memory during generation.
export function taskLeads(tasks,versions,records){
  return [...tasks].sort(sortKeys).map(([key,hits])=>{
    const q={key,types:[]},usage=[],metadata=[];
    for(const {id,app,version,source} of intent.rank(q,hits,{v:versions}).apps.values()){
      if(source==='metadata')metadata.push({app,version});
      else {
        const [kind,path]=records[id];
        assert.equal(kind,'usage');
        const [,slug]=path.match(/^commands\/([^/]+)\/index\.html#usage-/);
        usage.push({app,version,slug});
      }
    }
    return {key,zh:intent.describe(q,true),en:intent.describe(q,false),usage,metadata};
  });
}

export function buildSearch({seed,save,write,rows,versions:live,compare,apps}){
  const size=64;
  const versions=live.map(v=>[v.app,v.version,v.url,!!v.default]);
  const versionsByKey=new Map(versions.map(([name,version],i)=>[name+'/'+version,i]));
  const changed=new Set(rows.map(x=>x.app+'/'+x.version));
  assert.equal(rows.length,changed.size);
  for(const key of changed)assert.ok(versionsByKey.has(key),key);
  const records=[], tagged=new Map(), editions=[];
  const signals=[];
  const newRecords=new Map(),extra=Array.from({length:256},()=>new Map());
  // Metadata comes from the new Index, independently of guide availability.
  for(const [idx,v] of live.entries()){
    const weights=new Map();
    const take=(input,score,prefix=false)=>{
      for(const term of terms(input??'')){
        weights.set(term,Math.max(weights.get(term)??0,score));
        if(prefix&&/^[a-z0-9]/.test(term))for(let k=2;k<Math.min(term.length,19);k++)weights.set('^'+term.slice(0,k),50);
      }
    };
    take(v.app,212,true);take(v.command,160,true);
    take(v.summary,18);
    for(const term of [...(v.categories??[]),...(v.keywords??[])])take(term,25);
    const id=records.length;
    records.push(['app','','',v.app,v.app,v.app,[idx]]);
    signals[id]=overview(v);
    weights.set('~versions',1);
    for(const [term,w] of weights)get(extra[bucket(term)],term).push([id,w]);
  }
  for(const {app,version,commands,item} of rows){
    const idx=versionsByKey.get(app+'/'+version);
    editions[idx]={kind:live[idx].kind,profile:item?.profile,status:item?.status,revision:item?.revision};
    for(const {p,slug,uses,fields} of commands){
      const pid=p.id.slice(1), path='commands/'+slug+'/index.html';
      function add(kind,suffix,key,title,names,body,boost=0,zhTitle=title,signal=[],flags=[]){
        const rel=path+suffix,weights=new Map();
        function take(t,score,prefix=false){
          if(!t)return;
          const put=(key,s)=>weights.set(key,Math.max(s+boost,weights.get(key)??0));
          for(const term of terms(t)){
            put(term,score);
            if(prefix&&/^[a-z0-9]/.test(term))for(let k=2;k<Math.min(term.length,19);k++)put('^'+term.slice(0,k),Math.min(50,score));
          }
        }
        // Dedicated postings intersect task evidence with this usage's inputs.
        // Ordinary flag searches continue to return parameter declarations.
        for(const flag of flags)weights.set('option:'+flag,1);
        take(app,22);
        take(pid,kind==='command'?135:24,kind==='command');
        for(const name of names)take(name,kind==='command'?182:kind==='parameter'?205:68,true);
        for(const name of new Set([title,zhTitle]))take(name,kind==='usage'?103+Math.max(0,7-Math.floor(name.length/3)):88,true);
        for(const text of body)take(text,kind==='usage'?33:18);
        const row=[kind,rel,pid,key,zhTitle,title];
        const sig=createHash('sha256').update(JSON.stringify([app,row,[...weights].sort(sortKeys),signal])).digest('hex');
        const prior=newRecords.get(sig);
        if(prior!==undefined)records[prior][6].push(idx);
        else{
          const id=records.length;
          newRecords.set(sig,id);
          records.push([...row,[idx]]);
          signals[id]=signal;
          for(const [term,w]of weights)get(extra[bucket(term)],term).push([id,w]);
        }
      }
      const {base,names}=commandNames(p);
      add('command','',pid,base.join(' '),names,[p.label,localized(p,"zh")]);
      const byInput=new Map(fields.map(({i})=>{
        const {names,variants}=titleAndNames(i);
        return [i.id,[...names,...variants].filter(n=>/^--?[a-z0-9]/i.test(n))];
      }));
      for(const {s,slug:use} of uses){
        const suffix='#usage-'+use;
        const label=s.label||s.key;
        const hints=taskHints(p,s),flags=(s.inputs||[]).flatMap(ref=>byInput.get(ref.input)||[]);
        const synonyms=facets.filter(f=>hints.actions.includes(f[0])).map(f=>f[1]);
        add('usage',suffix,s.key,label,[s.key,...base.slice(1),...synonyms],[s.doc,localized(s,'zh','doc'),...hints.terms],s.context?.stdin==='unused'?4:0,localized(s,'zh')||label,project(p,s,hints,live[idx]),flags);
        tagged.set(indexedPath(versions[idx],path+suffix),hints);
      }
      for(const {i,slug:field} of fields){
        const {title,names,variants}=titleAndNames(i);
        add('parameter','#parameter-'+field,i.id,title,names,[...variants,...base.slice(1),localized(i,'zh')]);
      }
    }
  }
  const defaults=[],by_kind={app:0,command:0,usage:0,parameter:0};
  for(const [id,r] of records.entries()){
    by_kind[r[0]]+=r[6].length;
    if(r[6].some(idx=>versions[idx][3]))defaults.push([id,1]);
    for(const v of new Set(r[6].map(idx=>versions[idx][1].toLowerCase()))){
      const term='@'+v;
      get(extra[bucket(term)],term).push([id,1]);
    }
  }
  // The first N records are the version overviews, in Index order. Describe
  // contiguous runs of the remaining records by one representative edition
  // each, not by N copies of an App name or a cross-product of prefix postings.
  // Never infer edition membership from this table: that remains r[6].
  const owners=[];
  for(let id=versions.length;id<records.length;id++){
    const v=records[id][6][0];
    if(owners.length&&versions[owners.at(-1)[1]][0]===versions[v][0])owners.at(-1)[0]++;
    else owners.push([1,v]);
  }
  const tasks=new Map();
  for(const [id,signalsForRecord] of signals.entries())for(const [key,...facts] of signalsForRecord)
    get(tasks,key).push([id,records[id][6],...facts]);
  // Record the exact bytes for each dense-ID shard; a stale shard cannot
  // be interpreted using another build's ID table during a Pages rollout.
  const integrity=Object.create(null);
  const emitShard=(name,value)=>emit((path,text)=>{
    integrity[name]='sha256-'+createHash('sha256').update(text).digest('base64');
    write(path,text);
  },name,value);
  let bytes=0;
  for(const [key,hits] of tasks)bytes+=emitShard('t'+key,hits);
  for(let start=0;start<records.length;start+=size)bytes+=emitShard('r'+start/size,records.slice(start,start+size));
  assert.equal(by_kind.app,live.length);
  assert.equal(by_kind.usage,live.reduce((n,v)=>n+(v.usages??0),0),'Missing usage search projections');
  for(const [shard,additions] of extra.entries()){
    const name='p'+shard,index=Object.create(null);
    for(const [key,pairs]of additions)index[key]=pack(pairs);
    bytes+=emitShard(name,index);
  }
  const {count:topics,data,usageCounts}=taskLists({seed,save,versions,records,tagged,editions,compare,facets,indexedPath,apps});
  bytes+=emitShard('lex',data);
  bytes+=emit(write,'meta',{v:versions,b:size,default:pack(defaults),owners,intents:[...tasks.keys()].sort(),integrity});
  return {usageCounts,leads:taskLeads(tasks,versions,records),schema:'atlas-search/1',index_records:Object.values(by_kind).reduce((a,b)=>a+b,0),
    by_kind,unique_projections:records.length,posting_shards:extra.length,topics,lazy_search_bytes:bytes};
}
