import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {describe,indexFacets,flowDirectory,flowInventory} from '../flow-directory.mjs';

const indexCommit='d'.repeat(40);
const pinned=JSON.parse(readFileSync(new URL('../flow-facets.json',import.meta.url)))[0];
function release(app,version='1.0-r1',opts={}){
  return {app,version,kind:'flow',default:false,repository:'https://github.com/taffish/'+app,
    raw:{source:{commit:'a'.repeat(40)}},url:'app.html?app='+app+'&amp;version='+version,
    categories:[],keywords:[],dependencies:[],command:'taf-'+app,summary:'Example '+app,...opts};
}
function render(flows){
  let directory;
  const data=flowInventory(flows,indexCommit,(path,body)=>{
    assert.equal(path,'data/flow-directory.json');
    assert.equal(directory,undefined);
    directory=JSON.parse(body);
  });
  assert.equal(directory.index_commit,indexCommit);
  assert.equal(directory.schema,'hub-flow-directory/1');
  const zh=flowDirectory(data,'zh',a=>a);
  const en=flowDirectory(data,'en',(_,b)=>b);
  return {data,directory,zh,en};
}

test('only the displayed version contributes direct dependencies, with exact matches linked',()=>{
  const current=release('demo-flow','2.0-r1',{default:true,raw:{dependencies:{'taf-tool':'2.0-r1','taf-unknown':'1.0-r1'}}});
  const old=release('demo-flow','1.0-r1',{raw:{dependencies:{'taf-earlier':'1.0-r1'}}});
  const data=flowInventory([[current,old]],indexCommit,()=>{},(cmd,version)=>
    cmd==='taf-tool'&&version==='2.0-r1'?{app:'tool',version}:undefined);
  const en=flowDirectory(data,'en',(_,b)=>b);
  assert.match(en,/2 versions · 2 dependencies/);
  assert(en.includes('<a href="/en/apps/tool/2.0-r1/"><code>taf-tool 2.0-r1</code></a>'));
  assert(en.includes('<li><code>taf-unknown 1.0-r1</code></li>'));
  assert(!en.includes('taf-earlier'));
});

