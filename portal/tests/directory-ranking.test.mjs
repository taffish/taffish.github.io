import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
import test from 'node:test';

const window={};
for(const file of ['../static/assets/search-rank.js','../static/assets/directory-kit.js'])
  runInNewContext(readFileSync(new URL(file,import.meta.url),'utf8'),{window,setTimeout,clearTimeout});
const {index,query,search}=window.directoryRanking;
const match=(app,fields={},versions=['1.0-r2','1.0-r1'])=>index(app,versions,{command:'taf-'+app,...fields});

test('directory hits rank identities before indirect evidence without dropping related Apps',()=>{
  const q=query(' ＡLPHa ');
  const order=[
    match('alpha'),match('alpha-plus'),match('beta-alpha'),match('demo',{task:['alpha task']}),
    match('a',{tags:['alpha']}),match('b',{summary:['An Alpha method']}),
    match('flow',{deps:['taf-alpha']})
  ].map(find=>find(q));
  assert.equal(order.at(-1).dep,'taf-alpha');
  assert.equal(order[4].kind,'tags');
  assert(!order[4].dep);
  for(let i=1;i<order.length;i++)assert(order[i-1].score>order[i].score);
  assert.equal(match('alpha')(query('taf-alpha')).score,order[0].score);
  assert.equal(match('flow')(q),null);
});

test('version intent never matches another release, keyword, dependency or similarly named App',()=>{
  for(const text of ['demo-flow 1.0-r1','taf-DEMO-flow-v1.0-r1','demo-flow v1.0-r1']){
    const q=query(text);
    assert.equal(match('demo-flow')(q).version,'1.0-r1');
    assert.equal(match('demo-flow',{},['1.0-r10'])(q),null);
    assert.equal(match('other',{tags:['demo-flow 1.0-r1'],deps:['taf-demo-flow']})(q),null);
    assert.equal(match('demo-flow-test')(q),null);
  }
  assert.equal(match('demo-flow')(query('1.0-r1')).version,'1.0-r1');
  assert.equal(match('demo-flow',{},['1.0-r10'])(query('1.0-r1')),null);
  assert(!match('demo-flow')(query('demo-flow')).version);
});

test('multi-term matches intersect fields and retain dependency evidence; empty input has no rank',()=>{
  const flow=match('demo-flow',{task:['中文用法','Report'],deps:['taf-worker'],tags:['filter']});
  assert.equal(flow(query('中文 worker')).dep,'taf-worker');
  assert.equal(flow(query('demo filter')).kind,'tags');
  assert.equal(flow(query('filter unknown')),null);
  assert.equal(flow(query('  ')).score,0);
});

test('task evidence stays within a single release of the named App, even when the row shows a newer release',()=>{
  const q={...query('coverage'),apps:new Map([
    ['new-tool',{source:'usage',version:'1.0-r1',score:31,id:10}],
    ['new-flow',{source:'metadata',version:'1.0-r2',score:11}]
  ])};
  const tool=match('new-tool')(q), flow=match('new-flow')(q);
  assert.equal(tool.source,'usage');
  assert.equal(tool.version,'1.0-r1');
  assert.equal(flow.source,'metadata');
  assert(tool.score>flow.score);
  assert.equal(match('new-tool',{},['1.0-r2'])(q),null);
  assert.equal(match('another-coverage-flow',{deps:['taf-new-tool'],summary:['coverage']})(q),null);
});

function directory(t,lookup){
  const status={closest:()=>({})}, input={value:''}, shown=[];
  const form={elements:{q:input},isConnected:true,querySelector:()=>status,
    setAttribute:(name,state)=>{assert.equal(name,'aria-busy');form.busy=state}};
  window.HubIntent={parse:raw=>raw==='ordinary'?null:{}};
  window.hubLookup={query:lookup};
  t.after(()=>{delete window.HubIntent;delete window.hubLookup});
  const draw=search(form,['next-flow','coverage'],zh=>zh,q=>{shown.push(q); status.textContent=q.text});
  return {form,status,shown,fill:(value,typing)=>{input.value=value;return draw(typing)}};
}

test('real App names, package versions, flags and ordinary words remain synchronous',t=>{
  let calls=0;
  const {fill,form,shown}=directory(t,()=>{calls++});
  for(const raw of ['coverage','taf-coverage','next-flow 1.0-r1','1.0-r1','--stats','ordinary','']){
    fill(raw,true);
    assert.equal(form.busy,'false');
    assert.equal(shown.at(-1).text,raw);
  }
  assert.equal(calls,0);
});

test('typing, submitting and refreshing filters share results; a late reply never replaces a newer query',async t=>{
  const calls=[], responses=[];
  const {fill,form,shown}=directory(t,raw=>new Promise(resolve=>{calls.push(raw);responses.push(resolve)}));
  fill('分析',true);
  fill('分析样本',true);
  assert.equal(form.busy,'true');
  assert.equal(calls.length,0);
  const old=fill('分析样本'), same=fill('分析样本');
  const latest=fill('汇总');
  assert.deepEqual(calls,['分析样本','汇总']);
  const apps=new Map();
  responses[1]({intent:{},apps});await latest;
  responses[0]({intent:{},apps:new Map()});await Promise.all([old,same]);
  assert.equal(form.busy,'false');
  assert.equal(shown.length,1);
  assert.equal(shown[0].apps,apps);
  fill('汇总');
  assert.equal(shown[1].apps,apps);
  assert.equal(calls.length,2);
  const detached=fill('another task');
  form.isConnected=false;
  responses[2]({intent:{},apps:new Map()});await detached;
  assert.equal(shown.length,2);
});

test('declined task interpretation falls back locally; load errors are visible and retryable',async t=>{
  let failed=false;
  const {fill,status,form,shown}=directory(t,async raw=>{
    if(raw==='uncertain')return {intent:null};
    if(!failed){failed=true;throw new Error('offline')}
    return {intent:{},apps:new Map()};
  });
  await fill('uncertain');
  assert.equal(shown[0].apps,undefined);
  assert.equal(shown[0].unavailable,undefined);
  await fill('统计');
  assert.equal(form.busy,'false');
  assert.equal(shown[1].unavailable,true);
  assert.match(status.textContent,/任务索引不可用/);
  await fill('统计');
  assert.equal(shown[2].apps.size,0);
  assert.doesNotMatch(status.textContent,/任务索引不可用/);
});
