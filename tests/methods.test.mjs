import test from 'node:test';
import assert from 'node:assert/strict';
import {methods} from '../portal/methods.mjs';
import {replay,observe} from '../portal/replay.mjs';
test('Same rows and totals, different multiplicities; no heuristic equality',()=>{
  const records=replay(methods);
  assert.equal(records.length,3);
  const [identity,bytes,rows]=records;
  assert.equal(bytes.trials[1].result.verdict,'different');
  assert.equal(rows.trials[0].result.verdict,'match');
  assert.deepEqual(rows.trials[1].result.rows.map(r=>[r.reference,r.observed]),[[2,1],[1,2]]);
  assert.equal(observe('identity',identity.reference,{...identity.reference,input:null,release:'2-r2'}).verdict,'different');
  assert.equal(observe('rows',rows.reference,'item\tvalue\nA\t2\t0').verdict,'unknown');
  assert.equal(observe('bytes','',null).verdict,'unknown');
  assert.equal(observe('bytes','一','一').reference.bytes,3);
});
test('Draft, unreviewed, contradictory, incomplete or duplicated guidance cannot leak',()=>{
  assert.deepEqual(replay([{review:{type:'draft'}}]),[]);
  for(const mutate of [m=>delete m.review,m=>delete m.limit.zh,m=>m.source.url='file:///local',
    m=>m.cases[0][3]='different',m=>m.cases.splice(1),m=>m.review.date='2026-02-30']){
    const m=structuredClone(methods[0]);mutate(m);
    assert.throws(()=>replay([m]));
  }
  assert.throws(()=>replay([methods[0],methods[0]]));
});
