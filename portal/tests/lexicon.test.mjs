import test from 'node:test';
import assert from 'node:assert/strict';
import lex from '../static/assets/lex-model.js';
import {buildPortal} from '../index.mjs';
const versions=[['a','1-r1','',false],['a','2-r1','',true],['b','2-r1','',true]];
const data={
  editions:[{kind:'tool'},{kind:'tool',status:'package'},{kind:'flow'}],
  rows:[[1,0,0,0],[1,1,0,1],[2,2,1,2]],
  references:[0,0,0,1,2],sets:[[0,1],[2]],
  facts:[
    [{csv:['result']},['statistics'],'unused',['file'],0,1,['create'],'partial','closed',1],
    [{csv:['stdin']},['statistics'],'required',['stdout'],0,0,[],'unknown','',0],
    [{csv:['use']},['check'],'required',['stdout'],1,0,[],'complete','',0]
  ]
};
test('select versions before grouping; no field may be borrowed from another edition',()=>{
  const pick=(filter={},matching=null,selected=null,compare=false)=>lex.select(data,versions,filter,matching,selected,compare);
  assert.deepEqual(pick().use.map(g=>g.map(r=>r[1])),[[1,0],[2]]);
  assert.equal(pick({task:'statistics'},null,null,true).use.length,2);
  assert.equal(pick({version:'2-r1',result:'file'}).use.length,0);
  assert.equal(pick({app:'a',result:'file',stdin:'required'}).use.length,0);
  assert.deepEqual(pick({stdin:'unused',format:'csv'}).use,[[data.rows[0]]]);
  assert.deepEqual(pick({stdin:'required'}).use,[[data.rows[1]]]);
  assert.deepEqual(pick({stdin:'redirected'}).use,[[data.rows[2]]]);
  assert.equal(pick({kind:'flow',task:'statistics'}).use.length,0);
  assert.equal(pick({},[]).use.length,0);
  assert.deepEqual(pick({},[2,1],[0,2]).use,[[data.rows[2]],[data.rows[0]]]);
  assert.deepEqual(pick({app:'a'},[3,4],[0]).direct,[[3,[0]]]);
  for(const filter of [{task:'check'},{format:'csv'},{result:'stdout'},{stdin:'required'}])
    assert.deepEqual(pick(filter,[3,4]).direct,[]);
});
test('same-name rendering shows only facts from the selected record, escaping data as text',()=>{
  const cfg={versions,lang:'en',format:'csv',compare:true,guide:true,data,
    record:()=>['usage','abc','p','key','中文','<svg onload="x">'],url:i=>'/v'+i};
  const legacy=lex.listing([data.rows[0]],cfg),fresh=lex.listing([data.rows[1]],cfg);
  assert.match(legacy,/CSV in: result/);
  assert.match(legacy,/file \(conditional routes\)/);
  assert.match(legacy,/create; incomplete/);
  assert.doesNotMatch(legacy,/candidate|2-r1|<svg/);
  assert.match(fresh,/Bundled/);
  assert.match(fresh,/CSV in: stdin/);
  assert.match(fresh,/&lt;svg/);
  assert.doesNotMatch(fresh,/conditional routes|create|1-r1/);
});
test('late hits, version-specific mentions and the paginated static directory share one projection',()=>{
  const pages=new Map(),uses=Array.from({length:101},(_,n)=>({slug:'u'+n,s:{key:'u'+n,
    label:n===100?'Check CSV':'Count items '+n,context:{stdin:n===100?'required':'unused'}}}));
  const app='demo',version='1-r1';
  buildPortal({versions:[{app,version,kind:'flow',help:true,entries:1,usages:101}],
    rows:[{app,version,commands:[{p:{id:'#main'},slug:'main',uses,fields:[]}]}],
    write:(name,value)=>pages.set(name,value)});
  const shard=k=>JSON.parse(pages.get('assets/search/'+k+'.js').split('Data("'+k+'",')[1].slice(0,-3));
  const {v,b}=shard('meta');
  const {use}=lex.select(shard('lex'),v,{stdin:'required',format:'csv',task:'check',kind:'flow'});
  assert.equal(use.length,1);
  const [[id]]=use[0];
  assert.equal(shard('r'+Math.floor(id/b))[id%b][3],'u100');
  for(const lang of ['en','zh']){
    const home=pages.get(lang+'/tasks/index.html');
    for(const view of ['tasks','formats','apps'])assert(home.includes('data-section="'+view+'"'));
    assert.match(home,/data-lexicon/);
    assert.match(home,/aria-current="page"/);
    assert.match(pages.get(lang+'/tasks/by-app/demo/page-3.html'),/usage=u100/);
    assert.match(pages.get(lang+'/tasks/topics/csv/check/index.html'),/usage=u100/);
  }
});
