// Run against one served, isolated snapshot. The expected membership comes
// from versions.json, not from the search index or the pages under test.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {start,origin,receipt,read,served,prepare} from './browser-kit.mjs';

prepare();
const stamp='search-ranking-'+Date.now()+'-'+process.pid;
const report={receipt:receipt(),origin,passed:false,runs:[]};
const versions=JSON.parse(read('versions.json')).versions;
const apps=[...new Set(versions.map(v=>v.app))].sort();
const guides=[...new Set(versions.filter(v=>v.usages>0).map(v=>v.app))].sort();
const defaults=new Map(versions.filter(v=>v.default).map(v=>[v.app,v.version]));
const old='taf-seqkit-v2.13.0-r2', latest='seqkit 2.14.0-r1';
const quotes=JSON.stringify;
const get=s=>'document.querySelector('+quotes(s)+')';

function checkRank(expected,actual){
  assert.equal(actual.length,expected.length);
  const misses=expected.flatMap((app,i)=>app===actual[i]?[]:[{app,first:actual[i]}]);
  assert.deepEqual(misses,[],'Wrong first hit: '+JSON.stringify(misses.slice(0,10)));
}

async function visit(browser,lang,width,palette){
  const run={lang,width,palette,browse:[],home:[],dictionary:[],examples:[]};
  report.runs.push(run);
  const {go,wait,js,size,call,cap}=await browser.tab({clipboard:false});
  const evalIn=(fn,...args)=>js('('+fn.toString()+')(...'+quotes(args)+')');
  const prefix='/'+lang+'/';
  await size(width,850);
  await call('Page.addScriptToEvaluateOnNewDocument',{source:'localStorage.setItem("taffish-site-appearance",'+quotes(palette)+')'});
  async function open(path,ready){
    await go(prefix+path);
    await wait('document.readyState==="complete" && location.pathname==='+quotes(prefix+path.split('?')[0])+
      ' && !!'+get(ready));
  }
  async function fit(label){
    assert.equal(await js('document.documentElement.dataset.palette'),palette);
    assert(await js('document.documentElement.scrollWidth<=innerWidth+1'),label+' overflow at '+width);
  }
  const fill=(selector,value,submit=false)=>evalIn((selector,value,submit)=>{
    const field=document.querySelector(selector);
    field.value=value;
    field.dispatchEvent(new Event('input',{bubbles:true}));
    if(field.tagName==='SELECT')field.dispatchEvent(new Event('change',{bubbles:true}));
    if(submit)field.form.requestSubmit();
  },selector,value,submit);
  const click=s=>js(get(s)+'.click()');
  const inspect=s=>evalIn(s=>Array.from(document.querySelectorAll(s),a=>({
    ...Object.fromEntries(new URL(a.href).searchParams),kind:a.dataset.kind,
    text:a.textContent.trim(),path:a.pathname
  })),s);

  // First exercise visible controls and URL round-trips before the bulk
  // input-event sweep, which can hit Chrome's history update rate limit.
  const browse='[data-filters]:not([hidden])',q=browse+' [name=q]',sort=browse+' [name=sort]';
  const cards='[data-app-list] article[data-app]:not([hidden])';
  const first=cards+' a[data-app-link]';
  const results=()=>inspect(first);
  await open('browse/?q=samtools',browse);
  for(const [term,app,version] of [
    ['samtools','samtools'],['seqkit','seqkit'],['SeqKit','seqkit'],['seqki','seqkit'],['samt','samtools'],
    [latest,'seqkit','2.14.0-r1'],[old,'seqkit','2.13.0-r2']
  ]){
    if(term!=='samtools')await fill(q,term);
    const rows=await results(),hit=rows[0];
    run.examples.push({section:'browse',term,hit,count:rows.length});
    assert.equal(hit?.app,app,term);
    assert.equal(hit.path,prefix+'app.html');
    assert.equal(hit.version,version||defaults.get(app),term);
    assert.equal(await js('new URL(location.href).searchParams.get("q")'),term);
    if(version)assert.equal(rows.length,1,term);
    if(term==='samtools'){
      assert(rows.length>1,'Related Apps should remain discoverable');
      assert(await js('Array.from(document.querySelectorAll('+quotes(cards+' .rank-hint')+')).some(x=>x.checkVisibility()&&x.innerText.trim())'));
      await cap(stamp+'-'+lang+'-directory');
    }
    await fit(term);
  }
  await fill(q,'taf-seqkit-v2.13.0-r9999');
  assert.deepEqual(await results(),[],'Never substitute a version');
  await fill(q,'seqkit');
  await fill(sort,'name');
  const ordered=(await results()).map(x=>x.app);
  assert.deepEqual(ordered,ordered.toSorted());
  assert.equal(ordered[0],'ngs-qc-flow','Explicit alphabetical sorting still overrides rank');
  assert.equal(await js('new URL(location.href).searchParams.get("sort")'),'name');
  await fill(sort,'recent');
  assert.equal(await js('new URL(location.href).searchParams.get("sort")'),'recent');
  const dates=await evalIn(s=>Array.from(document.querySelectorAll(s),x=>x.dataset.date),cards);
  assert.deepEqual(dates,dates.toSorted().reverse());
  const filtered=(await results()).map(x=>x.app).filter(name=>versions.some(v=>v.app===name&&v.kind==='flow'));
  assert(filtered.includes('ngs-qc-flow')&&!filtered.includes('seqkit'));
  await fill(browse+' [name=kind]','flow');
  assert.deepEqual((await results()).map(x=>x.app),filtered);
  await click(browse+' [data-reset]');
  await wait(get(q)+'.value==="" && location.search===""');
  assert.equal(await js(get(sort)+'.value'),'relevance');
  assert.deepEqual((await results()).map(x=>x.app),apps.slice(0,25));
  await click('[data-pager] [data-next]');
  assert.deepEqual((await results()).map(x=>x.app),apps.slice(25,50));
  assert.equal(await js('new URL(location.href).searchParams.get("page")'),'2');
  for(let i=0;i<apps.length;i+=24)run.browse.push(...await evalIn((names,q,first)=>{
    const input=document.querySelector(q);
    return names.map(app=>{
      input.value=app;
      input.dispatchEvent(new Event('input',{bubbles:true}));
      const hit=document.querySelector(first);
      return hit&&new URL(hit.href).searchParams.get('app');
    });
  },apps.slice(i,i+24),q,first));
  checkRank(apps,run.browse);

  await open('','[data-atlas-search] form:not([hidden])');
  const top='#lookup-results li > a[data-kind]';
  for(const [term,kind,app,version] of [
    ['samtools','app','samtools'],['seqkit','app','seqkit'],['seqki','app','seqkit'],['samt','app','samtools'],
    [latest,'app','seqkit','2.14.0-r1'],[old,'app','seqkit','2.13.0-r2'],
    ['seqkit stats','app','seqkit'],['--threads','parameter'],
    [lang==='zh'?'统计 FASTQ':'FASTQ statistics','usage']
  ]){
    await fill('#lookup-input',term,true);
    await wait('!!'+get(top));
    const rows=await inspect(top),hit=rows[0];
    run.examples.push({section:'home',term,hit});
    assert.equal(hit.kind,kind,term);
    if(app)assert.equal(hit.app,app,term);
    if(version)assert(rows.every(row=>row.app===app&&row.version===version),term);
    if(kind==='command')assert.equal(hit.command,'stats');
    if(kind==='usage')assert(rows.some(row=>row.app==='megahit'&&row.command==='stats'&&row.usage==='count'),term);
    await fit(term);
  }
  // Use the browser's real shard loader; bound concurrency and the duration
  // of each CDP request. Fetch just the top record of each exact query.
  for(let i=0;i<apps.length;i+=12)run.home.push(...await evalIn(async names=>Promise.all(names.map(async app=>{
    const {ids,meta}=await hubLookup.query(app),id=ids[0];
    if(id==null)return null;
    const r=(await hubLookup.load('r'+Math.floor(id/meta.b)))[id%meta.b];
    return r?.[0]==='app'?meta.v[r[6][0]][0]:null;
  })),apps.slice(i,i+12)));
  checkRank(apps,run.home);

  await open('tasks/','[data-lexicon][data-ready]');
  const matches='[data-matches][aria-busy="false"]';
  const uses=matches+' .lookup-list li>a[href*="usage="]';
  for(const term of ['bamtools','scanpy','megahit 1.2.10-r1']){
    await fill('[data-lexicon] [name=q]',term,true);
    await wait('new URL(location.href).searchParams.get("q")==='+quotes(term)+' && !!'+get(uses));
    const rows=await inspect(uses);
    run.examples.push({section:'dictionary',term,hit:rows[0]});
    assert.equal(rows[0].app,term.split(' ')[0],term);
    if(term.includes(' '))assert(rows.every(row=>row.app==='megahit'&&row.version==='1.2.10-r1'));
    await fit(term);
  }
  for(let i=0;i<guides.length;i+=12)run.dictionary.push(...await evalIn(async names=>{
    const data=await hubLookup.load('lex'),answers=[];
    for(const name of names){
      const {ids,selected,meta}=await hubLookup.query(name);
      const {use}=HubLex.select(data,meta.v,{},ids,selected);
      answers.push(use.length?meta.v[use[0][0][1]][0]:null);
    }
    return answers;
  },guides.slice(i,i+12)));
  checkRank(guides,run.dictionary);
  assert.equal(await js('performance.getEntriesByType("resource").some(r=>r.name.includes("interface.cwl"))'),false);
}

try{
  assert.throws(()=>checkRank(['seqkit'],['ngs-qc-flow']),/Wrong first hit/);
  assert.equal(await served(),report.receipt);
  assert(apps.length>0);
  assert(guides.length>0);
  report.expected={apps,guides};
  const browser=await start(report);
  try{
    await visit(browser,'zh',375,'dark');
    await visit(browser,'en',1280,'light');
    assert.deepEqual(report.errors,[]);
    assert.equal(await served(),report.receipt);
    assert.equal(receipt(),report.receipt);
    report.passed=true;
  }finally{await browser.stop()}
}catch(e){report.failure=e.stack;throw e}
finally{
  writeFileSync('evidence/'+stamp+'.json',JSON.stringify(report,null,2)+'\n',{flag:'wx'});
  console.log(stamp,report.passed,apps.length,guides.length);
}