test('120 new workflows remain discoverable without editorial facets, maps, defaults or JavaScript',()=>{
  const flows=Array.from({length:120},(_,i)=>{
    const categories=[i<80?'rna-seq':i<83?'hi-c':'new-topic'];
    return [release('example-'+String(i).padStart(3,'0')+'-flow','1.0-r1',{categories})];
  });
  const {data,directory,zh,en}=render([...flows].reverse());
  assert.equal(data.count,120);
  assert.equal(data.versions,120);
  assert.deepEqual(data.formats,[]);
  assert.deepEqual(data.roles,['unknown']);
  assert.deepEqual(directory.groups.map(g=>[g.id,g.flows.length]),[['rnaseq',80],['chromatin',3],['other',37]]);
  const items=directory.groups.flatMap(g=>g.flows);
  assert.deepEqual(items.map(v=>v.app),flows.map(([v])=>v.app));
  for(const item of items){
    assert.equal(item.directory,'../ai/'+item.app+'/index.json');
    assert.equal(item.default,false);
    assert.deepEqual(item.inputs,[]);
    assert.equal(item.outputs,undefined);
    assert.deepEqual(item.report_versions,[]);
    assert.deepEqual(item.title,{en:'Example '+item.app});
  }
  for(const [lang,html] of Object.entries({zh,en})){
    const rows=[...html.matchAll(/<article class="fd-row" id="([^"]+)" data-app="([^"]+)"[^>]*>/g)];
    assert.equal(new Set(rows.map(m=>m[1])).size,120);
    assert.deepEqual(rows.map(m=>m[2]),items.map(x=>x.app));
    assert(rows.every(m=>!m[0].includes(' hidden')));
    assert.deepEqual([...html.matchAll(/data-expand aria-controls="([^"]+)"/g)].map(m=>m[1]),['fd-rnaseq','fd-other']);
    assert.match(html,/data-flow-pager hidden/);
    assert.match(html,/data\/flow-directory\.json/);
    assert.doesNotMatch(html,/data-example-report=|class="fd-io"|<small>|undefined/);
    for(const [v] of flows)assert(html.includes('href="/'+lang+'/apps/'+v.app+'/'+v.version+'/index.html">'+v.app+'</a>'));
  }
  assert.equal(zh.match(/默认版本 未指定/g)?.length,120);
  assert.equal(en.match(/Default version Not set/g)?.length,120);
  assert.equal(render(flows).en,en,'Input traversal order must not affect row and group ordering');
});

test('source-pinned editorial facets and optional map title are independent',()=>{
  const v=release(pinned.app,pinned.version,{raw:{source:{commit:pinned.commit}}});
  const bare=describe(v);
  assert.equal(bare.group,pinned.area);
  assert.equal(bare.kind,pinned.kind);
  assert.deepEqual(bare.inputs,pinned.inputs);
  assert.deepEqual(bare.outputs,pinned.outputs);
  assert.equal(bare.title,undefined);
  const mapped=describe({...v,flow_map_url:'data/maps/'+v.app+'/'+v.version+'.json'});
  assert.ok(mapped.title.zh && mapped.title.en);
  for(const wrong of [{repository:'https://github.com/example/'+v.app},{kind:'tool'},{raw:{source:{commit:'b'.repeat(40)}}}])
    assert.throws(()=>describe({...v,...wrong}),/Mismatched directory source/);
  assert.throws(()=>describe({...v,flow_map_url:'map.json',raw:{source:{commit:'b'.repeat(40)}}},new Map()),/AssertionError/);
});

test('a new displayed release cannot inherit facets, a title or a report from an older version',()=>{
  const url='https://taffish.github.io/flows/example/old-report.html';
  const old=release(pinned.app,pinned.version,{
    raw:{source:{commit:pinned.commit}},flow_map_url:'map.json',
    example_reports:[{kind:'main',url,zh:'旧报告',en:'Old report'}]
  });
  const current=release(pinned.app,'999.0-r1',{default:true,categories:['new-topic'],summary:'New <release> & "details"'});
  const {directory,data,zh,en}=render([[current,old]]);
  assert.equal(data.count,1);
  assert.equal(data.versions,2);
  assert.deepEqual(data.formats,[]);
  assert.equal(directory.groups[0].id,'other');
  const item=directory.groups[0].flows[0];
  assert.equal(item.version,current.version);
  assert.equal(item.source_commit,current.raw.source.commit);
  assert.equal(item.kind,'unknown');
  assert.deepEqual(item.title,{en:current.summary});
  assert.deepEqual(item.inputs,[]);
  assert.equal(item.outputs,undefined);
  assert.equal(item.versions,2);
  assert.deepEqual(item.report_versions,[old.version]);
  for(const [lang,html] of Object.entries({zh,en})){
    assert.match(html,/data-reports="1"/);
    assert.match(html,/New &lt;release&gt; &amp; &quot;details&quot;/);
    assert.doesNotMatch(html,/<release>|class="fd-io"/);
    assert(html.includes('href="/'+lang+'/apps/'+current.app+'/'+current.version+'/index.html">'+current.app+'</a>'));
    for(const v of [current,old])assert(html.includes('data-v="'+v.version+'" href="/'+lang+'/apps/'+v.app+'/'+v.version+'/"'));
    const reports=[...html.matchAll(/<div class="flow-examples"[\s\S]*?<\/div>/g)];
    assert.equal(reports.length,1);
    const [block]=reports[0];
    assert(block.includes('href="'+url+'"'));
    assert(block.includes('<code>'+old.version+'</code>'));
    assert(!block.includes(current.version));
  }
  assert.throws(()=>render([[current,{...old,example_reports:[{...old.example_reports[0],url:'https://example.org/sample.html'}]}]]),/Invalid public report/);
});

test('one report opens directly only if it belongs to the displayed release',()=>{
  const report={kind:'main',url:'https://taffish.github.io/flows/demo/report.html',zh:'示例',en:'Sample'};
  const v=release('demo-flow','2.0-r1',{default:true,example_reports:[report]});
  const old=release('demo-flow','1.0-r1',{example_reports:[report]});
  const direct=render([[v]]);
  const historical=render([[{...v,example_reports:[]},old]]);
  const many=render([[v,old]]);
  for(const lang of ['zh','en']){
    assert.doesNotMatch(direct[lang],/class="fd-samples"/);
    assert.match(direct[lang],/data-example-report="main"/);
    assert.match(historical[lang],/<details class="fd-samples" open>/);
    assert(historical[lang].includes(lang==='zh'?'示例报告（1）':'Example reports (1)'));
    assert(many[lang].includes(lang==='zh'?'示例报告（2）':'Example reports (2)'));
    assert.equal(many[lang].match(/data-example-report="main"/g).length,2);
  }
});

test('the area bar and compact select expose the same nonempty groups in both languages',()=>{
  const result=render(['hi-c','rna-seq','new-topic'].map((category,i)=>
    [release('demo-'+i+'-flow','1.0-r1',{categories:[category]})]));
  for(const html of [result.zh,result.en]){
    const tabs=[...html.matchAll(/data-area-choice="([^"]*)"/g)].map(m=>m[1]);
    const select=html.match(/<select name="area">([\s\S]*?)<\/select>/)[1];
    assert.deepEqual(tabs,['','rnaseq','chromatin','other']);
    assert.deepEqual([...select.matchAll(/<option value="([^"]*)"/g)].map(m=>m[1]),tabs);
    assert.match(html,/data-filter-toggle aria-controls="fd-panel" aria-expanded="false"/);
    assert.match(html,/id="fd-panel" data-filter-panel hidden/);
  }
});

test('a duplicate, malformed or ambiguous editorial facet fails rather than altering discovery',()=>{
  const valid={app:'fixture-flow',version:'1.0-r1',commit:'c'.repeat(40),area:'qc',kind:'module',
    order:10,inputs:['BAM'],outputs:{zh:'统计',en:'Metrics'}};
  assert.equal(indexFacets([valid]).get('fixture-flow/1.0-r1'),valid);
  assert.throws(()=>indexFacets([valid,valid]),/Invalid Flow facet identity/);
  for(const diff of [{app:'invalid/path'},{version:'../bad'},{commit:'abc'},{order:-1},{order:1.5},
    {kind:'constructor'},{area:'__proto__'},{inputs:['BAM','BAM']},{inputs:[' ']},{outputs:{en:'Metrics'}}])
    assert.throws(()=>indexFacets([{...valid,...diff}]),/Invalid/);
});
