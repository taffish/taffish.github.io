import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {start,origin,receipt,served,prepare} from './browser-kit.mjs';
import {disable,filterScriptBlocks} from './no-script.mjs';
import {flowInventory,flowDirectory} from '../portal/flow-directory.mjs';

prepare();
const stamp='directory-'+Date.now();
const result={receipt:receipt(),origin,passed:false,checks:[]};
const form='[data-flow-filters]', rows='.fd-row[data-app]';
const rna='.fd-group[data-area="rnaseq"]';
const control=name=>form+' [name="'+name+'"]';
const get=selector=>'document.querySelector('+JSON.stringify(selector)+')';
const names=selector=>'[...document.querySelectorAll('+JSON.stringify(selector)+')].filter(el=>el.getClientRects().length).map(el=>el.dataset.app)';
const shown=names(rows);

async function visit(browser,lang,width,palette){
  const other=lang==='en'?'zh':'en';
  const {go,js,wait,size,call,cap}=await browser.tab({clipboard:false});
  const capture=step=>cap([stamp,lang,width,palette,step].join('-'));
  await size(width,850);
  await call('Page.addScriptToEvaluateOnNewDocument',{source:'localStorage.setItem("taffish-site-appearance","'+palette+'")'});
  // Closed details can retain layout boxes in Chrome even when not painted.
  const visible=selector=>js(get(selector)+'.checkVisibility({visibilityProperty:true})');
  const click=selector=>js(get(selector)+'.click()');
  const value=(name,v)=>js('(()=>{const c='+get(control(name))+';c.value='+JSON.stringify(v)+';c.dispatchEvent(new Event('+
    JSON.stringify(name==='q'?'input':'change')+',{bubbles:true}));})()');
  const areaButton=k=>'[data-area-choice="'+k+'"]';
  async function areaSelected(k){
    assert.equal(await js(get(control('area'))+'.value'),k);
    assert.equal(await visible(control('area')),width<760);
    assert.equal(await visible(areaButton(k)),width>=760);
    assert.equal(await js(get(areaButton(k))+'.getAttribute("aria-pressed")'),'true');
    assert.equal(await js('document.querySelectorAll(\'[data-area-choice][aria-pressed="true"]\').length'),1);
  }
  async function chooseArea(k){
    if(width<760)await value('area',k);
    else await click(areaButton(k));
    await areaSelected(k);
  }
  const toggle='[data-filter-toggle]',panel='[data-filter-panel]';
  async function panelState(open){
    assert.equal(await js(get(toggle)+'.getAttribute("aria-expanded")'),String(open));
    assert.equal(await js(get(panel)+'.hidden'),!open);
    assert.equal(await visible(panel),open);
    assert(await visible(control('q')));
    for(const selector of [control('reports'),control('kind'),control('format'),form+' button[type="reset"]'])
      assert.equal(await visible(selector),open,selector);
  }
  async function openPanel(){
    if(!await visible(panel))await click(toggle);
    await panelState(true);
  }
  async function reset(){
    await openPanel();
    await click(form+' button[type="reset"]');
    await wait(get(form+' .dk-active')+'.hidden && !new URL(location.href).searchParams.has("area")');
    await areaSelected('');
  }
  async function check(step,n){
    await wait(shown+'.length==='+n);
    const apps=await js(shown);
    assert.equal(new Set(apps).size,n);
    assert(await js('document.documentElement.scrollWidth<=innerWidth+1'),step+' overflow at '+width);
    assert.equal(await js('!!'+get('[data-flow-empty]')+'.getClientRects().length'),n===0,step);
    assert.equal(await js('document.documentElement.dataset.palette'),palette);
    assert(await visible(control('q')));
    const route=await js('location.pathname+location.search');
    assert(!new URL(route,origin).searchParams.has('q'),route);
    result.checks.push({lang,width,palette,step,route,apps});
    return apps;
  }
  const home='/'+lang+'/flows/';
  await go(home);
  await wait('document.readyState==="complete" && !!'+get('[data-flow-browser][data-ready]'));
  assert.equal(await js('document.querySelectorAll("'+rows+'").length'),17);
  assert.equal(await js(get(rna)+'.querySelectorAll("'+rows+'").length'),13);
  await check('groups',7);
  assert.equal(await js(names(rna+' '+rows)+'.length'),3);
  assert.equal(await js(get(rna+' [data-expand]')+'.disabled'),false);
  await areaSelected('');
  await panelState(false);
  await capture('groups');
  const primary=rna+' .fd-row:first-child .fd-versions';
  await click(primary+' summary');
  assert.equal(await js(get(primary)+'.querySelectorAll("a[data-v]").length'),5);
  assert.equal(await js(get(primary)+'.querySelectorAll("strong + ul a:not([data-v])").length'),11);
  assert(await js('document.documentElement.scrollWidth<=innerWidth+1'));
  await click(primary+' summary');

  await click(rna+' [data-expand]');
  const all=await check('expanded',17);
  const reports=await js(names(rows+':has(a[data-example-report])'));
  assert.equal(reports.length,5);
  const multi='.fd-row[data-app="bam-qc-flow"] details.fd-samples';
  const sampleLinks=multi+' a[data-example-report]';
  assert.equal(await js('document.querySelectorAll("details.fd-samples[open]").length'),0);
  assert.equal(await js(get(multi)+'.querySelectorAll("a[data-example-report]").length'),2);
  assert(await visible(multi+' > summary'));
  assert.equal(await visible(sampleLinks),false);
  await click(multi+' > summary');
  assert(await visible(sampleLinks));
  assert(await js('document.documentElement.scrollWidth<=innerWidth+1'));
  await js(get(multi)+'.closest(".fd-row").scrollIntoView({block:"center",behavior:"instant"})');
  await capture('reports');
  await click(multi+' > summary');
  assert.equal(await visible(sampleLinks),false);
  await js('scrollTo({top:0,behavior:"instant"})');
  await click('[data-view="all"]');
  await wait('new URL(location.href).searchParams.get("view")==="all"');
  assert.deepEqual(await check('compact',17),[...all].sort());
  await openPanel();
  await click(control('reports'));
  assert.deepEqual((await check('reports',5)).sort(),reports.sort());
  assert.equal(await visible('[data-reset]'),false,'The expanded filters already include Reset');
  await capture('filters');
  await click(toggle);
  await panelState(false);
  assert.deepEqual((await check('collapsed report filter',5)).sort(),reports);
  assert(await visible('[data-reset]'));
  assert(await visible('[data-result]'));
  assert.equal(await js(get('[data-filter-count]')+'.textContent'),'1');
  assert((await js(get('[data-result]')+'.innerText')).includes(lang==='zh'?'有示例报告':'Has example reports'));
  await click('[data-reset]');
  await check('clear with panel closed',17);
  assert.equal(await visible('[data-filter-count]'),false);
  assert.equal(await visible('[data-result]'),false);
  await openPanel();
  await click(control('reports'));
  await reset();
  assert.deepEqual(await check('reset compact',17),[...all].sort());
  assert.equal(await js('new URL(location.href).searchParams.get("view")'),'all');

  await chooseArea('rnaseq');
  await check('area',13);
  await openPanel();
  await value('kind','module');
  await openPanel();
  await value('format','BAM');
  await value('q','RNASEQ-count');
  const hit=['rnaseq-count-flow'];
  assert.deepEqual(await check('combined',1),hit);
  const selected=await js('location.search');
  for(const [k,v] of Object.entries({area:'rnaseq',kind:'module',format:'BAM',view:'all'}))
    assert.equal(new URLSearchParams(selected).get(k),v);
  assert(!selected.toLowerCase().includes('rnaseq-count'));
  await capture('filtered');

  await click('[data-locale="'+other+'"]');
  await wait('location.pathname.startsWith("/'+other+'/") && document.documentElement.lang.startsWith("'+other+'")');
  assert.deepEqual(await check('translated',1),hit);
  await areaSelected('rnaseq');
  for(const [k,v] of Object.entries({q:'RNASEQ-count',area:'rnaseq',kind:'module',format:'BAM'}))
    assert.equal(await js(get(control(k))+'.value'),v);
  await js('history.back()');
  await wait('location.pathname.startsWith("/'+lang+'/") && document.documentElement.lang.startsWith("'+lang+'")');
  assert.deepEqual(await check('history',1),hit);
  await areaSelected('rnaseq');

  await value('q','no-such-workflow-9407');
  await check('empty',0);
  await reset();
  await check('reset all filters',17);
  for(const k of ['area','kind','format','q'])assert.equal(await js(get(control(k))+'.value'),'');
  assert.equal(await js(get(control('reports'))+'.checked'),false);
  await click('[data-view="groups"]');
  await wait('new URL(location.href).searchParams.get("view")!=="all"');
  if(await visible(panel))await click(toggle);
  await chooseArea('rnaseq');
  await check('filtered groups reveal all matches',13);
  await capture('rnaseq');
  await chooseArea('');
  await check('back to all areas',7);
  await chooseArea('search');
  await openPanel();
  await value('format','FASTA');
  assert.deepEqual(await check('search and FASTA',1),['blast-flow']);
}

