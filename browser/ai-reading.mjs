// One guide, two routes: native HTML/Markdown and the enhanced reader.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {prepare,start,origin,receipt,served,read} from './browser-kit.mjs';
import {disable,filterScriptBlocks,verifyPage} from './no-script.mjs';

prepare();
const stamp='ai-reading-'+Date.now()+'-'+process.pid;
const report={receipt:receipt(),origin,passed:false,checks:[],pages:[],screens:[]};
const json=file=>JSON.parse(read(file));
const link=path=>'a[href="'+path+'"]';
const first='.uses li:first-child';

// Choose a short command list with an independently checkable input type.
// Do not use the generated landing HTML to pick a passing sample.
function sample(){
  for(const v of json('versions.json').versions){
    if(!v.help||v.entries<2||v.entries>10||!v.usages)continue;
    const {app,version,entries,url}=v,key=app+'/'+version;
    const pick=json('catalog/'+app+'.json').find(x=>x.version===version).highlights?.[0];
    if(!pick)continue;
    const {command,usage}=pick,sheet='commands/'+command+'.md';
    const lookup=json('ai/'+key+'/lookup.json');
    const entry=lookup.entries.find(x=>x.guide===sheet);
    if(lookup.pages!==1||!entry?.uses[usage])continue;
    const cwl=JSON.parse(gunzipSync(read('data/'+key+'/interface.cwl.gz')));
    const tool=cwl.$graph.find(x=>x.id===entry.id);
    const scene=tool?.['taffish:form']?.scenarios.find(x=>x.key===usage);
    const ref=scene?.common?.[0]??scene?.inputs?.[0];
    const input=tool?.inputs.find(x=>x.id===ref?.input);
    if(ref?.segments?.length||typeof input?.type!=='string')continue;
    return {app,version,entries,url,command,usage,sheet:'/ai/'+key+'/'+sheet,
      sha256:lookup.sha256,field:input.id,type:input.type};
  }
  assert.fail('Need a guided release with a typed first highlight');
}

async function staticReading(browser,s){
  const {call,find,size,reader}=await disable(browser);
  await call('Page.bringToFront');
  await size(375,850);
  async function visible(nodeId,selector){
    const {nodeId:id}=await call('DOM.querySelector',{nodeId,selector});
    assert(id,selector);
    const {model}=await call('DOM.getBoxModel',{nodeId:id});
    assert(model.width>0&&model.height>0,selector);
    return id;
  }
  for(const lang of ['en','zh']){
    const home='/'+lang+'/',directory=home+'apps/'+s.app+'/',edition=directory+s.version+'/';
    for(const [from,to] of [[home,home+'ai/'],[home+'ai/',directory],[directory,edition]]){
      const root=await find(new URL(from,origin),'body:has('+link(to)+')');
      await visible(root,link(to));
      report.checks.push({lang,from,to,js:false});
    }
    const tasks=home+'ai/tasks/';
    const guide=await find(new URL(home+'ai/',origin),'main');
    await visible(guide,link(tasks));
    const sort=await find(new URL(tasks,origin),'#sort');
    const {outerHTML:section}=await call('DOM.getOuterHTML',{nodeId:sort});
    assert(section.includes('排序')&&section.includes('sort'));
    await visible(sort,'[data-level=usage] + div a[href$=".md"]');
    if(section.includes('data-level="metadata"'))
      await visible(sort,'[data-level=metadata] + div a[href^="'+home+'apps/"]');
    report.checks.push({lang,from:home+'ai/',to:tasks+'#sort',js:false});
    const root=await find(new URL(edition,origin),'.release-uses:has(.release-sheets a)');
    await visible(root,first+' '+link(s.sheet));
    const field=await visible(root,first+' .sample-fields code');
    const {outerHTML}=await call('DOM.getOuterHTML',{nodeId:field});
    const words=outerHTML.slice('<code>'.length,-'</code>'.length).split(' ');
    assert.equal(words[0],s.field);
    assert(words.includes(s.type),outerHTML);
    const summary=await visible(root,'.release-sheets summary');
    await call('DOM.focus',{nodeId:summary});
    const enter={key:'Enter',code:'Enter',windowsVirtualKeyCode:13};
    await call('Input.dispatchKeyEvent',{...enter,type:'keyDown',text:'\r'});
    await call('Input.dispatchKeyEvent',{...enter,type:'keyUp'});
    const {nodeIds}=await call('DOM.querySelectorAll',{nodeId:root,selector:'.release-sheets[open] a[href]'});
    assert.equal(nodeIds.length,s.entries);
    await visible(root,'.release-sheets '+link(s.sheet));
    const pages=[];
    const body=await reader(pages).read(s.sheet);
    verifyPage(body,s);
    assert(body.includes('&command='+s.command+')'));
    report.pages.push({lang,edition,field:words,commands:nodeIds.length,...pages[0]});
  }
}

