// The live Index is the edition authority. These named cases are assertions about
// the fixed release rehearsal, never special cases in the generator.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {start,origin,receipt,served,prepare,read as bytes} from './browser-kit.mjs';
import {disable,appIndex,verifyPage,filterScriptBlocks} from './no-script.mjs';
prepare();
const stamp='release-'+Date.now()+'-'+process.pid,report={receipt:receipt(),origin,metrics:[],passed:false,pages:[],checks:[],screens:[]};
const rows=JSON.parse(bytes('versions.json')).versions,q=JSON.stringify;
const get=s=>'document.querySelector('+q(s)+')';
const row=(a,edition)=>rows.find(v=>v.app===a&&(edition?v.version===edition:v.default));
const route=(lang,app,edition)=>'/'+lang+'/'+row(app,edition).url;
async function exercise(browser,lang,width,theme){
  const {call,go,js,wait,size,cap}=await browser.tab();
  await size(width,855);
  await call('Page.addScriptToEvaluateOnNewDocument',{source:'localStorage.setItem("taffish-site-appearance",'+q(theme)+')'});
  const click=async s=>{await wait('!!'+get(s));await js(get(s)+'.click()')};
  async function fill(s,v){
    await js('(()=>{const n='+get(s)+';n.value='+q(v)+';n.dispatchEvent(new Event("input",{bubbles:true}))})()');
  }
  const ready=async (path,s)=>{
    report.current={lang,width,path,s};
    await go(path);
    await wait('location.pathname+location.search==='+q(path.split('#')[0])+' && document.readyState==="complete" && !!'+get(s));
    await js('document.fonts.ready.then(()=>true)');
    assert.equal(await js('document.documentElement.dataset.palette'),theme);
    assert.equal(await js('document.documentElement.lang.split("-")[0]'),lang);
    await fit(path);
  };
  const fit=async p=>{
    const bad=await js('document.documentElement.scrollWidth-innerWidth');
    assert(bad<=1,p+' overflows by '+bad);
    report.checks.push([lang,width,p]);
  };
  async function photo(name){
    const key=[stamp,lang,width,name].join('-');
    await cap(key);report.screens.push(key+'.png');
  }
  const loadCount=()=>js('performance.getEntriesByType("resource").filter(r=>r.name.includes("interface.cwl")).length');
  const perf=async mark=>report.metrics.push(await js('(()=>{const files=performance.getEntriesByType("resource");return {mark:'+q(lang+':'+mark)+',elapsed_ms:Math.round(performance.now()),requests:files.length+1,body_bytes:files.concat(performance.getEntriesByType("navigation")).reduce((s,r)=>s+r.encodedBodySize,0),cwl_bytes:files.filter(r=>r.name.includes("interface.cwl")).reduce((s,r)=>s+r.encodedBodySize,0)}})()'));
  await ready('/'+lang+'/','#lookup-input');
  await perf('home');
  await photo('home');
  await fill('#lookup-input','seqkit');
  await wait('!!document.querySelector("#lookup-results a[data-app=seqkit]")');
  assert.equal(await js(get('#lookup-results a[data-kind]')+'.dataset.kind'),'app');
  assert.equal(await loadCount(),0);
  await ready(route(lang,'seqkit'),'#ar-missing');
  assert.equal(await js('document.querySelectorAll("button[data-tab]:disabled").length'),3);
  assert.equal(await loadCount(),0);
  await ready(route(lang,'bam-qc-flow'),'#install-chain');
  assert.equal(await loadCount(),0);
  const chain=JSON.parse(bytes('catalog/bam-qc-flow.json')).find(v=>v.default).installChain;
  await click('#install details:has(#install-chain) summary');
  await click('.ref-install:has(#install-chain) button');
  assert.equal(await js('window.__copy'),chain.join('\n'));
  assert(chain.length>1);
  await fit('expanded dependencies');
  await photo('flow');
  const other=row('bam-qc-flow','0.1.0-r1');
  await js("window.__foot=document.querySelector('footer.hub-foot');true");
  const previous=route(lang,other.app,other.version);
  await js('(()=>{window.__keep=1;const n=document.querySelector("[data-version-picker]");n.value='+q(previous)+';n.dispatchEvent(new Event("change",{bubbles:true}))})()');
  await wait('location.pathname+location.search==='+q(previous)+' && !!document.querySelector("#ar-missing")');
  assert.equal(await js('window.__keep'),1);
  assert(await js("window.__foot===document.querySelector('footer.hub-foot') && window.__foot.querySelector('a[href=\"mailto:support@taffish.com\"]')!==null"));
  assert.equal(await js('document.querySelectorAll("a[data-example-report]").length'),0);
  await go('/?pkg=bam-qc-flow&ver=0.2.0-r1&lang='+lang);
  await wait('location.pathname+location.search==='+q(route(lang,'bam-qc-flow'))+' && !!document.querySelector("#install-chain")');
  await go('/?pkg=bam-qc-flow&ver=0.0.0-r99&lang='+lang);
  await wait('!!document.querySelector("[data-browse] p[role=status].p-caption")');
  await fit('shared version link');
  await ready(route(lang,'scanpy'),'#app-highlights');
  assert.equal(await loadCount(),0);
  await click('[data-tab="1"]');
  await wait('!!document.querySelector("#ref-results") && new URL(location.href).searchParams.get("view")==="help"');
  assert.equal(await loadCount(),1);
  await fit('bundled guide');
  await ready(route(lang,'agat')+'&view=commands','#ref-results');
  assert.equal(await loadCount(),1);
  await perf('largest guide');
  await photo('catalog');
  const tool='bamtools';
  const panel=route(lang,tool)+'&command=sort&build=byPosition#try';
  await ready(panel,'#shell-command');
  await click('[data-op=adopt]');
  await wait('!!document.querySelector("[data-value=bam]")');
  assert(await js(get('#copy-shell')+'.disabled'));
  await fill('[data-value=bam]','demo.bam');
  await wait('!document.querySelector("#copy-shell").disabled');
  const text=()=>js(get('#shell-command')+'.value');
  const prefix='taf-'+tool+'-v'+row(tool).version+' ';
  assert((await text()).startsWith(prefix));
  assert.equal(await js('document.querySelectorAll("[data-quote=bam]").length'),5);
  for(const mode of ['raw','outer-double','outer-single','inner-double','inner-single']){
    await click('[data-quote=bam][value="'+mode+'"]');
    assert.equal(await js('document.querySelectorAll("[data-quote=bam]:checked").length'),1);
    assert((await text()).includes('demo.bam'));
  }
  await click('[data-mode-choice=expert]');
  await wait('document.querySelector("[data-mode-choice=expert]").ariaPressed==="true"');
  await click('[data-mode-choice=standard]');
  await fit('quotation switches');
  const value=await text();
  await click('#copy-shell');assert.equal(await js('window.__copy'),value);
  const edited=prefix+'--help';
  await fill('#shell-command',edited);
  await click('#copy-shell');assert.equal(await js('window.__copy'),edited);
  await click('#restore-shell');assert.equal(await text(),value);
  await js('document.querySelector("#hf-scenario").scrollIntoView({block:"center",behavior:"instant"})');
  await photo('builder');
  assert(!await js('location.href.includes("demo.bam")'));
}