// The fixture replaces the list only in this disposable tab. No extra server or
// fake releases in the two site snapshots.
async function growingCollection(browser){
  const {go,js,size,wait}=await browser.tab({clipboard:false});
  await size(360,760);
  await go('/en/flows/?view=all');
  await wait('document.readyState==="complete" && !!document.querySelector("[data-flow-browser][data-ready]")');
  const entries=Array.from({length:120},(_,i)=>[{
    app:'demo-'+String(i).padStart(3,'0')+'-flow',version:'1.0-r1',kind:'flow',raw:{},categories:['rna-seq'],
    summary:'Generated fixture',default:false
  }]);
  const fixture=flowDirectory(flowInventory(entries,'test',()=>{}),'en',(_,b)=>b);
  await js('document.querySelector("[data-flow-browser]").outerHTML='+JSON.stringify(fixture)+';dispatchEvent(new Event("atlas-content-mounted"))');
  const click=selector=>js(get(selector)+'.click()');
  const snapshots=[];
  for(let page=1;page<=5;page++){
    if(page!==1)await click('[data-next]');
    const visible=await js(shown);
    assert.equal(visible.length,24);
    snapshots.push(...visible);
    assert(await js('document.documentElement.scrollWidth<=innerWidth+1'));
  }
  assert.deepEqual(snapshots,entries.map(([v])=>v.app));
  assert(await js(get('[data-next]')+'.disabled'));
  await click('[data-prev]');
  assert.equal(await js(shown+'[0]'),entries[72][0].app);
  await click('[data-view=groups]');
  assert.equal(await js(shown+'.length'),3);
  for(const n of [27,51,75,99,120,3]){
    await click('[data-expand]');
    assert.equal(await js(shown+'.length'),n);
  }
  await js(get(control('q'))+'.value="fixture";'+get(control('q'))+'.dispatchEvent(new Event("input"))');
  assert.equal(await js(shown+'.length'),24);
  await click('[data-expand]');
  assert.equal(await js(shown+'.length'),48);
  await js(get(control('q'))+'.value="demo-119";'+get(control('q'))+'.dispatchEvent(new Event("input"))');
  assert.deepEqual(await js(shown),['demo-119-flow']);
  result.checks.push({step:'synthetic 120, pages, groups, filtered expansion and last record',width:360});
}

