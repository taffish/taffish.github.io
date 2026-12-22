// Run the same input events and collect the actual visible results on either
// snapshot. Relevance is assessed later, separately from browser correctness.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {start,origin,receipt,served,prepare,sha} from './browser-kit.mjs';

prepare();
const input=readFileSync('queries.json'),queries=JSON.parse(input);
assert.equal(queries.length,65);
assert(queries.every(q=>typeof q==='string'&&q.trim()));
const filename='evidence/intent-compare-'+Date.now()+'-'+process.pid+'.json';
const report={receipt:receipt(),origin,querySha256:sha(input),queries,runs:[],passed:false};
const sections={
  home:['[data-atlas-search] form:not([hidden])','#lookup-input','#lookup-results li > a[data-kind]','.lookup-status'],
  tasks:['[data-lexicon][data-ready]','[data-lexicon] [name=q]','[data-matches] .lookup-list li > a','[data-lexicon] [data-summary]'],
  browse:['[data-filters]:not([hidden])','[data-filters] [name=q]','[data-app-list] article[data-app]:not([hidden]) a[data-app-link]','[data-browse-status]'],
  flows:['[data-flow-browser][data-ready]','[data-flow-filters] [name=q]','[data-flow-browser] .fd-row:not([hidden]) a[data-app-link]','[data-flow-browser] [data-result]']
};

async function collect(section,[,inputSelector,rows,status],queries){
  const $=s=>document.querySelector(s);
  const visible=s=>[...document.querySelectorAll(s)].filter(a=>a.checkVisibility({visibilityProperty:true}));
  const text=el=>el?.innerText?.replace(/\s+/gu,' ').trim()||'';
  const link=a=>({title:text(a),url:a.pathname+a.search+a.hash});
  const hit=a=>{
    const p=new URL(a.href).searchParams,card=a.closest('.fd-row,article[data-app],li');
    const hint=card?.querySelector('.rank-hint');
    const reason=hint?.checkVisibility()?text(hint):'';
    return {...link(a),app:p.get('app')||a.dataset.app,version:p.get('version')||a.dataset.version,
      command:p.get('command')||undefined,usage:p.get('usage')||undefined,parameter:p.get('parameter')||undefined,
      kind:a.dataset.kind||(a.closest('.lx-related')||['browse','flows'].includes(section)?'app':p.has('usage')?'usage':p.has('parameter')?'parameter':'command'),
      reason,source:reason?hint.dataset.source:undefined,related:reason&&hint.querySelector('a')?link(hint.querySelector('a')):undefined};
  };
  const el=$(inputSelector),out=[];
  for(const q of queries){
    el.value=q;
    el.dispatchEvent(new Event('input',{bubbles:true}));
    if(section==='home'||section==='tasks')el.form.requestSubmit();
    // Home resets its status synchronously; dictionary awaits facets before
    // replacing the URL. Older directory filters finish in the input handler.
    const ready=()=>{
      if(section==='home')return $(status)?.textContent&&!/正在查找|Searching/.test($(status).textContent);
      if(section==='tasks')return $('[data-matches]')?.getAttribute('aria-busy')==='false'&&new URL(location.href).searchParams.get('q')===q.trim();
      return el.form.getAttribute('aria-busy')!=='true';
    };
    const end=performance.now()+8000;
    while(!ready()&&performance.now()<end)await new Promise(resolve=>setTimeout(resolve,10));
    const msg=[text($(status)),text($('[data-matches] .lx-tabs'))].filter(Boolean).join(' · ');
    if(!ready()||/无法读取|could not be loaded/i.test(msg)||visible('[data-matches] [data-retry]').length)
      throw Error(section+' '+q+' '+msg);
    const records=visible(rows);
    const leads=visible('[data-matches] .lx-related a');
    out.push({q,n:records.length,visible:records.slice(0,3).map(hit),leads:leads.map(hit),topics:visible('[data-research-hits] a').map(link),
      msg,overflow:document.documentElement.scrollWidth>innerWidth+1});
  }
  return out;
}

async function visit(browser,lang,width,theme){
  const run={lang,width,theme};
  report.runs.push(run);
  const {call,go,size,js,wait}=await browser.tab({clipboard:false});
  await size(width,850);
  await call('Page.addScriptToEvaluateOnNewDocument',{source:'localStorage.setItem("taffish-site-appearance",'+JSON.stringify(theme)+')'});
  for(const [section,selectors] of Object.entries(sections)){
    const path='/'+lang+'/'+(section==='home'?'':section+'/');
    await go(path);
    await wait('document.readyState==="complete" && location.pathname==='+JSON.stringify(path)+' && !!document.querySelector('+JSON.stringify(selectors[0])+')');
    await js('document.fonts.ready.then(()=>true)');
    assert.equal(await js('document.documentElement.dataset.palette'),theme);
    assert.equal(await js('document.documentElement.lang.split("-")[0]'),lang);
    assert.equal(await js('innerWidth'),width);
    const records=run[section]=[];
    for(let i=0;i<queries.length;i+=8){
      const args=JSON.stringify([section,selectors,queries.slice(i,i+8)]);
      records.push(...await js('('+collect.toString()+')(...'+args+')'));
    }
    assert.deepEqual(records.map(r=>r.q),queries);
    assert(!await js('performance.getEntriesByType("resource").some(r=>r.name.includes("interface.cwl"))'));
    console.log(lang,section,records.filter(r=>r.n>0).length,'/',queries.length);
  }
}

try{
  assert.equal(await served(),report.receipt);
  const browser=await start(report);
  try{
    await visit(browser,'zh',375,'dark');
    await visit(browser,'en',1280,'light');
    assert.equal(await served(),report.receipt);
    assert.equal(receipt(),report.receipt);
    assert.deepEqual(report.errors,[]);
    const overflows=report.runs.flatMap(run=>Object.keys(sections).flatMap(section=>
      run[section].filter(r=>r.overflow).map(r=>[run.lang,section,r.q])));
    assert.deepEqual(overflows,[],'Viewport overflow: '+JSON.stringify(overflows));
    report.passed=true;
  }finally{await browser.stop()}
}catch(e){report.failure=e.stack;throw e}
finally{
  writeFileSync(filename,JSON.stringify(report)+'\n',{flag:'wx'});
  console.log(filename,report.passed);
}