async function staticReading(browser){
  const {reader,find,size,call}=await disable(browser);
  await size(375,845);
  for(const name of ['bamtools','scanpy','seqkit']){
    const pages=[],view=reader(pages),read=view.read;
    const app=await appIndex(read,name),base=view.current;
    const item=app.versions.find(x=>x.version===row(name).version);
    const record=JSON.parse(await read(item.worksheet,base));
    assert.equal(record.reference.source_commit,item.source_commit);
    if(item.lookup){
      const lookup=JSON.parse(await read(item.lookup,base)),here=view.current;
      const entry=lookup.entries.find(e=>name==='bamtools'?e.id==='#sort':e.parameters.length);
      verifyPage(await read(entry.guide,here),item);
      const param=entry.parameters[0];
      if(param)verifyPage(await read(param.guide,here),item);
    }else{
      assert.equal(item.status,'missing');
      assert.match(await read(item.guide,base),/No interface/);
    }
    const nodeId=await find(new URL(item.landing.zh,base),'body');
    const html=(await call('DOM.getOuterHTML',{nodeId})).outerHTML;
    assert(html.includes('taf install '+name+' '+item.version));
    report.pages.push({name,pages});
  }
}
try{
  assert.equal(await served(),report.receipt);
  const browser=await start(report);
  try{
    await exercise(browser,'zh',375,'dark');
    await exercise(browser,'en',1360,'light');
    await staticReading(browser);
    filterScriptBlocks(report);
    assert.equal(await served(),report.receipt);
    delete report.current;report.passed=true;
  }finally{await browser.stop()}
}catch(e){report.failure=e.stack;console.log(report.current,report.errors?.slice(0,2));throw e}
finally{
  writeFileSync('evidence/'+stamp+'.json',JSON.stringify(report,null,2)+'\n',{flag:'wx'});
  console.log(stamp,report.passed);
}