async function withoutScripts(browser){
  const {find,size,call}=await disable(browser);
  for(const [lang,width] of [['en',360],['zh',1280]]){
    await size(width,800);
    const nodeId=await find(new URL('/'+lang+'/flows/',origin),'#flow-guides');
    for(const [selector,total] of [[rows+' h3 a[href]',17],[rows+' a[data-example-report][href]',9]]){
      const {nodeIds}=await call('DOM.querySelectorAll',{nodeId,selector});
      assert.equal(nodeIds.length,total,selector);
      for(const id of nodeIds){
        const {model}=await call('DOM.getBoxModel',{nodeId:id});
        assert(model.width>0 && model.height>0,'Hidden without scripts: '+selector);
      }
      result.checks.push({lang,width,step:'no JS',selector,total});
    }
  }
}

try{
  assert.equal(await served(),result.receipt);
  const browser=await start(result);
  try{
    await visit(browser,'zh',1280,'light');
    await visit(browser,'zh',375,'dark');
    await visit(browser,'en',360,'light');
    await visit(browser,'en',1280,'dark');
    await growingCollection(browser);
    assert.deepEqual(result.errors,[]);
    await withoutScripts(browser);
    filterScriptBlocks(result);
    assert.equal(result.receipt,await served());
    assert.equal(result.receipt,receipt());
    result.passed=true;
  }finally{await browser.stop()}
}catch(e){result.failure=e.stack;throw e}
finally{
  writeFileSync('evidence/'+stamp+'.json',JSON.stringify(result,null,2),{flag:'wx'});
  console.log(stamp,result.passed);
}
