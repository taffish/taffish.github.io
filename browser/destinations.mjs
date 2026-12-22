// Follow the actual first visible destinations, independent of ranking internals.
import {readdirSync,readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {prepare,start,receipt,served,origin} from './browser-kit.mjs';
prepare();
const report={receipt:receipt(),visited:[],passed:false},stamp='evidence/destinations-'+Date.now()+'.json';
try{
  assert.equal(await served(),report.receipt);
  const file=readdirSync('evidence').filter(p=>p.startsWith('intent-compare-')&&p.endsWith('.json')).sort().at(-1);
  const input=JSON.parse(readFileSync('evidence/'+file));
  assert(input.passed&&input.receipt===report.receipt&&input.origin===origin);
  report.input=file;
  const browser=await start(report);
  try{
    for(const run of input.runs){
      const {go,size,wait,js}=await browser.tab({clipboard:false});
      await size(run.width,850);
      const targets=new Map();
      for(const surface of ['home','tasks','browse','flows'])for(const row of run[surface]){
        const a=row.visible[0]||row.leads?.[0];
        if(!a)continue;
        if(!targets.has(a.url))targets.set(a.url,{...a,queries:[]});
        targets.get(a.url).queries.push([surface,row.q]);
      }
      for(const a of targets.values()){
        const url=new URL(a.url,origin);
        assert.equal(url.searchParams.get('app'),a.app);assert.equal(url.searchParams.get('version'),a.version);
        const selector=a.usage?'.book[data-view=usage] h1':'[data-version-summary]';
        const element='document.querySelector('+JSON.stringify(selector)+')';
        await go(a.url);
        await wait('location.pathname==='+JSON.stringify(url.pathname)+' && !!document.documentElement?.dataset.liveReady && document.readyState==="complete"');
        const state=await js('({href:location.href,ready:document.documentElement.dataset.liveReady,caption:'+element+'?.outerHTML,visible:'+element+'?.checkVisibility(),body:document.body.innerText.slice(0,280)})');
        assert(state.visible,JSON.stringify(state));
        assert.equal(state.ready,'1');
        for(const [k,v] of url.searchParams)assert.equal(new URL(state.href).searchParams.get(k),v);
        const caption=await js(element+'.textContent.trim()');
        assert(caption);
        if(a.usage){
          assert.equal(caption,a.title);
          assert(await js('document.querySelector('+JSON.stringify('#usage-'+a.usage+' .book-results')+')?.checkVisibility()'));
        }
        assert(await js('document.documentElement.scrollWidth<=innerWidth+1'),a.url);
        report.visited.push({url:a.url,caption,queries:a.queries});
      }
    }
    assert.deepEqual(report.errors,[]);
    assert.equal(await served(),report.receipt);
    report.passed=true;
  }finally{await browser.stop()}
}catch(e){report.failure=e.stack;throw e}
finally{
  writeFileSync(stamp,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
  console.log(stamp,report.passed,report.visited.length);
}
