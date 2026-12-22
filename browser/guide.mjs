// End-to-end checks on the published-input rehearsal, not generator overrides.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {prepare,receipt,served,read,start} from './browser-kit.mjs';
prepare();
const stamp='guide-'+Date.now()+'-'+process.pid;
const report={receipt:receipt(),passed:false,screens:[],views:[],searches:[],walks:[]};
const versions=JSON.parse(read('versions.json')).versions;
const app=(name,version)=>versions.find(x=>x.app===name&&(version?x.version===version:x.default));
const q=JSON.stringify,el=s=>'document.querySelector('+q(s)+')';
const visible='.ug-row:not([hidden])';
async function check(b,lang,width,theme){
  const {go,call,js,wait,cap,size}=await b.tab();
  await size(width,width>=900?920:855);
  await call('Page.addScriptToEvaluateOnNewDocument',{source:'localStorage.setItem("taffish-site-appearance",'+q(theme)+')'});
  const fit=async()=>assert.ok(await js('document.documentElement.scrollWidth<=innerWidth+1'),'horizontal overflow');
  async function photo(name){
    const path=[stamp,lang,width,name].join('-');
    await cap(path);
    report.screens.push(path+'.png');
  }
  const click=async selector=>{await wait('!!'+el(selector));await js(el(selector)+'.click()')};
  const set=async(selector,value,evt='change')=>js('(()=>{const n='+el(selector)+';n.value='+q(value)+
    ';n.dispatchEvent(new Event('+q(evt)+',{bubbles:true}));return n.value})()');
  const ids=()=>js('Array.from(document.querySelectorAll('+q(visible)+'),x=>x.dataset.useId)');
  const state=()=>js(el('[data-guide]')+'.guideState()');
  async function ready(name,view='help',version){
    const row=app(name,version),path='/'+lang+'/'+row.url+'&view='+view;
    report.current={name,version:row.version,path,width};
    await go(path);
    await wait('location.pathname+location.search==='+q(path)+' && document.documentElement?.dataset.liveReady==="1" && typeof document.querySelector("[data-guide]")?.guideState==="function"');
    await wait('document.readyState==="complete" && !document.activeViewTransition');
    await js('document.fonts.ready.then(()=>true)');
    assert.equal(await js('document.documentElement.dataset.palette'),theme);
    assert.equal(await js('document.querySelectorAll(".ug-row").length'),row.usages);
    const viewInfo=await js('({h:document.documentElement.scrollHeight,w:innerWidth,at:Math.round(performance.now()),n:document.querySelectorAll(".ug-row:not([hidden])").length})');
    assert(viewInfo.n<=10&&viewInfo.n>0);
    report.views.push({name,view,version:row.version,lang,theme,uses:row.usages,...viewInfo});
    await fit();
    return row;
  }
  async function query(raw,n){
    await set('#ref-query',raw,'input');
    const seen=await ids();
    assert.equal((await state()).category,'all');
    assert.equal((await state()).command,'');
    const total=Number(await js(el('[data-group=all] small')+'.textContent'));
    if(n!=null)assert.equal(total,n,raw+' '+seen);
    assert.equal(seen.length,Math.min(12,total));
    assert.equal(await js(el('[data-guide-empty]')+'.hidden'),!!total);
    report.searches.push([lang,width,report.current.name,raw,total,seen[0]]);
    await fit();
    return seen;
  }
  async function switchTab(i,mode){
    await click('[data-tab="'+i+'"]');
    await wait('!!document.querySelector("[data-reference='+mode+']") && document.querySelector("[data-reference]").dataset.refReady==="true"');
    await fit();
  }
  await go('/'+lang+'/');
  await wait('!!document.querySelector("#lookup-input") && !!window.hubLookup');
  const combined='bamtools 按坐标排序 -mem';
  await set('#lookup-input',combined,'input');
  await wait('!!document.querySelector("#lookup-results a[data-app=bamtools][data-kind=usage]")');
  assert.equal(await js('new URL(document.querySelector("#lookup-results a[data-app=bamtools]").href).searchParams.get("usage")'),'byPosition');
  assert.equal(await js('window.hubLookup.query("按坐标排序 -byname").then(r=>r.ids.length)'),0);
  const fixture=await ready('agat');
  const start=await ids();
  assert.equal(start.length,8);
  assert.equal(new Set(start.map(x=>x.split('/')[0])).size,8);
  const overview=JSON.parse(read('catalog/agat.json')).find(x=>x.version===fixture.version);
  assert.deepEqual(start.slice(0,4),overview.highlights.map(h=>h.command+'/'+h.usage));
  await photo('start');
  await click('[data-show-all]');
  assert.equal((await ids()).length,12);
  await click('[data-page=next]');
  assert.equal((await state()).page,2);
  const second=await ids();
  assert(second.every(x=>!start.slice(0,1).includes(x)));
  await switchTab(3,'builder');
  assert.deepEqual(await ids(),second);
  assert.equal((await state()).page,2);
  await photo('second');
  const other=lang==='zh'?'en':'zh';
  await click('[data-locale='+other+']');
  await wait('document.documentElement.lang.startsWith("'+other+'") && document.querySelector("[data-guide]")?.guideState?.().page===2');
  assert.deepEqual(await ids(),second);
  await click('[data-locale='+lang+']');
  await wait('document.documentElement.lang.startsWith("'+lang+'") && document.querySelector("[data-guide]")?.guideState?.().page===2');
  assert.deepEqual(await ids(),second);
  // Walk all 36 pages through native events. Check the first and last controls
  // and every distinct guide / builder target on the actual browser page.
  const walked=await js('('+function(){
    const el=s=>document.querySelector(s),pager=el('[data-page-picker]'),seen=[];
    for(let i=1;i<=pager.length;i++){
      pager.value=String(i);pager.dispatchEvent(new Event('change',{bubbles:true}));
      if(el('[data-page=next]').disabled!==(i===pager.length)||el('[data-page=prev]').disabled!==(i===1))throw Error('wrong pager');
      for(const li of document.querySelectorAll('.ug-row:not([hidden])')){
        const a=new URL(li.querySelector('.ug-primary').href),b=new URL(li.querySelector('.ug-action').href);
        if(a.searchParams.get('build')!==b.searchParams.get('usage')||a.searchParams.get('command')!==b.searchParams.get('command'))throw Error('pair mismatch');
        seen.push(li.dataset.useId);
      }
    }
    return {pages:pager.length,count:seen.length,unique:new Set(seen).size};
  }.toString()+')()');
  assert.equal(walked.count,fixture.usages);assert.equal(walked.unique,fixture.usages);
  report.walks.push({lang,width,...walked});
  await set('[data-category-picker]','reference');
  assert.equal(await js('Array.from(document.querySelectorAll(".ug-row:not([hidden])")).every(n=>n.dataset.category==="reference")'),true);
  const command=start[0].split('/')[0];
  await set('[data-command-picker]',command);
  assert((await ids()).every(x=>x.split('/')[0]===command));
  assert((await query('转换')).length>1);
  const searched=await ids();
  await switchTab(1,'tasks');
  assert.deepEqual(await ids(),searched);
  await query('qNoMatchABC9248',0);
  await click('[data-reset]');
  assert.deepEqual(await ids(),start);
  await fit();

  await ready('bcftools');
  await query('VCF 排序',1);
  const sorted=await ids();
  assert(sorted[0].startsWith('sort/'));
  await query('BAM 排序',0);
  await query('VCF 排序',1);
  await click('[data-ref-clear]');
  assert.equal((await state()).category,'start');
  await ready('bam-qc-flow','builder');
  assert.equal((await state()).category,'all');
  assert.equal((await ids()).length,7);
  await photo('small');
  await query('质控',4);
  await ready('bamtools');
  await switchTab(2,'commands');
  await set('#ref-query','按坐标排序','input');
  const fields=()=>js('Array.from(document.querySelectorAll(".rd-command:not([hidden]) [data-ref-row]:not([hidden])"),n=>n.dataset.short).join(" ")');
  assert.match(await fields(),/-mem/);
  assert.doesNotMatch(await fields(),/-byname/);
  await set('#ref-query','按名称排序','input');
  assert.match(await fields(),/-byname/);
  await switchTab(1,'tasks');
  await query('按坐标排序 -byname',0);
  assert.deepEqual(await query('按坐标排序 -mem',1),['sort/byPosition']);
  assert.equal(await js('document.querySelectorAll("[data-command-picker] option:not([disabled])").length'),2);
  await query('BAM 排序',3);
  assert.deepEqual(await query('按坐标排序',1),['sort/byPosition']);
  const found=await query('按名称排序',1);
  assert(!found.includes('sort/byPosition'));
  await query('--definitely-missing',0);
  await query('按坐标排序',1);
  await switchTab(3,'builder');
  assert.deepEqual(await ids(),['sort/byPosition']);
  await photo('builder');
  assert(!await js('location.href.includes(encodeURIComponent("按坐标排序"))'));
  await js('history.back()');
  await wait('!!document.querySelector("[data-reference=tasks]") && document.querySelector("#ref-query")?.value==="按坐标排序"');
  assert.deepEqual(await ids(),['sort/byPosition']);
  await js('history.forward()');
  await wait('!!document.querySelector("[data-reference=builder]") && document.querySelector("#ref-query")?.value==="按坐标排序"');
  await click(visible+' .ug-primary');
  await wait('new URL(location.href).searchParams.get("build")==="byPosition" && !!document.querySelector("#shell-command")');
  await click('[data-op=adopt]');
  await wait('!!document.querySelector("[data-value=bam]")');
  await set('[data-value=bam]','demo.bam','input');
  await wait('!document.querySelector("#copy-shell").disabled');
  await click('#copy-shell');
  await wait('!!window.__copy');
  assert.match(await js('window.__copy'),/taf-bamtools-v[^ ]+ .*sort.*demo\.bam/);
  await fit();
}
try{
  assert.equal(await served(),report.receipt);
  const b=await start(report);
  try{
    await check(b,'zh',1360,'light');
    await check(b,'en',375,'dark');
    assert.deepEqual(report.errors,[]);
    assert.equal(await served(),report.receipt);
    delete report.current;
    report.passed=true;
  }finally{await b.stop()}
}catch(error){report.failure=error.stack;console.log(report.current,report.errors?.slice(0,2));throw error}
finally{
  writeFileSync('evidence/'+stamp+'.json',JSON.stringify(report,null,2)+'\n',{flag:'wx'});
  console.log(stamp,report.passed);
}