async function enhanced(browser,s,lang,width,palette){
  const {call,size,go,js,wait,cap}=await browser.tab({clipboard:false});
  await size(width,850);
  const q=JSON.stringify,get=selector=>'document.querySelector('+q(selector)+')';
  await call('Page.addScriptToEvaluateOnNewDocument',{source:'localStorage.setItem("taffish-site-appearance",'+q(palette)+')'});
  async function check(path,selector){
    await wait('location.href==='+q(origin+path)+' && document.readyState==="complete" && !!'+get(selector));
    await js('document.fonts.ready.then(()=>true)');
    assert(await js(get(selector)+'.checkVisibility({visibilityProperty:true})'),path+' '+selector);
    assert.equal(await js('document.documentElement.lang.split("-")[0]'),path.split('/')[1]);
    assert.equal(await js('document.documentElement.dataset.palette'),palette);
    assert(await js('document.documentElement.scrollWidth<=innerWidth+1'),path+' overflows at '+width);
    report.checks.push({path,width,palette,js:true});
  }
  const click=selector=>js(get(selector)+'.click()');
  const home='/'+lang+'/',other=lang==='zh'?'/en/':'/zh/';
  const directory=home+'apps/'+s.app+'/',edition=directory+s.version+'/';
  const live=home+s.url,usage=live+'&command='+s.command+'&usage='+s.usage+'#usage-'+s.usage;
  async function photo(step){
    const name=[stamp,lang,width,palette,step].join('-');
    await cap(name);
    report.screens.push(name+'.png');
  }
  await go(home);
  await check(home,link(home+'ai/'));
  await click(link(home+'ai/'));
  for(const base of [home,other]){
    const next=base===home?other:home;
    const toggle='.language-switch '+link(next+'ai/');
    await check(base+'ai/',toggle);
    assert.equal(await js(get('main h1')+'.textContent.trim()'),base==='/zh/'?'AI 阅读入口':'AI reference');
    await click(toggle);
  }
  await check(home+'ai/','#apps '+link(directory));
  if(width<600)await photo('index');
  await click(link(home+'ai/tasks/'));
  await check(home+'ai/tasks/','#sort .ai-hits a');
  await click(link('#sort'));
  await check(home+'ai/tasks/#sort','#sort [data-level=usage]');
  await wait(get('#sort h2')+'.getBoundingClientRect().top >= '+get('.site-header')+'.getBoundingClientRect().bottom');
  await photo('tasks');
  await click('main '+link(home+'ai/'));
  await check(home+'ai/','#apps '+link(directory));
  await click('#apps '+link(directory));
  await check(directory,'.release-index '+link(live));
  await click('.release-index '+link(live));
  await check(live,'#install-command');
  assert((await js(get('#install-command')+'.innerText')).includes(s.version));

  // Visit the shareable edition URL: the directory link above is now enhanced.
  await go(edition);
  await check(edition,first+' '+link(usage));
  const caption=await js(get(first+' a span')+'.textContent.trim()');
  await click('.release-sheets summary');
  await check(edition,'.release-sheets[open] '+link(s.sheet));
  if(width>=600){
    await js(get('.release-uses')+'.scrollIntoView({block:"center",behavior:"instant"})');
    await photo('commands');
  }
  await click(first+' a');
  await check(usage,'.book[data-view=usage] [id="usage-'+s.usage+'"].is-current .book-results');
  assert.equal(await js(get('.book h1')+'.textContent.trim()'),caption);
}

try{
  assert.equal(await served(),report.receipt);
  report.sample=sample();
  const browser=await start(report);
  try{
    await enhanced(browser,report.sample,'zh',375,'dark');
    await enhanced(browser,report.sample,'en',1360,'light');
    assert.deepEqual(report.errors,[]);
    await staticReading(browser,report.sample);
    filterScriptBlocks(report);
    assert.equal(await served(),report.receipt);
    assert.equal(receipt(),report.receipt);
    report.passed=true;
  }finally{await browser.stop()}
}catch(e){report.failure=e.stack;throw e}
finally{
  writeFileSync('evidence/'+stamp+'.json',JSON.stringify(report,null,2),{flag:'wx'});
  console.log(stamp,report.passed);
}
