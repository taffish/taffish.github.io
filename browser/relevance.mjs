// Targeted controls and visible labels supplement the fixed 65-query corpus.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {start,prepare,served,receipt,read} from './browser-kit.mjs';
prepare();
const run={receipt:receipt(),screens:[],observed:[],passed:false},stamp='relevance-'+Date.now();
async function visit(browser,lang,width,theme){
  const {go,size,call,js,wait,cap}=await browser.tab({clipboard:false});
  await size(width,870);
  const find=s=>'document.querySelector('+JSON.stringify(s)+')';
  const text=key=>js(find(key)+'.textContent');
  const type=async (key,value)=>{
    await js('(()=>{const el='+find(key)+';el.value='+JSON.stringify(value)+';el.dispatchEvent(new Event("input",{bubbles:true}));el.form.requestSubmit()})()');
  };
  const photo=async(name,into)=>{
    if(into)await js(find(into)+'.scrollIntoView({block:"center",behavior:"instant"})');
    assert(await js('document.documentElement.scrollWidth<=innerWidth+1'));
    const file=stamp+'-'+lang+'-'+width+'-'+name;
    await cap(file);run.screens.push(file+'.png');
  };
  await call('Page.addScriptToEvaluateOnNewDocument',{source:'localStorage.setItem("taffish-site-appearance",'+JSON.stringify(theme)+')'});
  const zh=lang==='zh',extract=zh?'提取 FASTA 序列':'extract FASTA sequences',combine=zh?'合并 FASTQ 文件':'concatenate FASTQ files';
  await go('/'+lang+'/');
  await wait('!!window.hubLookup && !!'+find('#lookup-input'));
  await js('document.fonts.ready.then(()=>true)');
  await type('#lookup-input',combine);
  await wait('!!'+find('#lookup-results [data-tier=metadata] a'));
  assert(!await js('!!'+find('#lookup-results [data-kind=usage]')));
  assert.match(await text('.lookup-status'),zh?/没有直接/:/No matching use/);
  await photo('related','#lookup-input');
  await type('#lookup-input',zh?'统计 FASTQ 文件':'FASTQ file statistics');
  await wait('!!'+find('#lookup-results a[data-kind=usage]'));
  const routes=await js(`Array.from(document.querySelectorAll('#lookup-results a[data-kind=usage]'),a=>({
    href:a.href,hint:a.closest('li').querySelector('.rank-hint').textContent
  }))`);
  for(const row of routes){
    const q=new URL(row.href).searchParams;
    const doc=JSON.parse(gunzipSync(read('data/'+q.get('app')+'/'+q.get('version')+'/interface.cwl.gz')));
    const command=(doc.$graph||[doc]).find(p=>p.id==='#'+q.get('command'));
    row.input=command['taffish:form'].scenarios.find(s=>s.key===q.get('usage')).context.stdin;
    const showsStream=(zh?/标准输入/:/stdin/i).test(row.hint);
    if(row.input==='required'||row.input==='unused')assert.equal(showsStream,row.input==='required',row.href);
  }
  assert(routes.some(r=>r.input==='required')&&routes.some(r=>r.input==='unused'));
  assert(await js('!!'+find('#lookup-results .lookup-tier[data-tier=metadata]')));
  await photo('mixed','#lookup-input');
  await go('/'+lang+'/tasks/?q='+encodeURIComponent(combine));
  await wait('!!'+find('.lx-related a'));
  assert(!await js('!!'+find('[data-matches] .lookup-list li')));
  await photo('dictionary','.lx-related');
  await type('[data-lexicon] [name=q]',extract);
  const result='[data-matches] .lookup-list li > a';
  await wait('!!'+find(result+'[href*="usage="]'));
  const first=await js(find(result)+'.href');
  // New releases may offer a more direct hit. Check the exact, published
  // scenario rather than requiring a particular App to stay at rank one.
  const query=new URL(first).searchParams;
  const key=query.get('app')+'/'+query.get('version');
  const doc=JSON.parse(gunzipSync(read('data/'+key+'/interface.cwl.gz')));
  const command=(doc.$graph||[doc]).find(p=>p.id==='#'+query.get('command'));
  const use=command['taffish:form'].scenarios.find(s=>s.key===query.get('usage'));
  assert(use,first);
  const evidence=[use.label,use.doc,...use.inputs.map(ref=>command.inputs.find(i=>i.id===ref.input)?.label)].join(' ');
  assert.match(evidence,/extract|sequences? for selected/i,first);
  assert.match(evidence,/\bFASTA\b/i,first);

  await go('/'+lang+'/browse/?q='+encodeURIComponent(extract));
  const entry='[data-app-list] article:not([hidden]) .rank-hint[data-source=usage] a';
  await wait('!!'+find(entry));
  const target=new URL(await js(find(entry)+'.href'));
  assert.equal(target.searchParams.get('find'),extract);
  await js(find(entry)+'.click()');
  await wait('!!'+find('[data-guide]')+'?.guideState');
  const view=await js(find('[data-guide]')+'.guideState()');
  assert.equal(view.query,extract);assert.equal(view.category,'all');
  assert.equal(await js(find('[data-guide-empty]')+'.hidden'),true);
  assert.equal(await js('document.documentElement.dataset.palette'),theme);
  run.observed.push({lang,width,theme,first,target,view,routes});
  await photo('guide','[data-manual-query]');
}
try{
  assert.equal(await served(),run.receipt);
  const browser=await start(run);
  try{
    await visit(browser,'zh',375,'dark');await visit(browser,'en',1280,'light');
    assert.deepEqual(run.errors,[]);
    assert.equal(await served(),run.receipt);assert.equal(receipt(),run.receipt);
    run.passed=true;
  }finally{await browser.stop()}
}catch(e){run.failure=e.stack;throw e}
finally{
  writeFileSync('evidence/'+stamp+'.json',JSON.stringify(run,null,2)+'\n',{flag:'wx'});
  console.log(stamp,run.passed);
}
