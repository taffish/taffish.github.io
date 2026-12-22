import test from 'node:test';
import assert from 'node:assert/strict';
import {filterRows,role,pageSize,smallLimit} from '../runtime/live/guide.mjs';
import rank from '../portal/static/assets/search-rank.js';
import {intent} from '../runtime/live/task-index.mjs';

const rows=Array.from({length:2*pageSize+1},(_,i)=>({
  id:i,command:i%2?'odd':'even',category:i<pageSize?'analysis':'generation',
  parent:rank.field(i%2?'odd':'even',''),field:rank.field('item '+i,'','-Q'),
  pick:i===15?1:i===24?0:-1,facts:[]
}));
const run=(category='all',page=1,query='',command='')=>
  filterRows(rows,rank.scoped(query,intent).match,{category,page,query,command});
test('picks are shortcuts; the guide and builder page the full set without repetition',()=>{
  assert.equal(smallLimit,10);
  assert.deepEqual(run('start').visible.map(r=>r.id),[24,15]);
  assert.equal(run('start').counts.get('all'),rows.length);
  assert.deepEqual([1,2,3].flatMap(p=>run('all',p).visible),rows);
  assert.equal(run('all',66).current,3);
  assert.equal(run('analysis',2).current,1);
  assert.deepEqual(run('all',1,'item 18 -Q').visible,[rows[18]]);
  assert.deepEqual(run('all',1,'item 18 -q').visible,[]);
  assert.deepEqual(run('generation',1,'-Q','even').visible,rows.slice(pageSize).filter(r=>r.id%2===0));
  assert.equal(run('all',1,'nonexistent').total,0);
  assert.deepEqual(rows.map(r=>r.id),Array.from(rows.keys()));
});

import {picks} from '../runtime/live/picks.mjs';
import {reference,diagnostic} from '../runtime/live/use-role.mjs';
import {highlights} from '../portal/landings.mjs';
const u=(label,kind='analysis',level='basic',extra={})=>({s:{key:'fictional',label,level,kind,
  inputs:[{}],examples:[{completeness:'complete'}],...extra}});
const cmd=(...uses)=>({p:{baseCommand:['fictional']},uses});
test('one ranking works for an unseen app, preserves queries and favors variety without changing source',()=>{
  const book={commands:[cmd(u('Show usage','query'),u('Sort files'),u('Sort by name')),
    cmd(u('Look up regions','query'),u('Identify records')),cmd(u('Make a reference','generation')),
    cmd(u('Sort files')),cmd(u('Print version','query')),cmd(u('Report metrics')),
    cmd(u('Known failure — a broken writer')),cmd(u('An ordinary title','generation','basic',{doc:'Diagnostic only. Example.'}))]};
  const initial=structuredClone(book);
  const result=picks(book);
  assert.deepEqual(highlights(book),result.slice(0,4));
  assert.deepEqual(result,picks(book));
  assert.deepEqual(initial,book);
  assert.equal(result.length,7);
  const top=result.slice(0,4);
  assert.equal(new Set(top.map(x=>x.c)).size,4);
  assert.equal(new Set(top.map(x=>x.u.s.label)).size,4);
  assert(top.some(x=>x.u.s.kind==='query'));
  assert(result.every(x=>!reference(x.u.s)&&!diagnostic(x.u.s)));
  assert.equal(picks({commands:[cmd(u('Known failure'))]}).length,0);
});
test('a single query command may have multiple important uses; no cross-version state',()=>{
  const a=cmd(u('Find a record','query'),u('Read a file','query'),u('Show help','query'),u('Fetch a region','query'));
  assert.equal(picks({commands:[a]}).length,3);
  assert.equal(picks({commands:[cmd(u('Show help','query'))]}).length,1);
  assert.equal(picks({commands:[]}).length,0);
  assert.equal(reference({kind:'query',label:'Show disk usage'}),'');
  assert.equal(reference({kind:'query',label:'Verify a version root'}),'');
  assert.equal(reference({kind:'query',label:'Metadata options'},{baseCommand:['thing','--help']}),'help');
  assert.equal(reference({kind:'query',label:'Read installed binary version'}),'version');
  assert.equal(reference({kind:'query',label:'Check the record version'}),'');
  assert.equal(diagnostic({label:'Recover files',doc:'Another option fails.'}),false);
  assert.equal(diagnostic({label:'Reproduce an invalid setting',doc:'Diagnostic only. Test case.'}),true);
});
test('queries, even read-only ones, are not synonymous with help or a version banner',()=>{
  assert.equal(role({kind:'query',label:'Look up a record'}),'query');
  assert.equal(role({kind:'query',label:'Print version'}),'reference');
  assert.equal(role({kind:'query',label:'Read the command manual'}),'reference');
  assert.equal(role({kind:'generation',label:'Build a version table'}),'generation');
});
